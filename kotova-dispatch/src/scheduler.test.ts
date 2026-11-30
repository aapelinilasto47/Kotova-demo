import { describe, expect, it } from "vitest";
import { INITIAL_CLEANERS, INITIAL_SHIFTS } from "./mockData";
import {
  formatHour,
  formatTimeRange,
  suggestReassignments,
  validateAssignment,
} from "./scheduler";
import type { Cleaner, Shift } from "./types";

describe("Aikojen muotoilu (formatHour & formatTimeRange)", () => {
  it("muotoilee tasatunnit ja puolikkaat tunnit oikein", () => {
    expect(formatHour(8)).toBe("08:00");
    expect(formatHour(13.5)).toBe("13:30");
    expect(formatTimeRange(9, 2.5)).toBe("09:00–11:30");
  });
});

describe("Vuoron validointi (validateAssignment)", () => {
  const matti: Cleaner = {
    id: "matti",
    name: "Matti",
    status: "ACTIVE",
    allergies: [],
    hasCar: true,
    baseArea: "Pitäjänmäki",
  };

  const anna: Cleaner = {
    id: "anna",
    name: "Anna",
    status: "ACTIVE",
    allergies: ["CAT"],
    hasCar: false,
    baseArea: "Töölö",
  };

  const baseShift: Shift = {
    id: "s1",
    customerName: "Testiasiakas",
    area: "Pitäjänmäki",
    startHour: 10,
    durationHours: 2,
    assignedCleanerId: null,
    requirements: [],
  };

  it("sallii kelvollisen sijoituksen ilman estoja tai varoituksia", () => {
    const result = validateAssignment(matti, baseShift, []);
    expect(result.valid).toBe(true);
    expect(result.blockers).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
  });

  it("estää sijoituksen sairastuneelle työntekijälle", () => {
    const sickMatti: Cleaner = { ...matti, status: "SICK" };
    const result = validateAssignment(sickMatti, baseShift, []);
    expect(result.valid).toBe(false);
    expect(result.blockers[0]).toContain("sairastuneeksi");
  });

  it("estää kissa-allergisen sijoittamisen kissakotiin", () => {
    const catShift: Shift = { ...baseShift, requirements: ["CAT"] };
    const result = validateAssignment(anna, catShift, []);
    expect(result.valid).toBe(false);
    expect(result.blockers[0]).toContain("allerginen kissoille");
  });

  it("estää autottoman tekijän sijoittamisen autoa vaativaan kohteeseen", () => {
    const carShift: Shift = { ...baseShift, requirements: ["CAR_REQUIRED"] };
    const result = validateAssignment(anna, carShift, []);
    expect(result.valid).toBe(false);
    expect(result.blockers[0]).toContain("ei ole autoa");
  });

  it("estää päällekkäisen työvuoron", () => {
    const existingShift: Shift = {
      ...baseShift,
      id: "existing",
      assignedCleanerId: "matti",
      startHour: 11,
      durationHours: 2,
    };
    const result = validateAssignment(matti, baseShift, [existingShift]);
    expect(result.valid).toBe(false);
    expect(result.blockers[0]).toContain("Päällekkäinen vuoro");
  });

  it("antaa varoituksen mutta sallii siirron, jos siirtymäaika eri alueelle on alle 30 min", () => {
    const previousShift: Shift = {
      ...baseShift,
      id: "prev",
      area: "Töölö",
      startHour: 8,
      durationHours: 1.75,
      assignedCleanerId: "matti",
    };
    const result = validateAssignment(matti, baseShift, [previousShift]);
    expect(result.valid).toBe(true);
    expect(result.blockers).toHaveLength(0);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain("Tiukka siirtymäaika (15 min)");
  });

  it("antaa varoituksen, jos avain täytyy noutaa toimistolta tiukalla välillä tai tekijä on myöhässä", () => {
    const lateMatti: Cleaner = { ...matti, status: "LATE" };
    const previousShift: Shift = {
      ...baseShift,
      id: "prev-key",
      area: "Pitäjänmäki",
      startHour: 8,
      durationHours: 1.5,
      assignedCleanerId: "matti",
    };
    const keyShift: Shift = { ...baseShift, requirements: ["OFFICE_KEY"] };
    const result = validateAssignment(lateMatti, keyShift, [previousShift]);
    expect(result.valid).toBe(true);
    expect(result.warnings).toHaveLength(2);
  });
});

describe("Vuorojen uudelleenjärjestely (suggestReassignments)", () => {
  const mondayShifts = INITIAL_SHIFTS.filter((s) => (s.day ?? "MA") === "MA");

  it("ei koskaan ehdota kissakotia kissa-allergiselle Annalle", () => {
    const openCatShift = mondayShifts.find((s) => s.id === "shift-open-1")!;
    const suggestions = suggestReassignments(
      [openCatShift],
      INITIAL_CLEANERS,
      mondayShifts,
    );

    const openShiftSuggestion = suggestions.find(
      (s) => s.shiftId === "shift-open-1",
    );
    expect(openShiftSuggestion).toBeDefined();
    expect(openShiftSuggestion?.suggestedCleanerId).not.toBe("cleaner-anna");
  });

  it("suosii saman vyöhykkeen (Espoo vs. Helsinki) sisäisiä sijoituksia", () => {
    const espooCleaner: Cleaner = {
      id: "c-espoo",
      name: "Espoon tekijä",
      status: "ACTIVE",
      allergies: [],
      hasCar: true,
      baseArea: "Matinkylä",
    };
    const helsinkiCleaner: Cleaner = {
      id: "c-hki",
      name: "Helsingin tekijä",
      status: "ACTIVE",
      allergies: [],
      hasCar: true,
      baseArea: "Töölö",
    };
    const tapiolaShift: Shift = {
      id: "s-tapiola",
      customerName: "Asiakas",
      area: "Tapiola",
      startHour: 9,
      durationHours: 2,
      assignedCleanerId: null,
      requirements: [],
    };

    const suggestions = suggestReassignments(
      [tapiolaShift],
      [helsinkiCleaner, espooCleaner],
      [tapiolaShift],
    );

    expect(suggestions[0]?.suggestedCleanerId).toBe("c-espoo");
  });

  it("jakaa sairastuneen Liisan maanantain keikat järkevästi ja tuottaa laillisen lopputuloksen", () => {
    const cleanersAfterSick = INITIAL_CLEANERS.map((c) =>
      c.id === "cleaner-liisa" ? { ...c, status: "SICK" as const } : c,
    );
    const shiftsAfterSick = mondayShifts.map((s) =>
      s.assignedCleanerId === "cleaner-liisa"
        ? { ...s, assignedCleanerId: null }
        : s,
    );

    const openShifts = shiftsAfterSick.filter(
      (s) => s.assignedCleanerId === null,
    );
    const suggestions = suggestReassignments(
      openShifts,
      cleanersAfterSick,
      shiftsAfterSick,
    );

    expect(suggestions.length).toBeGreaterThanOrEqual(openShifts.length);

    const finalShifts = shiftsAfterSick.map((shift) => {
      const match = suggestions.find((s) => s.shiftId === shift.id);
      return match
        ? { ...shift, assignedCleanerId: match.suggestedCleanerId }
        : shift;
    });

    for (const shift of finalShifts) {
      if (shift.assignedCleanerId) {
        const cleaner = cleanersAfterSick.find(
          (c) => c.id === shift.assignedCleanerId,
        )!;
        const validation = validateAssignment(cleaner, shift, finalShifts);
        expect(validation.valid).toBe(true);
      }
    }
  });
});
