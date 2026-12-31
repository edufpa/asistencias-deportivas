import { NextRequest, NextResponse } from "next/server";
import { forbidden, getSessionRole } from "@/lib/auth-session";
import {
  ACCESS_RESOURCES,
  CONFIGURABLE_ROLES,
  resolveAccessLevel,
  defaultAccessLevel,
  type AccessLevel,
  type AccessResource,
} from "@/lib/accessLevels";
import {
  loadAccessOverrides,
  resetAccessChanges,
  saveAccessChanges,
  validateAccessChange,
  type AccessChange,
} from "@/lib/accessLevelsServer";
import type { AppRole } from "@/lib/permissions";

/** Solo el Owner define los niveles de acceso. */
async function requireOwner() {
  const ctx = await getSessionRole();
  if (!ctx) return { error: NextResponse.json({ error: "No autorizado" }, { status: 401 }) };
  if (ctx.role !== "OWNER") return { error: forbidden("Solo el Owner puede cambiar los niveles de acceso") };
  return { ctx };
}

export async function GET() {
  const { ctx, error } = await requireOwner();
  if (!ctx) return error;
  const overrides = await loadAccessOverrides();
  const matrix = CONFIGURABLE_ROLES.map((role) => ({
    role,
    levels: Object.fromEntries(
      ACCESS_RESOURCES.map((r) => [
        r.id,
        {
          level: resolveAccessLevel(role, r.id, overrides),
          default: defaultAccessLevel(role, r.id),
        },
      ])
    ) as Record<AccessResource, { level: AccessLevel; default: AccessLevel }>,
  }));
  return NextResponse.json({
    resources: ACCESS_RESOURCES.map((r) => ({ id: r.id, label: r.label })),
    matrix,
  });
}

export async function PUT(req: NextRequest) {
  const { ctx, error } = await requireOwner();
  if (!ctx) return error;
  const body = (await req.json().catch(() => ({}))) as {
    changes?: { role?: string; resource?: string; level?: string }[];
  };
  const changes = Array.isArray(body.changes) ? body.changes : [];
  if (changes.length === 0) return NextResponse.json({ error: "No hay cambios" }, { status: 400 });
  for (const c of changes) {
    const problem = validateAccessChange(String(c.role), String(c.resource), String(c.level));
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  }
  await saveAccessChanges(changes as AccessChange[], ctx.userId);
  return NextResponse.json({ ok: true, updated: changes.length });
}

export async function DELETE(req: NextRequest) {
  const { ctx, error } = await requireOwner();
  if (!ctx) return error;
  const role = new URL(req.url).searchParams.get("role") as AppRole | null;
  const count = await resetAccessChanges(role ?? undefined);
  return NextResponse.json({ ok: true, removed: count });
}
