import type { McpAuthContext } from "@/lib/mcp/oauth";
import { mcpForbidden } from "@/lib/mcp/authz";
import {
  ACCESS_RESOURCES,
  CONFIGURABLE_ROLES,
  defaultAccessLevel,
  resolveAccessLevel,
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

function assertOwner(ctx: McpAuthContext): void {
  if (ctx.role !== "OWNER") mcpForbidden("Solo el Owner puede gestionar los niveles de acceso");
}

/** Matriz de niveles de acceso por perfil y sección (NONE = sin acceso, VIEW = solo ver, EDIT = ver y editar). */
export async function listAccessLevels(ctx: McpAuthContext) {
  assertOwner(ctx);
  const overrides = await loadAccessOverrides();
  return {
    levels: ["NONE", "VIEW", "EDIT"],
    resources: ACCESS_RESOURCES.map((r) => ({ id: r.id, label: r.label })),
    roles: CONFIGURABLE_ROLES.map((role) => ({
      role,
      access: Object.fromEntries(
        ACCESS_RESOURCES.map((r) => {
          const level = resolveAccessLevel(role, r.id, overrides);
          const def = defaultAccessLevel(role, r.id);
          return [r.id, { level, default: def, changed: level !== def }];
        })
      ),
    })),
    fixed: "OWNER tiene todo; PARENT (Jugador) y PREPARADOR_FISICO tienen acceso fijo.",
  };
}

export async function setAccessLevels(
  ctx: McpAuthContext,
  args: { changes: { role: string; resource: string; level: string }[] }
) {
  assertOwner(ctx);
  for (const c of args.changes) {
    const problem = validateAccessChange(c.role, c.resource, c.level);
    if (problem) throw new Error(`${c.role}/${c.resource}: ${problem}`);
  }
  await saveAccessChanges(
    args.changes.map((c) => ({
      role: c.role as AppRole,
      resource: c.resource as AccessResource,
      level: c.level as AccessLevel,
    })) satisfies AccessChange[],
    ctx.userId
  );
  return { ok: true, updated: args.changes.length };
}

export async function resetAccessLevels(
  ctx: McpAuthContext,
  args: { role?: string; confirm: boolean }
) {
  assertOwner(ctx);
  if (args.confirm !== true) throw new Error("Requiere confirm=true");
  if (args.role && !CONFIGURABLE_ROLES.includes(args.role as AppRole)) {
    throw new Error("Perfil no configurable");
  }
  const removed = await resetAccessChanges(args.role as AppRole | undefined);
  return { ok: true, removed };
}

/** Revisa una fecha y, si send=true, envía el aviso de "sin asistencia registrada". Solo administración. */
export async function runAttendanceAlertCheck(
  ctx: McpAuthContext,
  args: { date?: string; send?: boolean }
) {
  if (ctx.role !== "OWNER" && ctx.role !== "SUPER_ADMIN") {
    mcpForbidden("Solo Owner o Super Admin pueden revisar los avisos de asistencia");
  }
  const { checkMissingAttendance, limaDateOnly } = await import("@/lib/attendanceAlerts");
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://regatas.tecvi.ai";
  return checkMissingAttendance(args.date ?? limaDateOnly(-1), {
    send: args.send === true,
    appUrl,
  });
}

/**
 * Resumen semanal/mensual a padres. `test` envía un ejemplo con datos reales de un jugador
 * solo al correo de quien lo pide. Sin test, simula (cuenta destinatarios); el envío real a
 * padres exige PARENT_SUMMARY_ENABLED=true y send=true. Solo Owner/Super Admin.
 */
export async function runParentSummaryTool(
  ctx: McpAuthContext,
  args: { kind: "weekly" | "monthly"; period?: string; test?: boolean; send?: boolean; playerId?: string }
) {
  if (ctx.role !== "OWNER" && ctx.role !== "SUPER_ADMIN") {
    mcpForbidden("Solo Owner o Super Admin pueden gestionar los resúmenes a padres");
  }
  const { limaDateOnly } = await import("@/lib/limaDate");
  const { monthToSummarize } = await import("@/lib/parentSummaryData");
  const { runParentSummary, sendSummaryTest } = await import("@/lib/parentSummary");
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://regatas.tecvi.ai";
  const today = limaDateOnly();
  const period = args.period ?? (args.kind === "weekly" ? limaDateOnly(-1) : monthToSummarize(today));
  if (args.test) {
    if (!ctx.email) throw new Error("Tu usuario no tiene correo para recibir la prueba");
    return sendSummaryTest(args.kind, period, ctx.email, appUrl, args.playerId);
  }
  return runParentSummary(args.kind, period, { send: args.send === true, appUrl });
}
