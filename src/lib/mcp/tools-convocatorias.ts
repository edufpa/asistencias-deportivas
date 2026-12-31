import { prisma } from "@/lib/prisma";
import { log } from "@/lib/logger";
import { formatPlayerName, type Category } from "@/lib/player";
import { resolveStaffUserId, parseCapNumber } from "@/lib/convocatoriaStaff";
import { saveMatchPlayerStats, type StatSaveRow } from "@/lib/matchStatsSave";
import type { McpAuthContext } from "@/lib/mcp/oauth";
import { mcpForbidden, assertCanEditAttendance } from "@/lib/mcp/authz";
import { canAccessTorneos } from "@/lib/permissions";

function assertCanManageTorneos(ctx: McpAuthContext): void {
  if (!canAccessTorneos(ctx.role)) {
    mcpForbidden("No tenés permiso para gestionar convocatorias y partidos");
  }
}

function parseDate(value: string, label = "fecha"): Date {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new Error(`La ${label} no es válida (usa YYYY-MM-DD)`);
  return d;
}

function dateOnly(d: Date | null | undefined): string | null {
  return d ? d.toISOString().split("T")[0] : null;
}

type StaffArgs = {
  coachUserId?: string | null;
  assistant1UserId?: string | null;
  assistant2UserId?: string | null;
  delegateUserId?: string | null;
};

async function resolveStaff(args: StaffArgs) {
  const out: Record<string, string | null> = {};
  for (const key of ["coachUserId", "assistant1UserId", "assistant2UserId", "delegateUserId"] as const) {
    if (args[key] !== undefined) {
      const r = await resolveStaffUserId(args[key]);
      if ("error" in r) throw new Error(r.error);
      out[key] = r.id;
    }
  }
  return out;
}

// ─── Convocatorias ────────────────────────────────────────────────────────────

export async function createConvocatoria(
  ctx: McpAuthContext,
  args: {
    name: string;
    category: Category;
    gender?: "MALE" | "FEMALE" | "MIXED";
    description?: string;
    startDate?: string;
  } & StaffArgs
) {
  assertCanManageTorneos(ctx);
  const name = args.name.trim();
  if (!name) throw new Error("El nombre es requerido");
  const staff = await resolveStaff(args);

  const conv = await prisma.convocatoria.create({
    data: {
      name,
      description: args.description ?? null,
      gender: args.gender ?? "MIXED",
      category: args.category,
      ...(args.startDate ? { startDate: parseDate(args.startDate, "fecha de inicio") } : {}),
      createdBy: ctx.userId,
      ...staff,
    },
  });
  await log({
    userId: ctx.userId,
    action: "CONV_CREATED",
    entity: "convocatoria",
    entityId: conv.id,
    detail: `Convocatoria "${name}" creada vía MCP`,
  });
  return { id: conv.id, name: conv.name, category: conv.category, gender: conv.gender, status: conv.status };
}

export async function updateConvocatoria(
  ctx: McpAuthContext,
  args: {
    convocatoriaId: string;
    name?: string;
    description?: string | null;
    category?: Category;
    gender?: "MALE" | "FEMALE" | "MIXED";
    status?: "ACTIVE" | "CLOSED";
    startDate?: string;
  } & StaffArgs
) {
  assertCanManageTorneos(ctx);
  const staff = await resolveStaff(args);
  const conv = await prisma.convocatoria.update({
    where: { id: args.convocatoriaId },
    data: {
      ...(args.name?.trim() && { name: args.name.trim() }),
      ...(args.description !== undefined && { description: args.description }),
      ...(args.category && { category: args.category }),
      ...(args.gender && { gender: args.gender }),
      ...(args.status && { status: args.status }),
      ...(args.startDate && { startDate: parseDate(args.startDate, "fecha de inicio") }),
      ...staff,
    },
    include: {
      coachUser: { select: { name: true } },
      assistant1User: { select: { name: true } },
      assistant2User: { select: { name: true } },
      delegateUser: { select: { name: true } },
    },
  });
  await log({
    userId: ctx.userId,
    action: "CONV_UPDATED",
    entity: "convocatoria",
    entityId: conv.id,
    detail: `Convocatoria "${conv.name}" actualizada vía MCP`,
  });
  return {
    id: conv.id,
    name: conv.name,
    category: conv.category,
    gender: conv.gender,
    status: conv.status,
    startDate: dateOnly(conv.startDate),
    coach: conv.coachUser?.name ?? null,
    assistant1: conv.assistant1User?.name ?? null,
    assistant2: conv.assistant2User?.name ?? null,
    delegate: conv.delegateUser?.name ?? null,
  };
}

export async function deleteConvocatoria(
  ctx: McpAuthContext,
  args: { convocatoriaId: string; confirm: boolean }
) {
  assertCanManageTorneos(ctx);
  if (args.confirm !== true) {
    throw new Error("Debes enviar confirm=true: se borran también sus sesiones, asistencias y partidos");
  }
  const conv = await prisma.convocatoria.findUnique({
    where: { id: args.convocatoriaId },
    select: { name: true, _count: { select: { players: true, sessions: true, matches: true } } },
  });
  if (!conv) throw new Error("Convocatoria no encontrada");
  await prisma.convocatoria.delete({ where: { id: args.convocatoriaId } });
  await log({
    userId: ctx.userId,
    action: "CONV_DELETED",
    entity: "convocatoria",
    entityId: args.convocatoriaId,
    detail: `Convocatoria "${conv.name}" eliminada vía MCP`,
  });
  return { ok: true, deleted: conv.name, removed: conv._count };
}

// ─── Jugadores en la convocatoria ─────────────────────────────────────────────

export async function addPlayersToConvocatoria(
  ctx: McpAuthContext,
  args: { convocatoriaId: string; playerIds: string[] }
) {
  assertCanManageTorneos(ctx);
  if (args.playerIds.length === 0) throw new Error("Se deben indicar jugadores");
  const conv = await prisma.convocatoria.findUnique({
    where: { id: args.convocatoriaId },
    select: { name: true },
  });
  if (!conv) throw new Error("Convocatoria no encontrada");

  const valid = await prisma.player.findMany({
    where: { id: { in: args.playerIds } },
    select: { id: true },
  });
  const validIds = new Set(valid.map((p) => p.id));
  const unknown = args.playerIds.filter((id) => !validIds.has(id));

  const existing = await prisma.convocatoriaPlayer.findMany({
    where: { convocatoriaId: args.convocatoriaId, playerId: { in: [...validIds] } },
    select: { playerId: true },
  });
  const existingIds = new Set(existing.map((e) => e.playerId));
  const newIds = [...validIds].filter((id) => !existingIds.has(id));

  if (newIds.length > 0) {
    await prisma.convocatoriaPlayer.createMany({
      data: newIds.map((playerId) => ({ convocatoriaId: args.convocatoriaId, playerId })),
    });
    await log({
      userId: ctx.userId,
      action: "CONV_PLAYERS_ADDED",
      entity: "convocatoria",
      entityId: args.convocatoriaId,
      detail: `${newIds.length} jugador(es) agregados a "${conv.name}" vía MCP`,
    });
  }
  return { added: newIds.length, alreadyInConvocatoria: existingIds.size, unknownPlayerIds: unknown };
}

export async function removePlayerFromConvocatoria(
  ctx: McpAuthContext,
  args: { convocatoriaId: string; playerId: string }
) {
  assertCanManageTorneos(ctx);
  const entry = await prisma.convocatoriaPlayer.findUnique({
    where: {
      convocatoriaId_playerId: { convocatoriaId: args.convocatoriaId, playerId: args.playerId },
    },
    include: { player: true },
  });
  if (!entry) throw new Error("El jugador no está en esta convocatoria");
  await prisma.convocatoriaPlayer.delete({
    where: {
      convocatoriaId_playerId: { convocatoriaId: args.convocatoriaId, playerId: args.playerId },
    },
  });
  await log({
    userId: ctx.userId,
    action: "CONV_PLAYER_REMOVED",
    entity: "convocatoria",
    entityId: args.convocatoriaId,
    detail: `Jugador "${formatPlayerName(entry.player)}" quitado de la convocatoria vía MCP`,
  });
  return { ok: true, removed: formatPlayerName(entry.player) };
}

export async function setPlayerCapNumber(
  ctx: McpAuthContext,
  args: { convocatoriaId: string; playerId: string; capNumber: number | null }
) {
  assertCanManageTorneos(ctx);
  const capNumber = parseCapNumber(args.capNumber);
  if (capNumber === "invalid") throw new Error("El gorro debe ser un número del 1 al 15");

  const entry = await prisma.convocatoriaPlayer.findUnique({
    where: {
      convocatoriaId_playerId: { convocatoriaId: args.convocatoriaId, playerId: args.playerId },
    },
  });
  if (!entry) throw new Error("Jugador no encontrado en la convocatoria");

  if (capNumber !== null) {
    const conflict = await prisma.convocatoriaPlayer.findFirst({
      where: {
        convocatoriaId: args.convocatoriaId,
        capNumber,
        status: "ACTIVE",
        NOT: { playerId: args.playerId },
      },
    });
    if (conflict) throw new Error(`El gorro ${capNumber} ya está asignado a otro jugador`);
  }

  const updated = await prisma.convocatoriaPlayer.update({
    where: {
      convocatoriaId_playerId: { convocatoriaId: args.convocatoriaId, playerId: args.playerId },
    },
    data: { capNumber },
    include: { player: true },
  });
  return { player: formatPlayerName(updated.player), capNumber: updated.capNumber };
}

export async function cutPlayer(
  ctx: McpAuthContext,
  args: { convocatoriaId: string; playerId: string; cutReason: string }
) {
  assertCanManageTorneos(ctx);
  if (!args.cutReason.trim()) throw new Error("Se requiere el motivo del corte");

  const record = await prisma.convocatoriaPlayer.findUnique({
    where: {
      convocatoriaId_playerId: { convocatoriaId: args.convocatoriaId, playerId: args.playerId },
    },
  });
  if (!record) throw new Error("El jugador no está en esta convocatoria");
  if (record.status === "CUT") throw new Error("El jugador ya fue cortado");

  const updated = await prisma.convocatoriaPlayer.update({
    where: {
      convocatoriaId_playerId: { convocatoriaId: args.convocatoriaId, playerId: args.playerId },
    },
    data: {
      status: "CUT",
      cutDate: new Date(),
      cutReason: args.cutReason.trim(),
      cutById: ctx.userId,
    },
    include: { player: true },
  });
  await log({
    userId: ctx.userId,
    action: "PLAYER_CUT",
    entity: "convocatoria",
    entityId: args.convocatoriaId,
    detail: `Jugador "${formatPlayerName(updated.player)}" cortado vía MCP. Motivo: ${args.cutReason}`,
  });
  return {
    player: formatPlayerName(updated.player),
    status: updated.status,
    cutDate: dateOnly(updated.cutDate),
    cutReason: updated.cutReason,
  };
}

// ─── Sesiones de asistencia ───────────────────────────────────────────────────

export async function createAttendanceSession(
  ctx: McpAuthContext,
  args: {
    convocatoriaId: string;
    sessionDate: string;
    sessionType: "TURNO_MANANA" | "TURNO_TARDE" | "PESAS";
  }
) {
  assertCanEditAttendance(ctx);
  const sessionDate = parseDate(args.sessionDate, "fecha de la sesión");
  const conv = await prisma.convocatoria.findUnique({
    where: { id: args.convocatoriaId },
    select: { id: true },
  });
  if (!conv) throw new Error("Convocatoria no encontrada");

  const existing = await prisma.attendanceSession.findUnique({
    where: {
      convocatoriaId_sessionDate_sessionType: {
        convocatoriaId: args.convocatoriaId,
        sessionDate,
        sessionType: args.sessionType,
      },
    },
  });
  if (existing) {
    return { id: existing.id, sessionDate: dateOnly(existing.sessionDate), sessionType: existing.sessionType, created: false };
  }
  const created = await prisma.attendanceSession.create({
    data: {
      convocatoriaId: args.convocatoriaId,
      sessionDate,
      sessionType: args.sessionType,
      createdById: ctx.userId,
    },
  });
  return { id: created.id, sessionDate: dateOnly(created.sessionDate), sessionType: created.sessionType, created: true };
}

export async function deleteAttendanceSession(
  ctx: McpAuthContext,
  args: { sessionId: string; confirm: boolean }
) {
  assertCanEditAttendance(ctx);
  if (args.confirm !== true) throw new Error("Debes enviar confirm=true: se borran sus registros de asistencia");
  const s = await prisma.attendanceSession.findUnique({
    where: { id: args.sessionId },
    select: { sessionDate: true, sessionType: true, _count: { select: { records: true } } },
  });
  if (!s) throw new Error("Sesión no encontrada");
  await prisma.attendanceSession.delete({ where: { id: args.sessionId } });
  await log({
    userId: ctx.userId,
    action: "ATTENDANCE_SESSION_DELETED",
    entity: "attendance",
    entityId: args.sessionId,
    detail: `Sesión ${s.sessionType} del ${dateOnly(s.sessionDate)} eliminada vía MCP`,
  });
  return { ok: true, removedRecords: s._count.records };
}

// ─── Partidos ─────────────────────────────────────────────────────────────────

type MatchFields = {
  matchDate?: string;
  matchType?: "OFFICIAL" | "PRACTICE";
  opponent?: string | null;
  location?: string | null;
  homeScore?: number | null;
  awayScore?: number | null;
  quarterDuration?: number | null;
  notes?: string | null;
  evalOverall?: number | null;
  evalAttack?: number | null;
  evalDefense?: number | null;
  evalFinishing?: number | null;
};

const MATCH_PASSTHROUGH = [
  "matchType",
  "opponent",
  "location",
  "homeScore",
  "awayScore",
  "quarterDuration",
  "notes",
  "evalOverall",
  "evalAttack",
  "evalDefense",
  "evalFinishing",
] as const;

function matchData(args: MatchFields): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  if (args.matchDate !== undefined) data.matchDate = parseDate(args.matchDate, "fecha del partido");
  for (const k of MATCH_PASSTHROUGH) if (args[k] !== undefined) data[k] = args[k];
  return data;
}

function summarizeMatch(m: {
  id: string;
  matchDate: Date;
  matchType: string;
  opponent: string | null;
  location: string | null;
  homeScore: number | null;
  awayScore: number | null;
  convocatoriaId: string | null;
}) {
  return {
    id: m.id,
    convocatoriaId: m.convocatoriaId,
    date: dateOnly(m.matchDate),
    type: m.matchType,
    opponent: m.opponent,
    location: m.location,
    score: m.homeScore !== null || m.awayScore !== null ? `${m.homeScore ?? "-"} - ${m.awayScore ?? "-"}` : null,
  };
}

export async function createMatch(
  ctx: McpAuthContext,
  args: { convocatoriaId: string; matchDate: string; matchType: "OFFICIAL" | "PRACTICE" } & MatchFields
) {
  assertCanManageTorneos(ctx);
  const conv = await prisma.convocatoria.findUnique({
    where: { id: args.convocatoriaId },
    select: { id: true },
  });
  if (!conv) throw new Error("Convocatoria no encontrada");

  const match = await prisma.match.create({
    data: {
      convocatoriaId: args.convocatoriaId,
      matchDate: parseDate(args.matchDate, "fecha del partido"),
      matchType: args.matchType,
      createdById: ctx.userId,
      ...matchData({ ...args, matchDate: undefined, matchType: undefined }),
    },
  });
  await log({
    userId: ctx.userId,
    action: "MATCH_CREATED",
    entity: "match",
    entityId: match.id,
    detail: `Partido vs "${args.opponent ?? "Sin rival"}" creado vía MCP`,
  });
  return summarizeMatch(match);
}

export async function updateMatch(ctx: McpAuthContext, args: { matchId: string } & MatchFields) {
  assertCanManageTorneos(ctx);
  const { matchId, ...fields } = args;
  const match = await prisma.match.update({ where: { id: matchId }, data: matchData(fields) });
  await log({
    userId: ctx.userId,
    action: "MATCH_UPDATED",
    entity: "match",
    entityId: matchId,
    detail: "Partido actualizado vía MCP",
  });
  return summarizeMatch(match);
}

export async function deleteMatch(ctx: McpAuthContext, args: { matchId: string; confirm: boolean }) {
  assertCanManageTorneos(ctx);
  if (args.confirm !== true) throw new Error("Debes enviar confirm=true: se borran también sus estadísticas");
  const match = await prisma.match.findUnique({
    where: { id: args.matchId },
    select: { opponent: true },
  });
  if (!match) throw new Error("Partido no encontrado");
  await prisma.match.delete({ where: { id: args.matchId } });
  await log({
    userId: ctx.userId,
    action: "MATCH_DELETED",
    entity: "match",
    entityId: args.matchId,
    detail: `Partido vs "${match.opponent ?? "Sin rival"}" eliminado vía MCP`,
  });
  return { ok: true };
}

/** Guarda/actualiza estadísticas por jugador y cuarto (upsert; ignora filas en cero). */
export async function saveMatchStats(
  ctx: McpAuthContext,
  args: { matchId: string; stats: StatSaveRow[] }
) {
  assertCanManageTorneos(ctx);
  const result = await saveMatchPlayerStats(args.matchId, args.stats);
  if (!result.ok) throw new Error(result.error);
  await log({
    userId: ctx.userId,
    action: "MATCH_STATS_SAVED",
    entity: "match",
    entityId: args.matchId,
    detail: `Estadísticas guardadas vía MCP (${args.stats.length} filas)`,
  });
  return { ok: true, rows: args.stats.length };
}
