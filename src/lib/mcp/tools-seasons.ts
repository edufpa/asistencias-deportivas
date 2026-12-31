import { prisma } from "@/lib/prisma";
import { log } from "@/lib/logger";
import type { McpAuthContext } from "@/lib/mcp/oauth";
import { mcpForbidden } from "@/lib/mcp/authz";
import { canAccessAdminPanel } from "@/lib/permissions";
import {
  hasAttendanceSeasonOverlap,
  listAttendanceSeasonPeriods,
  sessionsCreateData,
  validateAttendanceSeasonPayload,
  type AttendanceSeasonPayload,
  type AttendanceSeasonPayloadInput,
} from "@/lib/attendanceSeason";
import { parseDateOnlyUtc } from "@/lib/attendanceSeasonShared";

type SeasonArgs = {
  name: string;
  startDate: string;
  endDate: string;
  trainingStartDate?: string | null;
  sessions: {
    sessionType: "TURNO_MANANA" | "TURNO_TARDE" | "PESAS";
    weekdays?: number[];
    categories?: string[];
    slots?: {
      weekdays?: number[];
      categories?: string[];
      startTime: string;
      endTime: string;
    }[];
  }[];
};

function assertAdmin(ctx: McpAuthContext): void {
  if (!canAccessAdminPanel(ctx.role)) {
    mcpForbidden("Solo administración puede gestionar las temporadas");
  }
}

function validate(args: SeasonArgs): AttendanceSeasonPayload {
  const result = validateAttendanceSeasonPayload(args as AttendanceSeasonPayloadInput);
  if (!result.ok) throw new Error(result.error);
  return result.data;
}

/**
 * Periodos con el detalle de cada turno: días, categorías (vacío = todas) y horarios
 * por día y categoría, más la vigencia y la fecha efectiva de inicio de entrenamientos.
 */
export async function listAttendanceSeasons(ctx: McpAuthContext) {
  assertAdmin(ctx);
  const periods = await listAttendanceSeasonPeriods();
  return [...periods].reverse();
}

export async function createAttendanceSeason(ctx: McpAuthContext, args: SeasonArgs) {
  assertAdmin(ctx);
  const data = validate(args);
  if (await hasAttendanceSeasonOverlap(data)) {
    throw new Error("Ya existe un periodo de temporada que cruza esas fechas");
  }

  const period = await prisma.attendanceSeasonPeriod.create({
    data: {
      name: data.name,
      startDate: parseDateOnlyUtc(data.startDate)!,
      endDate: parseDateOnlyUtc(data.endDate)!,
      trainingStartDate: data.trainingStartDate ? parseDateOnlyUtc(data.trainingStartDate) : null,
      sessions: { create: sessionsCreateData(data.sessions) },
    },
    select: { id: true },
  });

  await log({
    userId: ctx.userId,
    action: "SEASON_CREATED",
    entity: "attendance_season",
    entityId: period.id,
    detail: `Periodo "${data.name}" (${data.startDate} → ${data.endDate}) creado vía MCP`,
  });

  return (await listAttendanceSeasonPeriods()).find((p) => p.id === period.id);
}

/** Reemplaza nombre, fechas y turnos del periodo (se envía el conjunto completo). */
export async function updateAttendanceSeason(ctx: McpAuthContext, args: SeasonArgs & { id: string }) {
  assertAdmin(ctx);
  const existing = await prisma.attendanceSeasonPeriod.findUnique({
    where: { id: args.id },
    select: { id: true },
  });
  if (!existing) throw new Error("Periodo no encontrado");

  const data = validate(args);
  if (await hasAttendanceSeasonOverlap({ ...data, excludeId: args.id })) {
    throw new Error("Ya existe un periodo de temporada que cruza esas fechas");
  }

  await prisma.$transaction(async (tx) => {
    await tx.attendanceSeasonPeriodSession.deleteMany({ where: { periodId: args.id } });
    await tx.attendanceSeasonPeriod.update({
      where: { id: args.id },
      data: {
        name: data.name,
        startDate: parseDateOnlyUtc(data.startDate)!,
        endDate: parseDateOnlyUtc(data.endDate)!,
        trainingStartDate: data.trainingStartDate ? parseDateOnlyUtc(data.trainingStartDate) : null,
        sessions: { create: sessionsCreateData(data.sessions) },
      },
    });
  });

  await log({
    userId: ctx.userId,
    action: "SEASON_UPDATED",
    entity: "attendance_season",
    entityId: args.id,
    detail: `Periodo "${data.name}" actualizado vía MCP`,
  });

  return (await listAttendanceSeasonPeriods()).find((p) => p.id === args.id);
}

export async function deleteAttendanceSeason(ctx: McpAuthContext, args: { id: string; confirm: boolean }) {
  assertAdmin(ctx);
  if (args.confirm !== true) throw new Error("Debes enviar confirm=true para eliminar el periodo");
  const existing = await prisma.attendanceSeasonPeriod.findUnique({
    where: { id: args.id },
    select: { name: true },
  });
  if (!existing) throw new Error("Periodo no encontrado");

  await prisma.attendanceSeasonPeriod.delete({ where: { id: args.id } });
  await log({
    userId: ctx.userId,
    action: "SEASON_DELETED",
    entity: "attendance_season",
    entityId: args.id,
    detail: `Periodo "${existing.name}" eliminado vía MCP`,
  });
  return { ok: true, deleted: { id: args.id, name: existing.name } };
}
