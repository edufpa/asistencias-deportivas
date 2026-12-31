import { NextResponse } from "next/server";
import { getSessionRole } from "@/lib/auth-session";
import { resolveAccessMap } from "@/lib/accessLevels";
import { loadAccessOverrides } from "@/lib/accessLevelsServer";

/** Niveles de acceso efectivos del usuario actual (para el menú). */
export async function GET() {
  const ctx = await getSessionRole();
  if (!ctx) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const overrides = await loadAccessOverrides();
  return NextResponse.json({ access: resolveAccessMap(ctx.role, overrides, ctx.email) });
}
