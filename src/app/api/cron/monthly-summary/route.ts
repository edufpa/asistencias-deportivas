import { NextRequest, NextResponse } from "next/server";
import { cronUnauthorized } from "@/lib/cronAuth";
import { limaDateOnly } from "@/lib/limaDate";
import { monthToSummarize } from "@/lib/parentSummaryData";
import { runParentSummary } from "@/lib/parentSummary";

/**
 * Día 1 de cada mes, 18:00 (Lima): resumen del mes anterior.
 * ?month=YYYY-MM resume otro mes; ?dryRun=1 solo cuenta.
 */
export async function GET(req: NextRequest) {
  const denied = cronUnauthorized(req);
  if (denied) return denied;
  const url = new URL(req.url);
  const month = url.searchParams.get("month") ?? monthToSummarize(limaDateOnly());
  if (!/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ error: "Mes inválido (YYYY-MM)" }, { status: 400 });
  const result = await runParentSummary("monthly", month, {
    send: url.searchParams.get("dryRun") !== "1",
    appUrl: process.env.NEXT_PUBLIC_APP_URL ?? url.origin,
  });
  return NextResponse.json(result);
}
