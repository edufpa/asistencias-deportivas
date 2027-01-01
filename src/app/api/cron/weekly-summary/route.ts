import { NextRequest, NextResponse } from "next/server";
import { cronUnauthorized } from "@/lib/cronAuth";
import { limaDateOnly } from "@/lib/limaDate";
import { runParentSummary } from "@/lib/parentSummary";

/**
 * Domingos 12:00 (Lima): resumen semanal (lunes–domingo) a padres/jugadores con correo.
 * ?date=YYYY-MM-DD resume otra semana; ?dryRun=1 solo cuenta.
 */
export async function GET(req: NextRequest) {
  const denied = cronUnauthorized(req);
  if (denied) return denied;
  const url = new URL(req.url);
  const date = url.searchParams.get("date") ?? limaDateOnly();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: "Fecha inválida" }, { status: 400 });
  const result = await runParentSummary("weekly", date, {
    send: url.searchParams.get("dryRun") !== "1",
    appUrl: process.env.NEXT_PUBLIC_APP_URL ?? url.origin,
  });
  return NextResponse.json(result);
}
