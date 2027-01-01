import "server-only";

import { prisma } from "@/lib/prisma";
import { sendHtmlEmail } from "@/lib/email";
import { isTemporaryClubEmail } from "@/lib/clubEmail";
import { CATEGORY_LABELS, resolvePlayerCategory } from "@/lib/player";
import {
  addDays,
  buildMonthly,
  buildTestEvolution,
  type TestEvaluationRow,
  buildWeekly,
  mondayOf,
  monthBounds,
  previousMonth,
  withInferredAbsences,
  type SessionInfo,
  type SummaryRecord,
} from "@/lib/parentSummaryData";
import { renderMonthlyEmail, renderWeeklyEmail, type SummaryChild } from "@/lib/parentSummaryEmail";

export type SummaryKind = "weekly" | "monthly";

/** El envío real a padres solo corre con PARENT_SUMMARY_ENABLED=true; si no, solo cuenta. */
export function parentSummaryEnabled(): boolean {
  return process.env.PARENT_SUMMARY_ENABLED?.trim() === "true";
}

type PlayerInfo = {
  id: string;
  firstName: string;
  paternalLastName: string;
  birthDate: Date;
  isMaster: boolean;
};

function childOf(player: PlayerInfo, year: number): SummaryChild {
  const category = resolvePlayerCategory(player, year);
  return { name: `${player.firstName} ${player.paternalLastName}`.trim(), categoryLabel: CATEGORY_LABELS[category] };
}

function rangeFor(kind: SummaryKind, period: string) {
  if (kind === "weekly") {
    const monday = mondayOf(period);
    const monthStart = `${addDays(monday, 6).slice(0, 7)}-01`;
    const from = [addDays(monday, -7), monthStart].sort()[0];
    return { from, to: addDays(monday, 6) };
  }
  const prev = monthBounds(previousMonth(period));
  return { from: prev.from, to: monthBounds(period).to };
}

type PlayerForSummary = PlayerInfo & { gender: string };

/**
 * Asistencias del periodo por jugador. Si el jugador no tiene registro en una sesión de su
 * categoría (y en esa sesión sí se registró a otros del mismo género), cuenta como falta:
 * quien no asistió ni figura registrado también recibe el resumen.
 */
async function loadRecords(players: PlayerForSummary[], from: string, to: string, year: number) {
  const range = { gte: new Date(`${from}T00:00:00.000Z`), lte: new Date(`${to}T00:00:00.000Z`) };
  const playerIds = players.map((p) => p.id);
  const categories = Array.from(new Set(players.map((p) => resolvePlayerCategory(p, year))));

  const [rows, sessions] = await Promise.all([
    prisma.attendanceRecord.findMany({
      where: { playerId: { in: playerIds }, session: { sessionDate: range } },
      select: { playerId: true, status: true, session: { select: { sessionDate: true, sessionType: true } } },
    }),
    prisma.attendanceSession.findMany({
      where: { sessionDate: range, category: { in: categories } },
      select: {
        sessionDate: true,
        sessionType: true,
        category: true,
        records: { select: { player: { select: { gender: true } } } },
      },
    }),
  ]);

  const actual = new Map<string, SummaryRecord[]>();
  for (const r of rows) {
    const list = actual.get(r.playerId) ?? [];
    list.push({
      date: r.session.sessionDate.toISOString().slice(0, 10),
      type: r.session.sessionType as SummaryRecord["type"],
      attended: r.status === "ATTENDED",
    });
    actual.set(r.playerId, list);
  }
  const sessionInfo: SessionInfo[] = sessions.map((x) => ({
    date: x.sessionDate.toISOString().slice(0, 10),
    type: x.sessionType as SummaryRecord["type"],
    category: x.category,
    genders: Array.from(new Set(x.records.map((r) => r.player.gender))),
  }));

  const byPlayer = new Map<string, SummaryRecord[]>();
  for (const player of players) {
    byPlayer.set(
      player.id,
      withInferredAbsences(actual.get(player.id) ?? [], { category: resolvePlayerCategory(player, year), gender: player.gender }, sessionInfo)
    );
  }
  return byPlayer;
}

/** Mediciones de tests hasta el fin del mes (para ver la evolución). */
async function loadTestEvaluations(playerIds: string[], month: string) {
  const { to } = monthBounds(month);
  const rows = await prisma.testEvaluation.findMany({
    where: { playerId: { in: playerIds }, evalDate: { lte: new Date(`${to}T00:00:00.000Z`) } },
    select: {
      playerId: true,
      value: true,
      evalDate: true,
      test: { select: { id: true, name: true, unit: true, higherIsBetter: true } },
    },
  });
  const byPlayer = new Map<string, TestEvaluationRow[]>();
  for (const r of rows) {
    const list = byPlayer.get(r.playerId) ?? [];
    list.push({
      testId: r.test.id,
      testName: r.test.name,
      unit: r.test.unit,
      higherIsBetter: r.test.higherIsBetter,
      date: r.evalDate.toISOString().slice(0, 10),
      value: r.value,
    });
    byPlayer.set(r.playerId, list);
  }
  return byPlayer;
}

function render(kind: SummaryKind, period: string, parentName: string, child: SummaryChild, records: SummaryRecord[], appUrl: string, tests: TestEvaluationRow[] = []) {
  if (kind === "weekly") {
    const data = buildWeekly(records, period);
    return { empty: data.total === 0, ...renderWeeklyEmail({ parentName, child, data, appUrl }) };
  }
  const data = buildMonthly(records, period);
  const evolution = buildTestEvolution(tests, period);
  // El resumen mensual sale si hubo asistencia o si se midió algún test en el mes.
  return { empty: data.total === 0 && evolution.length === 0, ...renderMonthlyEmail({ parentName, child, data, tests: evolution, appUrl }) };
}

export type SummaryRunResult = {
  kind: SummaryKind;
  period: string;
  enabled: boolean;
  parents: number;
  withData: number;
  alreadySent: number;
  sent: number;
  failed: number;
  mode: "send" | "count_only";
};

/**
 * Resumen a los usuarios con correo real vinculados a jugadores.
 * weekly: `period` = cualquier fecha de la semana (el cron pasa el domingo).
 * monthly: `period` = mes a resumir (YYYY-MM).
 */
export async function runParentSummary(
  kind: SummaryKind,
  period: string,
  options: { send: boolean; appUrl: string }
): Promise<SummaryRunResult> {
  const enabled = parentSummaryEnabled();
  const mode = options.send && enabled ? "send" : "count_only";
  const periodKey = kind === "weekly" ? mondayOf(period) : period;

  const users = await prisma.user.findMany({
    where: { role: "PARENT", accountStatus: "APPROVED", linkedPlayers: { some: {} } },
    select: {
      id: true, name: true, email: true,
      linkedPlayers: { select: { player: { select: { id: true, firstName: true, paternalLastName: true, birthDate: true, isMaster: true, gender: true, playerStatus: true } } } },
    },
  });
  const parents = users.filter((u) => u.email && !isTemporaryClubEmail(u.email));

  const activePlayers = new Map<string, PlayerForSummary>();
  for (const u of parents) {
    for (const l of u.linkedPlayers) {
      if (l.player.playerStatus === "ACTIVE") activePlayers.set(l.player.id, l.player);
    }
  }
  const { from, to } = rangeFor(kind, period);
  const records = activePlayers.size
    ? await loadRecords(Array.from(activePlayers.values()), from, to, Number(period.slice(0, 4)))
    : new Map<string, SummaryRecord[]>();
  const testsByPlayer =
    kind === "monthly" && activePlayers.size
      ? await loadTestEvaluations(Array.from(activePlayers.keys()), period)
      : new Map<string, TestEvaluationRow[]>();
  const logged = await prisma.summaryEmailLog.findMany({ where: { kind, period: periodKey } });
  const done = new Set(logged.map((l) => `${l.userId}:${l.playerId}`));

  const result: SummaryRunResult = { kind, period: periodKey, enabled, parents: parents.length, withData: 0, alreadySent: 0, sent: 0, failed: 0, mode };
  const year = Number(periodKey.slice(0, 4));

  for (const user of parents) {
    for (const link of user.linkedPlayers) {
      const player = link.player;
      if (player.playerStatus !== "ACTIVE") continue;
      const recs = records.get(player.id) ?? [];
      const parentName = (user.name ?? "").trim().split(/\s+/)[0] || "familia";
      const mail = render(kind, period, parentName, childOf(player, year), recs, options.appUrl, testsByPlayer.get(player.id));
      if (mail.empty) continue;
      result.withData++;
      if (done.has(`${user.id}:${player.id}`)) { result.alreadySent++; continue; }
      if (mode !== "send") continue;
      const sent = await sendHtmlEmail(user.email as string, mail.subject, mail.html);
      if (sent.sent) {
        result.sent++;
        await prisma.summaryEmailLog.create({ data: { kind, period: periodKey, userId: user.id, playerId: player.id } });
      } else result.failed++;
    }
  }
  return result;
}

/** Envía un ejemplo con datos reales de un jugador a una sola dirección (prueba). */
export async function sendSummaryTest(
  kind: SummaryKind,
  period: string,
  to: string,
  appUrl: string,
  playerId?: string
): Promise<{ ok: boolean; reason?: string; player?: string }> {
  const { from, to: end } = rangeFor(kind, period);
  let id = playerId;
  if (!id) {
    const found = await prisma.attendanceRecord.findFirst({
      where: { session: { sessionDate: { gte: new Date(`${kind === "weekly" ? mondayOf(period) : monthBounds(period).from}T00:00:00.000Z`), lte: new Date(`${end}T00:00:00.000Z`) } } },
      select: { playerId: true },
    });
    id = found?.playerId;
  }
  if (!id) return { ok: false, reason: "No hay asistencias registradas en ese periodo" };
  const player = await prisma.player.findUnique({
    where: { id },
    select: { id: true, firstName: true, paternalLastName: true, birthDate: true, isMaster: true },
  });
  if (!player) return { ok: false, reason: "Jugador no encontrado" };
  const full = await prisma.player.findUnique({ where: { id }, select: { gender: true } });
  const recs =
    (await loadRecords([{ ...player, gender: full?.gender ?? "MALE" }], from, end, Number(period.slice(0, 4)))).get(id) ?? [];
  const tests = kind === "monthly" ? ((await loadTestEvaluations([id], period)).get(id) ?? []) : [];
  const mail = render(kind, period, "familia", childOf(player, Number(period.slice(0, 4))), recs, appUrl, tests);
  if (mail.empty) return { ok: false, reason: "Ese jugador no tiene asistencias en el periodo" };
  const res = await sendHtmlEmail(to, `[PRUEBA] ${mail.subject}`, mail.html);
  return res.sent ? { ok: true, player: `${player.firstName} ${player.paternalLastName}` } : { ok: false, reason: res.reason };
}
