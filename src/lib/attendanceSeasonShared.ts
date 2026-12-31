import type { Category, SessionType } from "@prisma/client";

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type SeasonSessionConfig = {
  sessionType: SessionType;
  weekdays: number[];
  /** Categorías a las que aplica el turno. Vacío = todas. */
  categories: Category[];
  sortOrder: number;
};

export type SeasonSessionOption = {
  value: SessionType;
  label: string;
  short: string;
  weekdays: number[];
  categories?: Category[];
  sortOrder: number;
};

export type AttendanceSeasonPeriodDto = {
  id: string;
  name: string;
  /** Vigencia de la temporada: desde */
  startDate: string;
  /** Vigencia de la temporada: hasta */
  endDate: string;
  /** Fecha efectiva de inicio de entrenamientos. null = desde startDate. */
  trainingStartDate: string | null;
  sessions: SeasonSessionConfig[];
};

export const SESSION_LABELS: Record<SessionType, string> = {
  TURNO_MANANA: "Piscina 1",
  TURNO_TARDE: "Piscina 2",
  PESAS: "Pesas",
};

/** Primer día con entrenamientos de la temporada. */
export function effectiveTrainingStart(period: {
  startDate: string;
  trainingStartDate: string | null;
}): string {
  return period.trainingStartDate ?? period.startDate;
}

export const WEEKDAY_OPTIONS: { value: Weekday; label: string; short: string }[] = [
  { value: 1, label: "Lunes", short: "Lun" },
  { value: 2, label: "Martes", short: "Mar" },
  { value: 3, label: "Miércoles", short: "Mié" },
  { value: 4, label: "Jueves", short: "Jue" },
  { value: 5, label: "Viernes", short: "Vie" },
  { value: 6, label: "Sábado", short: "Sáb" },
  { value: 0, label: "Domingo", short: "Dom" },
];

export const SESSION_SORT_ORDER: Record<SessionType, number> = {
  TURNO_MANANA: 1,
  TURNO_TARDE: 2,
  PESAS: 3,
};

export function isPoolSession(sessionType: SessionType): boolean {
  return sessionType === "TURNO_MANANA" || sessionType === "TURNO_TARDE";
}

export function normalizeDateOnly(value: Date | string): string {
  if (value instanceof Date) return value.toISOString().split("T")[0];
  return String(value).split("T")[0];
}

export function parseDateOnlyUtc(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  return new Date(`${value}T00:00:00.000Z`);
}

export function weekdayFromDateOnly(value: string): Weekday {
  return new Date(`${value}T00:00:00.000Z`).getUTCDay() as Weekday;
}

export function sessionRunsOnWeekday(
  session: { weekdays: number[] },
  weekday: number
): boolean {
  return session.weekdays.length === 0 || session.weekdays.includes(weekday);
}

/** Un turno sin categorías aplica a todas. */
export function sessionAppliesToCategory(
  session: { categories?: Category[] },
  category: Category
): boolean {
  return !session.categories || session.categories.length === 0 || session.categories.includes(category);
}

export function buildSeasonSessionOptions(sessions: SeasonSessionConfig[]): SeasonSessionOption[] {
  const ordered = [...sessions].sort(
    (a, b) =>
      (a.sortOrder || SESSION_SORT_ORDER[a.sessionType]) -
      (b.sortOrder || SESSION_SORT_ORDER[b.sessionType])
  );
  return ordered.map((session) => {
    const label = SESSION_LABELS[session.sessionType];
    return {
      value: session.sessionType,
      label,
      short: label,
      weekdays: session.weekdays,
      categories: session.categories,
      sortOrder: session.sortOrder,
    };
  });
}

export function fallbackSeasonSessionOptions(includePesas = true): SeasonSessionOption[] {
  const sessions: SeasonSessionConfig[] = [
    { sessionType: "TURNO_MANANA", weekdays: [], categories: [], sortOrder: 1 },
    { sessionType: "TURNO_TARDE", weekdays: [], categories: [], sortOrder: 2 },
    ...(includePesas ? [{ sessionType: "PESAS" as const, weekdays: [], categories: [], sortOrder: 3 }] : []),
  ];
  return buildSeasonSessionOptions(sessions);
}

export function describeWeekdays(weekdays: number[]): string {
  if (weekdays.length === 0) return "Todos los días";
  const ordered = WEEKDAY_OPTIONS.filter((d) => weekdays.includes(d.value));
  return ordered.map((d) => d.short).join(", ");
}

export type AttendanceSeasonPayload = {
  name: string;
  startDate: string;
  endDate: string;
  trainingStartDate: string | null;
  sessions: SeasonSessionConfig[];
};

const VALID_CATEGORIES: Category[] = [
  "SUB10",
  "SUB12",
  "SUB14",
  "SUB16",
  "SUB18",
  "OPEN",
  "MASTER",
];

export type AttendanceSeasonPayloadInput = {
  name?: string;
  startDate?: string;
  endDate?: string;
  trainingStartDate?: string | null;
  sessions?: {
    sessionType?: string;
    weekdays?: number[];
    categories?: string[];
    sortOrder?: number;
  }[];
};

function normalizeWeekdays(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(value.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))
  ).sort((a, b) => a - b);
}

function normalizeCategories(value: unknown): Category[] {
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(value.filter((c): c is Category => VALID_CATEGORIES.includes(c))));
}

export function validateAttendanceSeasonPayload(
  body: AttendanceSeasonPayloadInput
): { ok: true; data: AttendanceSeasonPayload } | { ok: false; error: string } {
  const name = String(body.name ?? "").trim();
  const startDate = String(body.startDate ?? "");
  const endDate = String(body.endDate ?? "");
  const start = parseDateOnlyUtc(startDate);
  const end = parseDateOnlyUtc(endDate);
  const sessions = Array.isArray(body.sessions) ? body.sessions : [];

  if (!name) return { ok: false, error: "El nombre del periodo es requerido" };
  if (!start || !end) return { ok: false, error: "Fechas inválidas" };
  if (start > end) return { ok: false, error: "La fecha de inicio no puede ser posterior al fin" };
  if (sessions.length === 0) return { ok: false, error: "Seleccioná al menos un turno" };

  // Fecha efectiva de inicio de entrenamientos: vacía = desde el inicio de la vigencia.
  let trainingStartDate: string | null = null;
  if (body.trainingStartDate) {
    const training = parseDateOnlyUtc(String(body.trainingStartDate));
    if (!training) return { ok: false, error: "Fecha de inicio de entrenamientos inválida" };
    if (training < start || training > end) {
      return {
        ok: false,
        error: "El inicio de entrenamientos debe estar dentro de la vigencia de la temporada",
      };
    }
    if (String(body.trainingStartDate) !== startDate) trainingStartDate = String(body.trainingStartDate);
  }

  const seen = new Set<SessionType>();
  const normalized: SeasonSessionConfig[] = [];
  for (const session of sessions) {
    const sessionType = session.sessionType as SessionType;
    if (!["TURNO_MANANA", "TURNO_TARDE", "PESAS"].includes(sessionType)) {
      return { ok: false, error: "Turno inválido" };
    }
    if (seen.has(sessionType)) return { ok: false, error: "Hay turnos duplicados" };
    seen.add(sessionType);

    const weekdays = normalizeWeekdays(session.weekdays);
    // Pesas se ofrece a todas las categorías (tiene su propia pantalla con grupos);
    // lo que varía por categoría y día son sus horarios.
    const categories = sessionType === "PESAS" ? [] : normalizeCategories(session.categories);

    normalized.push({
      sessionType,
      weekdays,
      categories,
      sortOrder: session.sortOrder || SESSION_SORT_ORDER[sessionType],
    });
  }

  return {
    ok: true,
    data: { name, startDate, endDate, trainingStartDate, sessions: normalized },
  };
}

