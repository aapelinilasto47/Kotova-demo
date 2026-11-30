import type {
  Cleaner,
  ReassignmentSuggestion,
  Shift,
  ValidationResult,
} from "./types";

export function formatHour(hour: number): string {
  const wholeHours = Math.floor(hour);
  const minutes = Math.round((hour - wholeHours) * 60);
  return `${String(wholeHours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function formatTimeRange(
  startHour: number,
  durationHours: number,
): string {
  return `${formatHour(startHour)}–${formatHour(startHour + durationHours)}`;
}

export function validateAssignment(
  cleaner: Cleaner,
  targetShift: Shift,
  allShifts: Shift[],
): ValidationResult {
  const blockers: string[] = [];
  const warnings: string[] = [];

  if (cleaner.status === "SICK") {
    blockers.push(`${cleaner.name} on merkitty sairastuneeksi.`);
  }

  if (
    targetShift.requirements.includes("CAT") &&
    cleaner.allergies.includes("CAT")
  ) {
    blockers.push(
      `Allergiaristiriita: ${cleaner.name} on allerginen kissoille.`,
    );
  }
  if (
    targetShift.requirements.includes("DOG") &&
    cleaner.allergies.includes("DOG")
  ) {
    blockers.push(
      `Allergiaristiriita: ${cleaner.name} on allerginen koirille.`,
    );
  }

  if (targetShift.requirements.includes("CAR_REQUIRED") && !cleaner.hasCar) {
    blockers.push(
      `Kohde vaatii auton, mutta tekijällä (${cleaner.name}) ei ole autoa.`,
    );
  }

  const cleanerShifts = allShifts
    .filter(
      (s) => s.assignedCleanerId === cleaner.id && s.id !== targetShift.id,
    )
    .sort((a, b) => a.startHour - b.startHour);

  const targetStart = targetShift.startHour;
  const targetEnd = targetShift.startHour + targetShift.durationHours;
  let shortestGapBefore = Infinity;

  for (const existing of cleanerShifts) {
    const existingStart = existing.startHour;
    const existingEnd = existing.startHour + existing.durationHours;

    const overlaps = targetStart < existingEnd && targetEnd > existingStart;
    if (overlaps) {
      blockers.push(
        `Päällekkäinen vuoro: ${existing.customerName} (${formatTimeRange(
          existing.startHour,
          existing.durationHours,
        )}).`,
      );
      continue;
    }

    const gapBefore = targetStart - existingEnd;
    if (gapBefore >= 0) {
      shortestGapBefore = Math.min(shortestGapBefore, gapBefore);
      if (gapBefore < 0.5 && existing.area !== targetShift.area) {
        warnings.push(
          `Tiukka siirtymäaika (${Math.round(gapBefore * 60)} min): ${existing.area} → ${targetShift.area}.`,
        );
      }
    }

    const gapAfter = existingStart - targetEnd;
    if (gapAfter >= 0 && gapAfter < 0.5 && existing.area !== targetShift.area) {
      warnings.push(
        `Tiukka siirtymäaika (${Math.round(gapAfter * 60)} min) ennen kohdetta ${existing.customerName} (${existing.area}).`,
      );
    }
  }

  if (cleaner.status === "LATE") {
    warnings.push(
      `${cleaner.name} on myöhässä – varmista aikataulun pitävyys.`,
    );
  }

  if (
    targetShift.requirements.includes("OFFICE_KEY") &&
    shortestGapBefore < 0.75
  ) {
    warnings.push(
      `Tiukka aikataulu hakea avain toimistolta (${Math.round(shortestGapBefore * 60)} min väli).`,
    );
  }

  return {
    valid: blockers.length === 0,
    blockers,
    warnings,
  };
}

const AREA_ZONES: Record<string, "ESPOO_KAUNIAINEN" | "HELSINKI"> = {
  Matinkylä: "ESPOO_KAUNIAINEN",
  Tapiola: "ESPOO_KAUNIAINEN",
  Leppävaara: "ESPOO_KAUNIAINEN",
  Tuomarila: "ESPOO_KAUNIAINEN",
  Kauniainen: "ESPOO_KAUNIAINEN",
  Töölö: "HELSINKI",
  Haaga: "HELSINKI",
  Pitäjänmäki: "HELSINKI",
  Eira: "HELSINKI",
  Munkkiniemi: "HELSINKI",
};

function getZone(area: string): string {
  return AREA_ZONES[area] ?? area;
}

/**
 * Pisteyttää koko päivän aikataulun kokonaisuutena, jotta optimointi löytää
 * mahdollisimman tasapainoisen ja vähävaroituksisen jaon:
 * - Varoitukset (-100 p): kova rangaistus (esim. tiukka siirtymäaika tai myöhästyminen),
 *   jotta algoritmi välttää niitä aina kun se on laillisesti mahdollista.
 * - Alue- ja vyöhykebonukset (+6...+15 p): suosii kotialuetta ja samalla kaupunkivyöhykkeellä
 *   (Espoo/Kauniainen vs. Helsinki) pysymistä turhien siirtymien minimoimiseksi.
 * - Kuormituksen tasaisuus: neliöllinen sakko poikkeamasta 4,5 h ihannekuormasta
 *   ohjaa jakamaan työt tasaisesti yhden tekijän ylikuormittamisen sijaan.
 */

function evaluateFullSchedule(cleaners: Cleaner[], schedule: Shift[]): number {
  let score = 0;

  for (const cleaner of cleaners) {
    const myShifts = schedule
      .filter((s) => s.assignedCleanerId === cleaner.id)
      .sort((a, b) => a.startHour - b.startHour);

    for (const shift of myShifts) {
      const val = validateAssignment(cleaner, shift, schedule);
      score -= val.warnings.length * 100;

      if (shift.area === cleaner.baseArea) {
        score += 12;
      } else if (getZone(shift.area) === getZone(cleaner.baseArea)) {
        score += 6;
      }
    }

    for (let i = 1; i < myShifts.length; i++) {
      if (myShifts[i].area === myShifts[i - 1].area) {
        score += 15;
      } else if (getZone(myShifts[i].area) === getZone(myShifts[i - 1].area)) {
        score += 8;
      }
    }

    const hours = myShifts.reduce((sum, s) => sum + s.durationHours, 0);
    score -= Math.pow(hours - 4.5, 2) * 3;
  }

  return score;
}

/**
 * Etsii peruuttavalla haulla (backtracking) globaalisti parhaan laillisen työvuorojaon.
 *
 * Ahneen sijoittelun sijaan käydään läpi lailliset yhdistelmät, jotta yksittäisen
 * vuoron varhainen sijoitus ei lukitse toista vuoroa mahdottomaksi (esim. allergia-
 * tai autovaatimusten takia).
 *
 * Prioriteettijärjestys:
 * 1. Maksimoidaan hoidettujen vuorojen määrä (assignedCount).
 * 2. Tasatilanteessa valitaan korkeimmat laatupisteet (evaluateFullSchedule).
 */
export function suggestReassignments(
  openShifts: Shift[],
  cleaners: Cleaner[],
  allShifts: Shift[],
): ReassignmentSuggestion[] {
  const activeCleaners = cleaners.filter((c) => c.status !== "SICK");
  const sortedShifts = [...allShifts].sort((a, b) => a.startHour - b.startHour);

  let bestScore = -Infinity;
  let bestAssignment: Map<string, string | null> | null = null;
  let bestAssignedCount = -1;

  const workingShifts: Shift[] = sortedShifts.map((s) => ({
    ...s,
    assignedCleanerId: null,
  }));

  function backtrack(index: number, assignedCount: number) {
    // Karsitaan haarat, joilla ei voi enää saavuttaa parasta sijoitettujen määrää
    const remaining = workingShifts.length - index;
    if (assignedCount + remaining < bestAssignedCount) return;

    if (index === workingShifts.length) {
      const score = evaluateFullSchedule(cleaners, workingShifts);
      if (
        assignedCount > bestAssignedCount ||
        (assignedCount === bestAssignedCount && score > bestScore)
      ) {
        bestAssignedCount = assignedCount;
        bestScore = score;
        bestAssignment = new Map(
          workingShifts.map((s) => [s.id, s.assignedCleanerId]),
        );
      }
      return;
    }

    const currentShift = workingShifts[index];

    // Kokeillaan sijoittaa vuoro kullekin aktiiviselle työntekijälle
    for (const cleaner of activeCleaners) {
      const val = validateAssignment(cleaner, currentShift, workingShifts);
      if (val.valid) {
        currentShift.assignedCleanerId = cleaner.id;
        backtrack(index + 1, assignedCount + 1);
        currentShift.assignedCleanerId = null;
      }
    }

    // Vaihtoehto: jätetään avoimeksi vain jos kaikkia ei pystytä sijoittamaan
    backtrack(index + 1, assignedCount);
  }

  backtrack(0, 0);

  const suggestions: ReassignmentSuggestion[] = [];
  const openIds = new Set(openShifts.map((s) => s.id));

  if (!bestAssignment) return suggestions;

  const resolvedAssignment: Map<string, string | null> = bestAssignment;

  const finalSchedule = sortedShifts.map((s) => ({
    ...s,
    assignedCleanerId: resolvedAssignment.get(s.id) ?? null,
  }));

  for (const shift of sortedShifts) {
    const newCleanerId = resolvedAssignment.get(shift.id) ?? null;
    const wasOpen = openIds.has(shift.id);
    const changed = newCleanerId !== shift.assignedCleanerId;

    // Näytetään ehdotuksessa kaikki alun perin avoimet keikat + optimoinnin takia siirretyt keikat
    if (!wasOpen && !changed) continue;

    if (newCleanerId) {
      const cleaner = cleaners.find((c) => c.id === newCleanerId)!;
      const val = validateAssignment(cleaner, shift, finalSchedule);
      const totalHours = finalSchedule
        .filter((s) => s.assignedCleanerId === cleaner.id)
        .reduce((sum, s) => sum + s.durationHours, 0);

      suggestions.push({
        shiftId: shift.id,
        shiftLabel: `${wasOpen ? "" : "Uudelleenjärjestely: "}${shift.customerName} (${shift.area}, ${formatTimeRange(
          shift.startHour,
          shift.durationHours,
        )})`,
        suggestedCleanerId: cleaner.id,
        suggestedCleanerName: cleaner.name,
        reason: `Suositus: ${cleaner.name} (päivän kokonaiskuorma ${totalHours} h)`,
        warning: val.warnings[0],
      });
    } else {
      suggestions.push({
        shiftId: shift.id,
        shiftLabel: `${shift.customerName} (${shift.area}, ${formatTimeRange(
          shift.startHour,
          shift.durationHours,
        )})`,
        suggestedCleanerId: null,
        suggestedCleanerName: null,
        reason:
          "Ei vapaata tai kelpoista tekijää – vaatii yhteydenoton asiakkaaseen.",
      });
    }
  }

  return suggestions;
}
