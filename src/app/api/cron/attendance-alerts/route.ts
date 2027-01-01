import { NextRequest, NextResponse } from "next/server";
import { cronUnauthorized } from "@/lib/cronAuth";
import { checkMissingAttendance, limaDateOnly } from "@/lib/attendanceAlerts";

/**
 * Cron diario (08:30 hora de Lima): revisa el día anterior.
 * Protegido con CRON_SECRET (Vercel lo envía como Authorization: Bearer).
 * ?date=YYYY-MM-DD revisa otra fecha; ?dryRun=1 no envía nada.
 */
export async function GET(req: NextRequest) {
  const denied = cronUnauthorized(req);
  if (denied) return denied;

  const url = new URL(req.url);
  const date = url.searchParams.get("date") ?? limaDateOnly(-1);
  const dryRun = url.searchParams.get("dryRun") === "1";
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? url.origin;

  try {
    const result = await checkMissingAttendance(date, { send: !dryRun, appUrl });
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
}
