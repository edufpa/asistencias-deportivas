import type { Category, SessionType } from "@prisma/client";

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** Horario de un turno: uno o varios días, una o varias categorías (vacío = todas). */
export type SeasonSlotConfig = {
  weekdays: number[];
  categories: Category[];
  startTime: string;
  endTime: string;
};

export type SeasonSessionConfig = {
  sessionType: SessionType;
  weekdays: number[];
  /** Categorías a las que aplica el turno. Vacío = todas. */
  categories: Category[];
  /** Horarios por día y categoría. Vacío = sin horario definido. */
  slots: SeasonSlotConfig[];
  sortOrder: number;
};

export type SeasonSessionOption = {
  value: SessionType;
  label: string;
  short: string;
  weekdays: number[];
  categories?: Category[];
  /** Horario resuelto para la fecha y categoría consultadas (HH:MM), si está definido. */
  startTime?: string | null;
  endTime?: string | null;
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

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidTime(value: unknown): value is string {
  return typeof value === "string" && TIME_PATTERN.test(value);
}

export function formatTimeRange(startTime?: string | null, endTime?: string | null): string {
  return startTime && endTime ? `${startTime}–${endTime}` : "";
}

/** Primer día con entrenamientos de la temporada. */
export function effectiveTrainingStart(period: {
  startDate: string;
  trainingStartDate: string | null;
}): string {
  return period.trainingStartDate ?? period.startDate;
}

/**
 * Horario que corresponde a un día y categoría. Un horario con categorías específicas
 * tiene prioridad sobre uno de "todas las categorías".
 */
export function resolveSlot(
  slots: SeasonSlotConfig[],
  weekday: number,
  category?: Category | null
): SeasonSlotConfig | null {
  const forDay = slots.filter((slot) => slot.weekdays.includes(weekday));
  if (category) {
    const specific = forDay.find((slot) => slot.categories.includes(category));
    if (specific) return specific;
  }
  return forDay.find((slot) => slot.categories.length === 0) ?? null;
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

export function buildSeasonSessionOptions(
  sessions: SeasonSessionConfig[],
  context?: { weekday?: number; category?: Category | null }
): SeasonSessionOption[] {
  const ordered = [...sessions].sort(
    (a, b) =>
      (a.sortOrder || SESSION_SORT_ORDER[a.sessionType]) -
      (b.sortOrder || SESSION_SORT_ORDER[b.sessionType])
  );

  return ordered.map((session) => {
    const label = SESSION_LABELS[session.sessionType];
    const slot =
      context?.weekday !== undefined
        ? resolveSlot(session.slots ?? [], context.weekday, context.category)
        : null;
    return {
      value: session.sessionType,
      label,
      short: label,
      weekdays: session.weekdays,
      categories: session.categories,
      startTime: slot?.startTime ?? null,
      endTime: slot?.endTime ?? null,
      sortOrder: session.sortOrder,
    };
  });
}

export function fallbackSeasonSessionOptions(includePesas = true): SeasonSessionOption[] {
  const sessions: SeasonSessionConfig[] = [
    { sessionType: "TURNO_MANANA", weekdays: [], categories: [], slots: [], sortOrder: 1 },
    { sessionType: "TURNO_TARDE", weekdays: [], categories: [], slots: [], sortOrder: 2 },
    ...(includePesas ? [{ sessionType: "PESAS" as const, weekdays: [], categories: [], slots: [], sortOrder: 3 }] : []),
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
  "SUB15",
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
    slots?: {
      weekdays?: number[];
      categories?: string[];
      startTime?: string;
      endTime?: string;
    }[];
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

/** Detecta dos horarios que se pisan: mismo día y alguna categoría en común. */
function findSlotConflict(slots: SeasonSlotConfig[]): string | null {
  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      const a = slots[i];
      const b = slots[j];
      const sharedDay = a.weekdays.find((d) => b.weekdays.includes(d));
      if (sharedDay === undefined) continue;
      const bothAll = a.categories.length === 0 && b.categories.length === 0;
      const sharedCategory = a.categories.some((c) => b.categories.includes(c));
      if (bothAll || sharedCategory) {
        return "Hay dos horarios para el mismo día y categoría en un mismo turno";
      }
    }
  }
  return null;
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

    const slots: SeasonSlotConfig[] = [];
    for (const slot of Array.isArray(session.slots) ? session.slots : []) {
      if (!isValidTime(slot.startTime) || !isValidTime(slot.endTime)) {
        return { ok: false, error: "Los horarios deben tener formato HH:MM (24 horas)" };
      }
      if (slot.startTime >= slot.endTime) {
        return { ok: false, error: "La hora de fin debe ser posterior a la de inicio" };
      }
      const slotWeekdays = normalizeWeekdays(slot.weekdays);
      const days = slotWeekdays.length > 0 ? slotWeekdays : weekdays.length > 0 ? weekdays : [0, 1, 2, 3, 4, 5, 6];
      if (weekdays.length > 0 && days.some((d) => !weekdays.includes(d))) {
        return { ok: false, error: "Un horario usa un día en el que el turno no se entrena" };
      }
      const slotCategories = normalizeCategories(slot.categories);
      if (categories.length > 0 && slotCategories.some((c) => !categories.includes(c))) {
        return { ok: false, error: "Un horario usa una categoría que no pertenece al turno" };
      }
      slots.push({
        weekdays: days,
        categories: slotCategories,
        startTime: slot.startTime,
        endTime: slot.endTime,
      });
    }
    const conflict = findSlotConflict(slots);
    if (conflict) return { ok: false, error: conflict };

    normalized.push({
      sessionType,
      weekdays,
      categories,
      slots,
      sortOrder: session.sortOrder || SESSION_SORT_ORDER[sessionType],
    });
  }

  return {
    ok: true,
    data: { name, startDate, endDate, trainingStartDate, sessions: normalized },
  };
}

