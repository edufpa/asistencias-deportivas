import "server-only";

import type { Category, SessionType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  buildSeasonSessionOptions,
  effectiveTrainingStart,
  fallbackSeasonSessionOptions,
  normalizeDateOnly,
  parseDateOnlyUtc,
  sessionAppliesToCategory,
  sessionRunsOnWeekday,
  SESSION_SORT_ORDER,
  weekdayFromDateOnly,
  type AttendanceSeasonPeriodDto,
  type SeasonSessionConfig,
  type SeasonSlotConfig,
  type SeasonSessionOption,
  validateAttendanceSeasonPayload,
  type AttendanceSeasonPayload,
  type AttendanceSeasonPayloadInput,
} from "@/lib/attendanceSeasonShared";

export { validateAttendanceSeasonPayload };
export type { AttendanceSeasonPayload, AttendanceSeasonPayloadInput };

type PeriodRow = {
  id: string;
  name: string;
  startDate: Date;
  endDate: Date;
  trainingStartDate: Date | null;
  sessions: {
    sessionType: SessionType;
    weekdays: number[];
    categories: Category[];
    sortOrder: number;
    slots: { weekday: number; categories: Category[]; startTime: string; endTime: string }[];
  }[];
};



const SESSION_INCLUDE = { sessions: { include: { slots: true } } } as const;

/** Agrupa los horarios guardados por día en filas con los mismos días/categorías/horas. */
function groupSlots(
  rows: { weekday: number; categories: Category[]; startTime: string; endTime: string }[]
): SeasonSlotConfig[] {
  const groups = new Map<string, SeasonSlotConfig>();
  for (const row of rows) {
    const categories = [...row.categories].sort();
    const key = `${categories.join(",")}|${row.startTime}|${row.endTime}`;
    const group = groups.get(key);
    if (group) group.weekdays.push(row.weekday);
    else
      groups.set(key, {
        weekdays: [row.weekday],
        categories,
        startTime: row.startTime,
        endTime: row.endTime,
      });
  }
  return Array.from(groups.values())
    .map((g) => ({ ...g, weekdays: [...g.weekdays].sort((a, b) => a - b) }))
    .sort((a, b) => a.weekdays[0] - b.weekdays[0] || a.startTime.localeCompare(b.startTime));
}

/** Un registro por día para guardar en la base. */
export function expandSlotsForDb(slots: SeasonSlotConfig[]) {
  return slots.flatMap((slot) =>
    slot.weekdays.map((weekday) => ({
      weekday,
      categories: slot.categories,
      startTime: slot.startTime,
      endTime: slot.endTime,
    }))
  );
}

/** Datos anidados para crear los turnos de un periodo (con sus horarios). */
export function sessionsCreateData(sessions: SeasonSessionConfig[]) {
  return sessions.map((session) => ({
    sessionType: session.sessionType,
    weekdays: session.weekdays,
    categories: session.categories,
    sortOrder: session.sortOrder,
    slots: { create: expandSlotsForDb(session.slots) },
  }));
}

function toDto(period: PeriodRow): AttendanceSeasonPeriodDto {
  return {
    id: period.id,
    name: period.name,
    startDate: normalizeDateOnly(period.startDate),
    endDate: normalizeDateOnly(period.endDate),
    trainingStartDate: period.trainingStartDate ? normalizeDateOnly(period.trainingStartDate) : null,
    sessions: [...period.sessions]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((s) => ({
        sessionType: s.sessionType,
        weekdays: s.weekdays,
        categories: s.categories,
        slots: groupSlots(s.slots),
        sortOrder: s.sortOrder,
      })),
  };
}

export async function listAttendanceSeasonPeriods(): Promise<AttendanceSeasonPeriodDto[]> {
  const periods = await prisma.attendanceSeasonPeriod.findMany({
    orderBy: [{ startDate: "asc" }, { endDate: "asc" }],
    include: SESSION_INCLUDE,
  });
  return periods.map(toDto);
}

export async function findAttendanceSeasonPeriod(
  id: string
): Promise<AttendanceSeasonPeriodDto | null> {
  const period = await prisma.attendanceSeasonPeriod.findUnique({
    where: { id },
    include: SESSION_INCLUDE,
  });
  return period ? toDto(period) : null;
}

export async function getActiveAttendanceSeasonPeriod(
  dateOnly: string
): Promise<AttendanceSeasonPeriodDto | null> {
  const date = parseDateOnlyUtc(dateOnly);
  if (!date) return null;

  const periods = await prisma.attendanceSeasonPeriod.findMany({
    where: {
      startDate: { lte: date },
      endDate: { gte: date },
    },
    orderBy: [{ startDate: "desc" }, { endDate: "asc" }],
    include: SESSION_INCLUDE,
    take: 1,
  });

  if (!periods[0]) return null;
  const weekday = weekdayFromDateOnly(dateOnly);
  const dto = toDto(periods[0]);
  return {
    ...dto,
    sessions: dto.sessions.filter((session) => sessionRunsOnWeekday(session, weekday)),
  };
}

/**
 * Turnos disponibles para una fecha. Con `category`, solo los asignados a esa categoría
 * (puede quedar vacío si la categoría no entrena ese día).
 */
export async function getAttendanceSeasonOptionsForDate(
  dateOnly: string,
  category?: Category | null
): Promise<{
  period: AttendanceSeasonPeriodDto | null;
  options: SeasonSessionOption[];
}> {
  const period = await getActiveAttendanceSeasonPeriod(dateOnly);
  if (!period) return { period, options: fallbackSeasonSessionOptions(true) };
  // Antes de la fecha efectiva de inicio no hay entrenamientos.
  if (dateOnly < effectiveTrainingStart(period)) return { period, options: [] };
  if (period.sessions.length === 0) {
    return { period, options: fallbackSeasonSessionOptions(true) };
  }
  const sessions = category
    ? period.sessions.filter((session) => sessionAppliesToCategory(session, category))
    : period.sessions;
  return {
    period,
    options: buildSeasonSessionOptions(sessions, {
      weekday: weekdayFromDateOnly(dateOnly),
      category,
    }),
  };
}

export async function isSessionTypeEnabledForDate(
  dateOnly: string,
  sessionType: SessionType,
  category?: Category | null
): Promise<boolean> {
  const period = await getActiveAttendanceSeasonPeriod(dateOnly);
  if (!period) return true;
  if (dateOnly < effectiveTrainingStart(period)) return false;
  return period.sessions.some(
    (session) =>
      session.sessionType === sessionType &&
      (!category || sessionType === "PESAS" || sessionAppliesToCategory(session, category))
  );
}

export async function getAttendanceSeasonOptionsForReportRange(
  from: Date | null,
  to: Date | null
): Promise<SeasonSessionOption[]> {
  if (!from || !to) return fallbackSeasonSessionOptions(true);

  const periods = await prisma.attendanceSeasonPeriod.findMany({
    where: {
      startDate: { lte: to },
      endDate: { gte: from },
    },
    orderBy: [{ startDate: "asc" }, { endDate: "asc" }],
    include: SESSION_INCLUDE,
  });

  if (periods.length === 0) return fallbackSeasonSessionOptions(true);

  const sessionsByType = new Map<SessionType, SeasonSessionConfig>();
  for (const period of periods) {
    for (const session of period.sessions) {
      if (!sessionsByType.has(session.sessionType)) {
        sessionsByType.set(session.sessionType, {
          sessionType: session.sessionType,
          weekdays: [],
          categories: [],
          slots: [],
          sortOrder: session.sortOrder || SESSION_SORT_ORDER[session.sessionType],
        });
      }
    }
  }

  return buildSeasonSessionOptions(Array.from(sessionsByType.values()));
}

export async function resolveSeasonReportDateRange(
  period: string | null
): Promise<{ from: Date | null; to: Date | null }> {
  if (!period?.startsWith("season:")) return { from: null, to: null };
  const id = period.slice("season:".length);
  const season = await prisma.attendanceSeasonPeriod.findUnique({
    where: { id },
    select: { startDate: true, endDate: true },
  });
  if (!season) return { from: null, to: null };
  const to = new Date(season.endDate);
  to.setUTCHours(23, 59, 59, 999);
  return { from: season.startDate, to };
}

export async function hasAttendanceSeasonOverlap(input: {
  startDate: string;
  endDate: string;
  excludeId?: string;
}): Promise<boolean> {
  const start = parseDateOnlyUtc(input.startDate);
  const end = parseDateOnlyUtc(input.endDate);
  if (!start || !end) return false;
  const overlap = await prisma.attendanceSeasonPeriod.findFirst({
    where: {
      ...(input.excludeId ? { id: { not: input.excludeId } } : {}),
      startDate: { lte: end },
      endDate: { gte: start },
    },
    select: { id: true },
  });
  return Boolean(overlap);
}
