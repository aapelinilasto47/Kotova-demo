export type CleanerStatus = "ACTIVE" | "SICK" | "LATE";

export type RequirementTag = "CAT" | "DOG" | "OFFICE_KEY" | "CAR_REQUIRED";

export type DayOfWeek = "MA" | "TI" | "KE" | "TO" | "PE";

export interface Cleaner {
  id: string;
  name: string;
  status: CleanerStatus;
  allergies: RequirementTag[]; // esim. ['CAT']
  hasCar: boolean;
  baseArea: string;
}

export interface Shift {
  id: string;
  day?: DayOfWeek;
  originalDay?: DayOfWeek;
  customerName: string;
  area: string;
  startHour: number; // esim. 9 = 09:00, 13.5 = 13:30
  durationHours: number;
  assignedCleanerId: string | null; // null = avoin / vaatii sijaistusta
  requirements: RequirementTag[];
  notes?: string;
}

export interface ValidationResult {
  valid: boolean;
  blockers: string[]; // Estää siirron (esim. päällekkäisyys, kissa-allergia)
  warnings: string[]; // Varoittaa mutta sallii (esim. tiukka siirtymäaika eri alueelle)
}

export interface ReassignmentSuggestion {
  shiftId: string;
  shiftLabel: string;
  suggestedCleanerId: string | null;
  suggestedCleanerName: string | null;
  reason: string;
  warning?: string;
}
