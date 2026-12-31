import "server-only";

import type { SessionType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { sendHtmlEmail } from "@/lib/email";
import { isTemporaryClubEmail } from "@/lib/clubEmail";
import { CATEGORY_LABELS, resolvePlayerCategory } from "@/lib/player";
import {
  addDays,
  buildMonthly,
  buildWeekly,
  mondayOf,
  monthBounds,
  previousMonth,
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

async function loadRecords(playerIds: string[], from: string, to: string) {
  const rows = await prisma.attendanceRecord.findMany({
    where: {
      playerId: { in: playerIds },
      session: { sessionDate: { gte: new Date(`${from}T00:00:00.000Z`), lte: new Date(`${to}T00:00:00.000Z`) } },
    },
    select: { playerId: true, status: true, session: { select: { sessionDate: true, sessionType: true } } },
  });
  const byPlayer = new Map<string, SummaryRecord[]>();
  for (const r of rows) {
    const list = byPlayer.get(r.playerId) ?? [];
    list.push({
      date: r.session.sessionDate.toISOString().slice(0, 10),
      type: r.session.sessionType as SessionType as SummaryRecord["type"],
      attended: r.status === "ATTENDED",
    });
    byPlayer.set(r.playerId, list);
  }
  return byPlayer;
}

function render(kind: SummaryKind, period: string, parentName: string, child: SummaryChild, records: SummaryRecord[], appUrl: string) {
  if (kind === "weekly") {
    const data = buildWeekly(records, period);
    return { empty: data.total === 0, ...renderWeeklyEmail({ parentName, child, data, appUrl }) };
  }
  const data = buildMonthly(records, period);
  return { empty: data.total === 0, ...renderMonthlyEmail({ parentName, child, data, appUrl }) };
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
      linkedPlayers: { select: { player: { select: { id: true, firstName: true, paternalLastName: true, birthDate: true, isMaster: true } } } },
    },
  });
  const parents = users.filter((u) => u.email && !isTemporaryClubEmail(u.email));

  const playerIds = Array.from(new Set(parents.flatMap((u) => u.linkedPlayers.map((p) => p.player.id))));
  const { from, to } = rangeFor(kind, period);
  const records = playerIds.length ? await loadRecords(playerIds, from, to) : new Map<string, SummaryRecord[]>();
  const logged = await prisma.summaryEmailLog.findMany({ where: { kind, period: periodKey } });
  const done = new Set(logged.map((l) => `${l.userId}:${l.playerId}`));

  const result: SummaryRunResult = { kind, period: periodKey, enabled, parents: parents.length, withData: 0, alreadySent: 0, sent: 0, failed: 0, mode };
  const year = Number(periodKey.slice(0, 4));

  for (const user of parents) {
    for (const link of user.linkedPlayers) {
      const player = link.player;
      const recs = records.get(player.id) ?? [];
      const parentName = (user.name ?? "").trim().split(/\s+/)[0] || "familia";
      const mail = render(kind, period, parentName, childOf(player, year), recs, options.appUrl);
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
  const recs = (await loadRecords([id], from, end)).get(id) ?? [];
  const mail = render(kind, period, "familia", childOf(player, Number(period.slice(0, 4))), recs, appUrl);
  if (mail.empty) return { ok: false, reason: "Ese jugador no tiene asistencias en el periodo" };
  const res = await sendHtmlEmail(to, `[PRUEBA] ${mail.subject}`, mail.html);
  return res.sent ? { ok: true, player: `${player.firstName} ${player.paternalLastName}` } : { ok: false, reason: res.reason };
}
