import "server-only";

import { prisma } from "@/lib/prisma";
import { sendMissingAttendanceEmail } from "@/lib/email";
import { getActiveAttendanceSeasonPeriod } from "@/lib/attendanceSeason";
import {
  effectiveTrainingStart,
  parseDateOnlyUtc,
} from "@/lib/attendanceSeasonShared";
import { isTemporaryClubEmail } from "@/lib/clubEmail";
import { limaDateOnly } from "@/lib/limaDate";

export { limaDateOnly };


function dateLabel(date: string): string {
  return new Intl.DateTimeFormat("es-PE", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(`${date}T00:00:00.000Z`));
}

/** Primer día (hora de Lima) en que se envían avisos reales: miércoles 6 de enero de 2027. */
export const ATTENDANCE_ALERT_START_DATE = "2027-01-06";

export function alertStartDate(): string {
  const custom = process.env.ATTENDANCE_ALERT_START_DATE?.trim();
  return custom && /^\d{4}-\d{2}-\d{2}$/.test(custom) ? custom : ATTENDANCE_ALERT_START_DATE;
}

export type AttendanceAlertResult = {
  date: string;
  status:
    | "ok" // hubo asistencia registrada
    | "no_training" // ese día no hay entrenamiento según la temporada
    | "already_sent"
    | "not_started" // todavía no llega la fecha de inicio de los avisos
    | "would_send" // simulación
    | "sent"
    | "email_not_configured"
    | "send_failed"
    | "no_recipients";
  recipients?: string[];
};

/** Administradores que reciben el aviso: Owner y Super Admin aprobados. */
export async function alertRecipients(): Promise<string[]> {
  const users = await prisma.user.findMany({
    where: { role: { in: ["OWNER", "SUPER_ADMIN"] }, accountStatus: "APPROVED" },
    select: { email: true },
  });
  return users.map((u) => u.email).filter((e): e is string => Boolean(e) && !isTemporaryClubEmail(e));
}

/**
 * Revisa un día: si la temporada indica entrenamiento y no hay ninguna asistencia
 * (piscina o pesas), avisa a los administradores. No avisa dos veces la misma fecha.
 */
export async function checkMissingAttendance(
  date: string,
  options: { send: boolean; appUrl: string }
): Promise<AttendanceAlertResult> {
  const day = parseDateOnlyUtc(date);
  if (!day) throw new Error("Fecha inválida (YYYY-MM-DD)");

  const period = await getActiveAttendanceSeasonPeriod(date);
  if (!period || period.sessions.length === 0 || date < effectiveTrainingStart(period)) {
    return { date, status: "no_training" };
  }

  const registered = await prisma.attendanceRecord.count({
    where: { session: { sessionDate: day } },
  });
  if (registered > 0) return { date, status: "ok" };

  if (await prisma.attendanceAlertLog.findUnique({ where: { date } })) {
    return { date, status: "already_sent" };
  }

  const recipients = await alertRecipients();
  if (recipients.length === 0) return { date, status: "no_recipients" };
  if (!options.send) return { date, status: "would_send", recipients };
  if (limaDateOnly() < alertStartDate()) return { date, status: "not_started", recipients };

  const result = await sendMissingAttendanceEmail(recipients, dateLabel(date), options.appUrl);
  if (!result.sent) {
    return {
      date,
      status: result.reason === "email_not_configured" ? "email_not_configured" : "send_failed",
      recipients,
    };
  }
  await prisma.attendanceAlertLog.create({ data: { date, recipients: recipients.length } });
  return { date, status: "sent", recipients };
}
