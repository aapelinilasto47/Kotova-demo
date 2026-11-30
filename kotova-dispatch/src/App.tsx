import { useMemo, useRef, useState } from "react";
import { DAYS_OF_WEEK, INITIAL_CLEANERS, INITIAL_SHIFTS } from "./mockData";
import {
  formatTimeRange,
  suggestReassignments,
  validateAssignment,
} from "./scheduler";
import type {
  Cleaner,
  CleanerStatus,
  DayOfWeek,
  ReassignmentSuggestion,
  RequirementTag,
  Shift,
} from "./types";

const REQUIREMENT_LABELS: Record<RequirementTag, string> = {
  CAT: "Kissa",
  DOG: "Koira",
  CAR_REQUIRED: "Auto vaaditaan",
  OFFICE_KEY: "Avain toimistolta",
};

const STATUS_LABELS: Record<CleanerStatus, string> = {
  ACTIVE: "Töissä",
  LATE: "Myöhässä (+30 min)",
  SICK: "Sairastunut",
};

const START_HOUR_OPTIONS = [
  8, 8.5, 9, 9.5, 10, 10.5, 11, 11.5, 12, 12.5, 13, 13.5, 14, 14.5, 15, 15.5,
];

const CLEANER_ACCENTS: Record<
  string,
  { border: string; badge: string; dot: string }
> = {
  "cleaner-matti": {
    border: "border-l-4 border-l-[#0a1f7a]",
    badge: "bg-blue-50 text-[#061356] border-blue-200",
    dot: "bg-[#0a1f7a]",
  },
  "cleaner-anna": {
    border: "border-l-4 border-l-indigo-500",
    badge: "bg-indigo-50 text-indigo-900 border-indigo-200",
    dot: "bg-indigo-500",
  },
  "cleaner-liisa": {
    border: "border-l-4 border-l-teal-600",
    badge: "bg-teal-50 text-teal-900 border-teal-200",
    dot: "bg-teal-600",
  },
};

interface PendingContactItem {
  shift: Shift;
  originalDay: DayOfWeek;
  originalStartHour: number;
  changeSummary: string;
  messageText: string;
  notified: boolean;
}

export function App() {
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>("MA");
  const [dailyStatuses, setDailyStatuses] = useState<
    Record<string, CleanerStatus>
  >({});
  const [pendingContacts, setPendingContacts] = useState<PendingContactItem[]>(
    [],
  );
  const toastTimerRef = useRef<number | null>(null);
  const [shifts, setShifts] = useState<Shift[]>(INITIAL_SHIFTS);
  const [suggestions, setSuggestions] = useState<
    ReassignmentSuggestion[] | null
  >(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [expandedBlockedIds, setExpandedBlockedIds] = useState<
    Record<string, boolean>
  >({});

  const cleaners = useMemo<Cleaner[]>(
    () =>
      INITIAL_CLEANERS.map((c) => ({
        ...c,
        status: dailyStatuses[`${selectedDay}-${c.id}`] ?? c.status,
      })),
    [selectedDay, dailyStatuses],
  );

  const dayShifts = useMemo(
    () => shifts.filter((s) => (s.day ?? "MA") === selectedDay),
    [shifts, selectedDay],
  );

  const openShifts = useMemo(
    () =>
      dayShifts
        .filter((s) => s.assignedCleanerId === null)
        .sort((a, b) => a.startHour - b.startHour),
    [dayShifts],
  );

  const assignedCount = dayShifts.length - openShifts.length;

  const hasAnyWarnings = useMemo(() => {
    return cleaners.some((cleaner) => {
      if (cleaner.status === "SICK") return false;
      if (cleaner.status === "LATE") return true;
      const cleanerShifts = dayShifts.filter(
        (s) => s.assignedCleanerId === cleaner.id,
      );
      return cleanerShifts.some(
        (s) => validateAssignment(cleaner, s, dayShifts).warnings.length > 0,
      );
    });
  }, [cleaners, dayShifts]);

  const canOptimize = openShifts.length > 0 || hasAnyWarnings;

  const currentDayInfo =
    DAYS_OF_WEEK.find((d) => d.id === selectedDay) ?? DAYS_OF_WEEK[0];

  const otherDays = DAYS_OF_WEEK.filter((d) => d.id !== selectedDay);

  function showToast(msg: string) {
    setFeedbackMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setFeedbackMessage(null);
    }, 6000);
  }

  function handleSelectDay(day: DayOfWeek) {
    setSelectedDay(day);
    setSuggestions(null);
  }

  function handleResetDemo() {
    setSelectedDay("MA");
    setDailyStatuses({});
    setShifts(INITIAL_SHIFTS);
    setSuggestions(null);
    setPendingContacts([]);
    setExpandedBlockedIds({});
    showToast("Demotila palautettu alkutilaan.");
  }

  function toggleBlockedDetails(shiftId: string) {
    setExpandedBlockedIds((prev) => ({
      ...prev,
      [shiftId]: !prev[shiftId],
    }));
  }

  function handleStatusChange(cleanerId: string, newStatus: CleanerStatus) {
    const targetCleaner = cleaners.find((c) => c.id === cleanerId);
    if (!targetCleaner) return;

    setDailyStatuses((prev) => ({
      ...prev,
      [`${selectedDay}-${cleanerId}`]: newStatus,
    }));
    setSuggestions(null);

    if (newStatus === "SICK") {
      const affectedCount = dayShifts.filter(
        (s) => s.assignedCleanerId === cleanerId,
      ).length;

      setShifts((prev) =>
        prev.map((s) =>
          (s.day ?? "MA") === selectedDay && s.assignedCleanerId === cleanerId
            ? { ...s, assignedCleanerId: null }
            : s,
        ),
      );

      showToast(
        `${targetCleaner.name} merkitty sairastuneeksi (${currentDayInfo.label}, ${affectedCount} keikkaa vapautettu).`,
      );
    } else if (newStatus === "LATE") {
      showToast(
        `${targetCleaner.name} merkitty myöhässä olevaksi (${currentDayInfo.label}).`,
      );
    } else {
      showToast(
        `${targetCleaner.name} palautettu aktiiviseksi (${currentDayInfo.label}).`,
      );
    }
  }

  function handleAssignShift(shiftId: string, cleanerId: string) {
    const cleaner = cleaners.find((c) => c.id === cleanerId);
    const shift = dayShifts.find((s) => s.id === shiftId);
    if (!cleaner || !shift) return;

    const validation = validateAssignment(cleaner, shift, dayShifts);
    if (!validation.valid) {
      showToast(`Estetty: ${validation.blockers[0]}`);
      return;
    }

    setShifts((prev) =>
      prev.map((s) =>
        s.id === shiftId ? { ...s, assignedCleanerId: cleanerId } : s,
      ),
    );
    setSuggestions(null);

    if (validation.warnings.length > 0) {
      showToast(
        `Sijoitettu tekijälle ${cleaner.name} (Huom: ${validation.warnings[0]})`,
      );
    } else {
      showToast(
        `Keikka (${shift.customerName}) sijoitettu tekijälle ${cleaner.name}.`,
      );
    }
  }

  function handleUnassignShift(shiftId: string) {
    setShifts((prev) =>
      prev.map((s) =>
        s.id === shiftId ? { ...s, assignedCleanerId: null } : s,
      ),
    );
    setSuggestions(null);
    showToast("Keikka vapautettu.");
  }

  function handleChangeShiftTime(shiftId: string, newStartHour: number) {
    const shift = shifts.find((s) => s.id === shiftId);
    if (!shift) return;

    const existingPending = pendingContacts.find((p) => p.shift.id === shiftId);
    const origStart = existingPending?.originalStartHour ?? shift.startHour;
    const origDay = existingPending?.originalDay ?? shift.day ?? "MA";

    const currentDay = shift.day ?? "MA";
    const dayObj =
      DAYS_OF_WEEK.find((d) => d.id === currentDay) ?? DAYS_OF_WEEK[0];
    const origDayObj =
      DAYS_OF_WEEK.find((d) => d.id === origDay) ?? DAYS_OF_WEEK[0];

    const oldTimeRange = formatTimeRange(origStart, shift.durationHours);
    const newTimeRange = formatTimeRange(newStartHour, shift.durationHours);

    const updatedShift: Shift = {
      ...shift,
      startHour: newStartHour,
    };

    setShifts((prev) => prev.map((s) => (s.id === shiftId ? updatedShift : s)));
    setSuggestions(null);

    if (newStartHour === origStart && currentDay === origDay) {
      setPendingContacts((prev) =>
        prev.filter((item) => item.shift.id !== shiftId),
      );
      showToast(
        `Keikan (${shift.customerName}) aika palautettu alkuperäiseksi (${oldTimeRange}).`,
      );
      return;
    }

    const messageText =
      currentDay === origDay
        ? `Hei ${shift.customerName}! Aikataulumuutoksen vuoksi joudumme siirtämään ${dayObj.label.toLowerCase()}n kotisiivouksen aloitusaikaa (alkup. klo ${oldTimeRange}). Sopiiko teille uusi aika samana päivänä klo ${newTimeRange}? Pahoittelut vaivasta! T. Kotova`
        : `Hei ${shift.customerName}! Tiimissämme sattuneen sairastapauksen vuoksi joudumme siirtämään ${origDayObj.label.toLowerCase()}n (${oldTimeRange}) kotisiivouksen. Sopiiko teille uusi aika päivälle ${dayObj.label.toLowerCase()} klo ${newTimeRange}? Pahoittelut vaivasta! T. Kotova`;

    const changeSummary =
      currentDay === origDay
        ? `${dayObj.short} klo ${oldTimeRange} → ${newTimeRange}`
        : `${origDayObj.short} ${oldTimeRange} → ${dayObj.short} ${newTimeRange}`;

    setPendingContacts((prev) => [
      ...prev.filter((item) => item.shift.id !== shiftId),
      {
        shift: updatedShift,
        originalDay: origDay,
        originalStartHour: origStart,
        changeSummary,
        messageText,
        notified: false,
      },
    ]);

    showToast(`Keikan (${shift.customerName}) aika muutettu: ${newTimeRange}.`);
  }

  function handleMoveShiftToDay(shiftId: string, targetDay: DayOfWeek) {
    const shift = shifts.find((s) => s.id === shiftId);
    const targetDayObj = DAYS_OF_WEEK.find((d) => d.id === targetDay);
    if (!shift || !targetDayObj) return;

    const existingPending = pendingContacts.find((p) => p.shift.id === shiftId);
    const origStart = existingPending?.originalStartHour ?? shift.startHour;
    const origDay = existingPending?.originalDay ?? shift.day ?? "MA";
    const origDayObj =
      DAYS_OF_WEEK.find((d) => d.id === origDay) ?? DAYS_OF_WEEK[0];

    const baseOriginalDay = shift.originalDay ?? shift.day ?? "MA";
    const oldTimeRange = formatTimeRange(origStart, shift.durationHours);
    const newTimeRange = formatTimeRange(shift.startHour, shift.durationHours);

    const updatedShift: Shift = {
      ...shift,
      day: targetDay,
      originalDay: targetDay === baseOriginalDay ? undefined : baseOriginalDay,
      assignedCleanerId: null,
    };

    setShifts((prev) => prev.map((s) => (s.id === shiftId ? updatedShift : s)));
    setSuggestions(null);

    if (targetDay === origDay && shift.startHour === origStart) {
      setPendingContacts((prev) =>
        prev.filter((item) => item.shift.id !== shiftId),
      );
      showToast(
        `Keikka (${shift.customerName}) palautettu alkuperäiselle päivälle (${targetDayObj.label}).`,
      );
      return;
    }

    const messageText = `Hei ${shift.customerName}! Tiimissämme sattuneen sairastapauksen vuoksi joudumme siirtämään ${origDayObj.label.toLowerCase()}n (${oldTimeRange}) kotisiivouksen. Sopiiko teille uusi aika päivälle ${targetDayObj.label.toLowerCase()} klo ${newTimeRange}? Pahoittelut vaivasta! T. Kotova`;

    setPendingContacts((prev) => [
      ...prev.filter((item) => item.shift.id !== shiftId),
      {
        shift: updatedShift,
        originalDay: origDay,
        originalStartHour: origStart,
        changeSummary: `${origDayObj.label} → ${targetDayObj.label} (klo ${newTimeRange})`,
        messageText,
        notified: false,
      },
    ]);

    showToast(
      `Keikka (${shift.customerName}) siirretty päivälle ${targetDayObj.label}.`,
    );
  }

  function handleToggleContactNotified(shiftId: string) {
    setPendingContacts((prev) =>
      prev.map((item) =>
        item.shift.id === shiftId
          ? { ...item, notified: !item.notified }
          : item,
      ),
    );
  }

  function handleCopyContactMessage(item: PendingContactItem) {
    navigator.clipboard?.writeText(item.messageText);
    setPendingContacts((prev) =>
      prev.map((p) =>
        p.shift.id === item.shift.id ? { ...p, notified: true } : p,
      ),
    );
    showToast(
      `Viesti (${item.shift.customerName}) kopioitu ja merkitty ilmoitetuksi.`,
    );
  }

  function handlePublishChanges() {
    const unnotifiedCount = pendingContacts.filter((p) => !p.notified).length;
    if (unnotifiedCount > 0) return;

    const totalPublished = pendingContacts.length;
    setPendingContacts([]);
    showToast(
      `Muutokset tallennettu ja julkaistu (${totalPublished} asiakasmuutosta vahvistettu).`,
    );
  }

  function handleGenerateSuggestions() {
    if (!canOptimize) return;
    const generated = suggestReassignments(openShifts, cleaners, dayShifts);
    if (generated.length === 0) {
      showToast("Nykyinen työvuorojako on jo optimaalinen – ei parannettavaa.");
      setSuggestions(null);
      return;
    }
    setSuggestions(generated);
  }

  function handleApplySuggestions() {
    if (!suggestions) return;

    let appliedCount = 0;
    let reassignedCount = 0;

    for (const sug of suggestions) {
      if (!sug.suggestedCleanerId) continue;
      const currentShift = dayShifts.find((s) => s.id === sug.shiftId);
      if (!currentShift) continue;

      if (currentShift.assignedCleanerId === null) {
        appliedCount++;
      } else if (currentShift.assignedCleanerId !== sug.suggestedCleanerId) {
        reassignedCount++;
      }
    }

    setShifts((prev) =>
      prev.map((shift) => {
        if ((shift.day ?? "MA") !== selectedDay) return shift;
        const match = suggestions.find(
          (sug) => sug.shiftId === shift.id && sug.suggestedCleanerId !== null,
        );
        if (match && match.suggestedCleanerId) {
          return { ...shift, assignedCleanerId: match.suggestedCleanerId };
        }
        return shift;
      }),
    );

    setSuggestions(null);
    showToast(
      `Toteutettu ${appliedCount} automaattista sijoitusta ja ${reassignedCount} uudelleenjärjestelyä.`,
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <header className="bg-[#061356] text-white sticky top-0 z-10 shadow-md border-b border-blue-950">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-3.5 pb-3 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="h-10 w-10 rounded-full border-2 border-white/90 bg-[#040d3d] flex flex-col items-center justify-center shadow-xs shrink-0">
                <span className="font-black text-base leading-none tracking-tight text-white">
                  K
                </span>
                <span className="w-2.5 h-0.5 bg-white/80 mt-0.5 rounded-full" />
              </div>

              <div>
                <div className="flex items-center gap-2.5">
                  <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-white">
                    Kotova Dispatch
                  </h1>
                  <span className="rounded-full bg-white/15 border border-white/20 px-2.5 py-0.5 text-xs font-medium text-blue-100">
                    Viikko 49
                  </span>
                </div>
                <p className="text-xs text-blue-200/90 mt-0.5">
                  Päivittäinen työnjohto ja poikkeustilanteiden sijaistus
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex items-center gap-3 text-xs sm:text-sm bg-white/10 border border-white/15 px-3.5 py-2 rounded-xl text-blue-50">
                <span>
                  Vahvistettu:{" "}
                  <strong className="text-emerald-300">
                    {assignedCount}/{dayShifts.length}
                  </strong>
                </span>
                <span className="text-white/25">|</span>
                <span>
                  Avoinna:{" "}
                  <strong
                    className={
                      openShifts.length > 0 ? "text-amber-300" : "text-white"
                    }
                  >
                    {openShifts.length}
                  </strong>
                </span>
              </div>

              <button
                onClick={handleResetDemo}
                className="rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-white/20 active:bg-white/25 transition cursor-pointer"
              >
                Palauta alkutilaan
              </button>
            </div>
          </div>

          <nav
            aria-label="Työviikon päivät"
            className="flex items-center gap-1.5 overflow-x-auto pt-1 border-t border-white/10"
          >
            {DAYS_OF_WEEK.map((day) => {
              const shiftsForDay = shifts.filter(
                (s) => (s.day ?? "MA") === day.id,
              );
              const openForDay = shiftsForDay.filter(
                (s) => s.assignedCleanerId === null,
              ).length;
              const isSelected = selectedDay === day.id;

              return (
                <button
                  key={day.id}
                  onClick={() => handleSelectDay(day.id)}
                  className={`flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs sm:text-sm font-semibold transition cursor-pointer shrink-0 ${
                    isSelected
                      ? "bg-white text-[#061356] shadow-xs"
                      : "text-blue-100 hover:bg-white/10"
                  }`}
                >
                  <span>{day.label}</span>
                  {openForDay > 0 ? (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                        isSelected
                          ? "bg-amber-100 text-amber-900"
                          : "bg-amber-400/20 text-amber-200"
                      }`}
                    >
                      {openForDay} avoin
                    </span>
                  ) : (
                    <span
                      className={`text-[11px] font-normal ${
                        isSelected ? "text-slate-500" : "text-blue-300/70"
                      }`}
                    >
                      {shiftsForDay.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {feedbackMessage && (
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-4">
          <div className="rounded-xl border border-[#061356]/20 bg-blue-50 px-4 py-2.5 text-sm font-medium text-[#061356] flex items-center justify-between shadow-2xs">
            <span>{feedbackMessage}</span>
            <button
              onClick={() => setFeedbackMessage(null)}
              className="text-[#061356] hover:underline text-xs font-bold cursor-pointer ml-4"
            >
              Sulje
            </button>
          </div>
        </div>
      )}

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#061356]/80">
              {currentDayInfo.label} – Tiimi & työvuorot
            </h2>
            <span className="text-xs text-slate-500">
              Kokeile poikkeusta vaihtamalla tilaa
            </span>
          </div>

          <div className="space-y-4">
            {cleaners.map((cleaner) => {
              const cleanerShifts = dayShifts
                .filter((s) => s.assignedCleanerId === cleaner.id)
                .sort((a, b) => a.startHour - b.startHour);

              const totalHours = cleanerShifts.reduce(
                (acc, s) => acc + s.durationHours,
                0,
              );

              const weeklyHours = shifts
                .filter((s) => s.assignedCleanerId === cleaner.id)
                .reduce((acc, s) => acc + s.durationHours, 0);

              const shiftValidations = cleanerShifts.map((s) => ({
                shift: s,
                validation: validateAssignment(cleaner, s, dayShifts),
              }));

              const hasWarnings =
                cleaner.status === "LATE" ||
                shiftValidations.some(
                  (sv) => sv.validation.warnings.length > 0,
                );

              const isSick = cleaner.status === "SICK";

              const accent = CLEANER_ACCENTS[cleaner.id] ?? {
                border: "border-l-4 border-l-slate-400",
                badge: "bg-slate-100 text-slate-700 border-slate-200",
                dot: "bg-slate-400",
              };

              return (
                <div
                  key={cleaner.id}
                  className={`rounded-xl border p-4 shadow-2xs transition ${
                    isSick
                      ? "border-rose-300 bg-rose-50/40 border-l-4 border-l-rose-500"
                      : hasWarnings
                        ? "border-amber-300 bg-amber-50/40 border-l-4 border-l-amber-500"
                        : `border-slate-200 bg-white ${accent.border}`
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200/70">
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${
                            isSick
                              ? "bg-rose-500"
                              : hasWarnings
                                ? "bg-amber-500"
                                : accent.dot
                          }`}
                        />
                        <h3 className="font-bold text-slate-900">
                          {cleaner.name}
                        </h3>
                        {!isSick && hasWarnings && (
                          <span className="rounded-full bg-amber-100 border border-amber-300 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-900">
                            Huomio
                          </span>
                        )}
                        <span className="text-xs text-slate-400">•</span>
                        <span className="text-xs font-medium text-slate-600">
                          {totalHours} h tänään • {weeklyHours} h / vko (
                          {cleaner.baseArea})
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1.5 mt-1.5 pl-4">
                        <span className="inline-flex items-center rounded-md bg-white/80 border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                          {cleaner.hasCar ? "Auto käytössä" : "Julkiset"}
                        </span>
                        {cleaner.allergies.map((allergy) => (
                          <span
                            key={allergy}
                            className="inline-flex items-center rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 text-[11px] font-medium text-rose-700"
                          >
                            Allergia: {allergy === "CAT" ? "Kissa" : "Koira"}
                          </span>
                        ))}
                      </div>
                    </div>

                    <select
                      aria-label={`Tila: ${cleaner.name}`}
                      value={cleaner.status}
                      onChange={(e) =>
                        handleStatusChange(
                          cleaner.id,
                          e.target.value as CleanerStatus,
                        )
                      }
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#061356] ${
                        isSick
                          ? "border-rose-300 bg-rose-100 text-rose-800"
                          : hasWarnings
                            ? "border-amber-300 bg-amber-100 text-amber-900"
                            : "border-emerald-200 bg-emerald-50 text-emerald-800"
                      }`}
                    >
                      {Object.entries(STATUS_LABELS).map(([val, label]) => (
                        <option key={val} value={val}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="mt-3">
                    {isSick ? (
                      <p className="text-xs font-medium text-rose-700 py-1.5">
                        Sairastunut – päivän vuorot siirretty oikealle
                        sijaistettaviksi.
                      </p>
                    ) : shiftValidations.length === 0 ? (
                      <p className="text-xs text-slate-400 py-1.5">
                        Ei sijoitettuja vuoroja.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {shiftValidations.map(({ shift, validation }) => {
                          const shiftHasWarning =
                            validation.warnings.length > 0;
                          return (
                            <div
                              key={shift.id}
                              className={`rounded-lg border px-3 py-2.5 flex items-center justify-between gap-3 transition ${
                                shiftHasWarning
                                  ? "border-amber-300 bg-amber-50/90"
                                  : "border-slate-200/80 bg-white hover:bg-slate-50"
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`font-mono text-xs font-semibold border px-2 py-0.5 rounded ${
                                      shiftHasWarning
                                        ? "bg-amber-100 text-amber-950 border-amber-300"
                                        : accent.badge
                                    }`}
                                  >
                                    {formatTimeRange(
                                      shift.startHour,
                                      shift.durationHours,
                                    )}
                                  </span>
                                  {shift.originalDay && (
                                    <span className="rounded bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-semibold text-[#061356]">
                                      Siirretty (alkup.{" "}
                                      {
                                        DAYS_OF_WEEK.find(
                                          (d) => d.id === shift.originalDay,
                                        )?.short
                                      }
                                      )
                                    </span>
                                  )}
                                  <span className="font-semibold text-sm text-slate-900">
                                    {shift.customerName}
                                  </span>
                                  <span className="text-xs text-slate-500">
                                    • {shift.area}
                                  </span>
                                </div>

                                {(shift.requirements.length > 0 ||
                                  shiftHasWarning) && (
                                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                    {shift.requirements.map((req) => (
                                      <span
                                        key={req}
                                        className="rounded bg-white border border-slate-200 px-1.5 py-0.5 text-[11px] font-medium text-slate-700"
                                      >
                                        {REQUIREMENT_LABELS[req]}
                                      </span>
                                    ))}
                                    {validation.warnings.map((w, idx) => (
                                      <span
                                        key={idx}
                                        className="rounded bg-amber-200/70 px-2 py-0.5 text-[11px] font-semibold text-amber-950"
                                      >
                                        Huom: {w}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>

                              <button
                                onClick={() => handleUnassignShift(shift.id)}
                                className="shrink-0 text-xs font-medium text-slate-400 hover:text-rose-600 px-2 py-1 rounded hover:bg-rose-50 transition cursor-pointer"
                              >
                                Vapauta
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#061356]/80">
              Vaatii sijaistusta ({openShifts.length})
            </h2>
          </div>

          {canOptimize && (
            <div className="rounded-xl border border-[#061356]/20 bg-white p-4 space-y-3 shadow-2xs">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-[#061356]">
                    Automaattinen sijoittelu
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {openShifts.length > 0
                      ? "Ehdottaa parhaat tekijät sääntöjen ja sijainnin perusteella."
                      : "Aikataulussa on varoituksia – optimoi vuorojako selkeämmäksi."}
                  </p>
                </div>
                <button
                  onClick={handleGenerateSuggestions}
                  className="shrink-0 rounded-lg bg-[#061356] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0b1f82] shadow-2xs transition cursor-pointer"
                >
                  Ehdota jakoa
                </button>
              </div>

              {suggestions && (
                <div className="space-y-2 pt-2.5 border-t border-slate-100">
                  {suggestions.map((sug) => (
                    <div
                      key={sug.shiftId}
                      className="rounded-lg bg-slate-50 p-2.5 border border-slate-200/80 text-xs space-y-1"
                    >
                      <div className="font-semibold text-slate-900">
                        {sug.shiftLabel}
                      </div>
                      <div
                        className={
                          sug.suggestedCleanerId
                            ? "text-emerald-700 font-medium"
                            : "text-rose-700 font-medium"
                        }
                      >
                        {sug.reason}
                      </div>
                      {sug.warning && (
                        <div className="text-amber-800 font-medium">
                          Huom: {sug.warning}
                        </div>
                      )}
                    </div>
                  ))}

                  {suggestions.some((s) => s.suggestedCleanerId !== null) && (
                    <button
                      onClick={handleApplySuggestions}
                      className="w-full mt-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 shadow-2xs transition cursor-pointer"
                    >
                      Hyväksy ja toteuta ehdotukset
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {openShifts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <p className="text-sm font-semibold text-[#061356]">
                Kaikki päivän keikat on hoidettu
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Kokeile poikkeustilannetta merkitsemällä työntekijä
                sairastuneeksi.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {openShifts.map((shift) => {
                const evaluations = cleaners.map((c) => ({
                  cleaner: c,
                  validation: validateAssignment(c, shift, dayShifts),
                }));

                const validOptions = evaluations.filter(
                  (e) => e.validation.valid,
                );
                const blockedOptions = evaluations.filter(
                  (e) => !e.validation.valid,
                );
                const isExpanded = !!expandedBlockedIds[shift.id];

                return (
                  <div
                    key={shift.id}
                    className="rounded-xl border border-amber-300 bg-white p-4 shadow-2xs space-y-3"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold bg-amber-100 text-amber-950 px-2 py-0.5 rounded">
                            {formatTimeRange(
                              shift.startHour,
                              shift.durationHours,
                            )}
                          </span>
                          {shift.originalDay && (
                            <span className="rounded bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-semibold text-[#061356]">
                              Siirretty (alkup.{" "}
                              {
                                DAYS_OF_WEEK.find(
                                  (d) => d.id === shift.originalDay,
                                )?.short
                              }
                              )
                            </span>
                          )}
                        </div>
                        <span className="text-xs font-semibold text-slate-500">
                          {shift.area}
                        </span>
                      </div>
                      <h3 className="font-bold text-slate-900 mt-1.5">
                        {shift.customerName}
                      </h3>

                      {shift.requirements.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {shift.requirements.map((req) => (
                            <span
                              key={req}
                              className="rounded bg-slate-100 border border-slate-200 px-2 py-0.5 text-xs font-medium text-slate-700"
                            >
                              {REQUIREMENT_LABELS[req]}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="pt-2.5 border-t border-slate-100 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {validOptions.length > 0 ? (
                          validOptions.map(({ cleaner, validation }) => {
                            const hasWarn = validation.warnings.length > 0;
                            return (
                              <button
                                key={cleaner.id}
                                onClick={() =>
                                  handleAssignShift(shift.id, cleaner.id)
                                }
                                title={
                                  hasWarn ? validation.warnings[0] : undefined
                                }
                                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                                  hasWarn
                                    ? "bg-amber-500 text-white hover:bg-amber-600"
                                    : "bg-emerald-600 text-white hover:bg-emerald-700"
                                }`}
                              >
                                <span>+ {cleaner.name.split(" ")[0]}</span>
                                {hasWarn && <span>(Huom)</span>}
                              </button>
                            );
                          })
                        ) : (
                          <span className="text-xs font-medium text-rose-700">
                            Ei suoraan vapaata tekijää tälle päivälle
                          </span>
                        )}
                      </div>

                      {blockedOptions.length > 0 && (
                        <div>
                          <button
                            onClick={() => toggleBlockedDetails(shift.id)}
                            className="text-[11px] font-medium text-slate-400 hover:text-slate-600 transition cursor-pointer"
                          >
                            {isExpanded
                              ? "Piilota estetyt tekijät"
                              : `Näytä estetyt tekijät (${blockedOptions.length})`}
                          </button>

                          {isExpanded && (
                            <div className="mt-1.5 space-y-1 rounded-lg bg-rose-50/70 border border-rose-100 p-2">
                              {blockedOptions.map(({ cleaner, validation }) => (
                                <div
                                  key={cleaner.id}
                                  className="text-[11px] text-rose-800"
                                >
                                  <strong>{cleaner.name}:</strong>{" "}
                                  {validation.blockers[0]}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      <div className="pt-2 border-t border-slate-100 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor={`start-time-${shift.id}`}
                            className="text-[11px] text-slate-500"
                          >
                            Siirrä kellonaikaa ({shift.durationHours} h):
                          </label>
                          <select
                            id={`start-time-${shift.id}`}
                            value={shift.startHour}
                            onChange={(e) =>
                              handleChangeShiftTime(
                                shift.id,
                                Number(e.target.value),
                              )
                            }
                            className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-[#061356] focus:outline-none focus:ring-1 focus:ring-[#061356] cursor-pointer"
                          >
                            {START_HOUR_OPTIONS.map((hour) => (
                              <option key={hour} value={hour}>
                                {formatTimeRange(hour, shift.durationHours)}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-500">
                            Siirrä toiselle päivälle:
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {otherDays.map((d) => (
                              <button
                                key={d.id}
                                onClick={() =>
                                  handleMoveShiftToDay(shift.id, d.id)
                                }
                                className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-[#061356] hover:bg-[#061356] hover:text-white transition cursor-pointer"
                              >
                                {d.short}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {pendingContacts.length > 0 && (
            <div className="rounded-xl border border-[#061356]/25 bg-white p-4 space-y-3 shadow-xs">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#061356]">
                  Julkaisemattomat aikataulumuutokset ({pendingContacts.length})
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Merkitse muutokset ilmoitetuksi asiakkaille ennen muutosten
                  tallentamista.
                </p>
              </div>

              <div className="space-y-2">
                {pendingContacts.map((item) => (
                  <div
                    key={item.shift.id}
                    className={`rounded-lg border p-2.5 flex items-center justify-between gap-2 transition ${
                      item.notified
                        ? "border-emerald-200 bg-emerald-50/50"
                        : "border-amber-200 bg-amber-50/60"
                    }`}
                  >
                    <label className="flex items-start gap-2 cursor-pointer min-w-0">
                      <input
                        type="checkbox"
                        checked={item.notified}
                        onChange={() =>
                          handleToggleContactNotified(item.shift.id)
                        }
                        className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-[#061356] focus:ring-[#061356] cursor-pointer"
                      />
                      <span className="text-xs text-slate-800 leading-tight">
                        <strong className="font-semibold">
                          {item.shift.customerName}
                        </strong>{" "}
                        <span className="text-slate-500">
                          ({item.changeSummary})
                        </span>
                      </span>
                    </label>

                    <button
                      onClick={() => handleCopyContactMessage(item)}
                      className="shrink-0 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-[#061356] hover:bg-slate-50 transition cursor-pointer"
                    >
                      Kopioi viesti
                    </button>
                  </div>
                ))}
              </div>

              {(() => {
                const remainingCount = pendingContacts.filter(
                  (p) => !p.notified,
                ).length;
                const allNotified = remainingCount === 0;

                return (
                  <button
                    disabled={!allNotified}
                    onClick={handlePublishChanges}
                    className={`w-full rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                      allNotified
                        ? "bg-emerald-600 text-white hover:bg-emerald-700 shadow-2xs cursor-pointer"
                        : "bg-slate-200 text-slate-500 cursor-not-allowed"
                    }`}
                  >
                    {allNotified
                      ? "Tallenna ja julkaise muutokset"
                      : `Tallenna muutokset (ilmoita vielä ${remainingCount} asiakkaalle)`}
                  </button>
                );
              })()}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

export default App;
