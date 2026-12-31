import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { log } from "@/lib/logger";
import { MIN_PASSWORD_LENGTH, normalizeEmail, validateEmail } from "@/lib/password";
import { formatPlayerName } from "@/lib/player";
import type { McpAuthContext } from "@/lib/mcp/oauth";
import { mcpForbidden } from "@/lib/mcp/authz";
import {
  ASSIGNABLE_ROLES,
  ROLE_LABELS,
  canAccessAdminPanel,
  canAccessTestsCatalog,
  canAssignRole,
  canManageUsers,
  canViewAdminLogs,
  normalizeRole,
  type AppRole,
} from "@/lib/permissions";

type AccountStatus = "PENDING" | "APPROVED" | "REJECTED";

function assertCanManageUsers(ctx: McpAuthContext): void {
  if (!canManageUsers(ctx.role)) {
    mcpForbidden("Solo Super Admin, Comisión o Delegado pueden gestionar usuarios");
  }
}

function dateOnly(d: Date | null | undefined): string | null {
  return d ? d.toISOString().split("T")[0] : null;
}

const userSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  accountStatus: true,
  createdAt: true,
  _count: { select: { linkedPlayers: true } },
} as const;

function summarizeUser(u: {
  id: string;
  name: string;
  email: string;
  role: string;
  accountStatus: string;
  createdAt: Date;
  _count: { linkedPlayers: number };
}) {
  const role = normalizeRole(u.role);
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role,
    roleLabel: ROLE_LABELS[role],
    accountStatus: u.accountStatus,
    linkedPlayers: u._count.linkedPlayers,
    createdAt: dateOnly(u.createdAt),
  };
}

/** Lista usuarios del sistema (nunca expone contraseñas). */
export async function listUsers(
  ctx: McpAuthContext,
  args: { role?: AppRole; accountStatus?: AccountStatus; search?: string; limit?: number }
) {
  assertCanManageUsers(ctx);
  const search = args.search?.trim();
  const users = await prisma.user.findMany({
    where: {
      ...(args.role ? { role: args.role } : {}),
      ...(args.accountStatus ? { accountStatus: args.accountStatus } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              { email: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    select: userSelect,
    orderBy: [{ role: "asc" }, { name: "asc" }],
    take: args.limit ?? 200,
  });
  return users.map(summarizeUser);
}

/** Cuántos usuarios hay por perfil y por estado de cuenta. */
export async function usersSummary(ctx: McpAuthContext) {
  assertCanManageUsers(ctx);
  const [byRole, byStatus, total] = await Promise.all([
    prisma.user.groupBy({ by: ["role"], _count: { _all: true } }),
    prisma.user.groupBy({ by: ["accountStatus"], _count: { _all: true } }),
    prisma.user.count(),
  ]);
  return {
    total,
    byRole: byRole.map((r) => {
      const role = normalizeRole(r.role);
      return { role, label: ROLE_LABELS[role], count: r._count._all };
    }),
    byAccountStatus: byStatus.map((s) => ({ status: s.accountStatus, count: s._count._all })),
    availableRoles: ASSIGNABLE_ROLES.map((r) => ({ role: r, label: ROLE_LABELS[r] })),
  };
}

export async function getUser(ctx: McpAuthContext, args: { userId: string }) {
  assertCanManageUsers(ctx);
  const user = await prisma.user.findUnique({
    where: { id: args.userId },
    select: {
      ...userSelect,
      linkedPlayers: {
        select: {
          player: {
            select: {
              id: true,
              firstName: true,
              paternalLastName: true,
              maternalLastName: true,
              documentId: true,
            },
          },
        },
      },
    },
  });
  if (!user) throw new Error("Usuario no encontrado");
  return {
    ...summarizeUser(user),
    players: user.linkedPlayers.map((l) => ({
      id: l.player.id,
      name: formatPlayerName(l.player),
      documentId: l.player.documentId,
    })),
  };
}

/**
 * Actualiza nombre, perfil, estado de cuenta y jugadores vinculados.
 * No cambia contraseñas (eso se hace desde la app).
 */
export async function updateUser(
  ctx: McpAuthContext,
  args: {
    userId: string;
    name?: string;
    role?: AppRole;
    accountStatus?: AccountStatus;
    linkedPlayerIds?: string[];
  }
) {
  assertCanManageUsers(ctx);

  const existing = await prisma.user.findUnique({
    where: { id: args.userId },
    select: { role: true },
  });
  if (!existing) throw new Error("Usuario no encontrado");

  // Reclamar la titularidad: un Super Admin puede ascenderse a Owner solo si aún no hay ninguno.
  const claimingOwnership =
    args.userId === ctx.userId &&
    args.role === "OWNER" &&
    !args.accountStatus &&
    ctx.role === "SUPER_ADMIN";
  if (claimingOwnership) {
    const owners = await prisma.user.count({ where: { role: "OWNER" } });
    if (owners > 0) mcpForbidden("Ya existe un Owner; solo él puede asignar ese perfil");
  } else {
    if (!canAssignRole(ctx.role, normalizeRole(existing.role))) {
      mcpForbidden("No tenés permiso para editar este usuario");
    }
    if (args.role && !canAssignRole(ctx.role, args.role)) {
      mcpForbidden("No tenés permiso para asignar ese perfil");
    }
    if (args.userId === ctx.userId && (args.role || args.accountStatus)) {
      mcpForbidden("No podés cambiar tu propio perfil ni estado de cuenta");
    }
  }

  const data: Record<string, unknown> = {};
  if (args.name?.trim()) data.name = args.name.trim();
  if (args.role) data.role = args.role;
  if (args.accountStatus) data.accountStatus = args.accountStatus;

  const user = await prisma.user.update({
    where: { id: args.userId },
    data,
    select: userSelect,
  });

  const finalRole = normalizeRole(user.role);
  if (finalRole !== "PARENT") {
    await prisma.userPlayer.deleteMany({ where: { userId: args.userId } });
  } else if (args.linkedPlayerIds) {
    await prisma.userPlayer.deleteMany({ where: { userId: args.userId } });
    if (args.linkedPlayerIds.length > 0) {
      await prisma.userPlayer.createMany({
        data: args.linkedPlayerIds.map((playerId) => ({ userId: args.userId, playerId })),
        skipDuplicates: true,
      });
    }
  }

  await log({
    userId: ctx.userId,
    action: "USER_UPDATED",
    entity: "user",
    entityId: args.userId,
    detail: `Usuario "${user.name}" actualizado vía MCP`,
  });

  return getUser(ctx, { userId: args.userId });
}

/** Crea un usuario con contraseña inicial (cuenta aprobada). */
export async function createUser(
  ctx: McpAuthContext,
  args: {
    name: string;
    email: string;
    password: string;
    role?: AppRole;
    linkedPlayerIds?: string[];
  }
) {
  assertCanManageUsers(ctx);
  const name = args.name.trim();
  if (!name) throw new Error("El nombre es requerido");
  const emailError = validateEmail(args.email);
  if (emailError) throw new Error(emailError);
  const email = normalizeEmail(args.email);
  if (args.password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres`);
  }
  const role = args.role ?? "COACH";
  if (!canAssignRole(ctx.role, role)) mcpForbidden("No tenés permiso para asignar ese perfil");

  const existing = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    select: { id: true },
  });
  if (existing) throw new Error("Ya existe un usuario con ese email");

  const user = await prisma.user.create({
    data: {
      name,
      email,
      passwordHash: await bcrypt.hash(args.password, 10),
      role,
      accountStatus: "APPROVED",
      linkedPlayers:
        role === "PARENT" && args.linkedPlayerIds?.length
          ? { create: args.linkedPlayerIds.map((playerId) => ({ playerId })) }
          : undefined,
    },
    select: { id: true },
  });

  await log({
    userId: ctx.userId,
    action: "USER_CREATED",
    entity: "user",
    entityId: user.id,
    detail: `Usuario "${name}" (${email}) creado con rol ${role} vía MCP`,
  });

  return getUser(ctx, { userId: user.id });
}

/** Establece una contraseña nueva para un usuario. */
export async function setUserPassword(
  ctx: McpAuthContext,
  args: { userId: string; newPassword: string }
) {
  assertCanManageUsers(ctx);
  if (args.newPassword.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres`);
  }
  const target = await prisma.user.findUnique({
    where: { id: args.userId },
    select: { name: true, email: true, role: true },
  });
  if (!target) throw new Error("Usuario no encontrado");
  if (args.userId !== ctx.userId && !canAssignRole(ctx.role, normalizeRole(target.role))) {
    mcpForbidden("No tenés permiso para cambiar la contraseña de este usuario");
  }

  await prisma.user.update({
    where: { id: args.userId },
    data: { passwordHash: await bcrypt.hash(args.newPassword, 10) },
  });
  // Invalida enlaces de recuperación pendientes.
  await prisma.passwordResetToken.deleteMany({ where: { userId: args.userId } });

  await log({
    userId: ctx.userId,
    action: "USER_PASSWORD_RESET",
    entity: "user",
    entityId: args.userId,
    detail: `Contraseña de "${target.name}" (${target.email}) cambiada vía MCP`,
  });

  return { ok: true, userId: args.userId, email: target.email };
}

/** Cuántos registros "propios" de un usuario impiden borrarlo. */
async function countOwnedRecords(userId: string) {
  const [convocatorias, sesiones, tests, evaluaciones, partidos, eventosEnVivo, eventos, informes, logs] =
    await Promise.all([
      prisma.convocatoria.count({ where: { createdBy: userId } }),
      prisma.attendanceSession.count({ where: { createdById: userId } }),
      prisma.test.count({ where: { createdById: userId } }),
      prisma.testEvaluation.count({ where: { recordedById: userId } }),
      prisma.match.count({ where: { createdById: userId } }),
      prisma.matchLiveEvent.count({ where: { createdById: userId } }),
      prisma.calendarEvent.count({ where: { createdById: userId } }),
      prisma.coachReport.count({ where: { createdById: userId } }),
      prisma.activityLog.count({ where: { userId } }),
    ]);
  const counts = {
    convocatorias,
    sesionesAsistencia: sesiones,
    tests,
    evaluaciones,
    partidos,
    eventosEnVivo,
    eventosCalendario: eventos,
    informes,
    registrosActividad: logs,
  };
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return { counts, total };
}

/**
 * Elimina un usuario (irreversible). Si tiene registros propios, hay que indicar
 * `transferToUserId`: esos registros pasan a ese usuario y luego se borra.
 */
export async function deleteUser(
  ctx: McpAuthContext,
  args: { userId: string; confirm: boolean; transferToUserId?: string }
) {
  assertCanManageUsers(ctx);
  if (args.confirm !== true) throw new Error("Debes enviar confirm=true para eliminar el usuario");
  if (args.userId === ctx.userId) mcpForbidden("No podés eliminarte a vos mismo");

  const target = await prisma.user.findUnique({
    where: { id: args.userId },
    select: { name: true, email: true, role: true },
  });
  if (!target) throw new Error("Usuario no encontrado");
  if (!canAssignRole(ctx.role, normalizeRole(target.role))) {
    mcpForbidden("No tenés permiso para eliminar este usuario");
  }

  const owned = await countOwnedRecords(args.userId);
  let transferred: Record<string, number> | null = null;

  if (owned.total > 0) {
    if (!args.transferToUserId) {
      throw new Error(
        `El usuario tiene ${owned.total} registros propios (${JSON.stringify(owned.counts)}). ` +
          `Vuelve a llamar con transferToUserId (por ejemplo tu propio userId) para pasárselos a otro usuario antes de borrarlo, ` +
          `o usa revoke_access con blockAccount=true para solo quitarle el acceso.`
      );
    }
    if (args.transferToUserId === args.userId) {
      throw new Error("transferToUserId debe ser otro usuario");
    }
    const heir = await prisma.user.findFirst({
      where: { id: args.transferToUserId, accountStatus: "APPROVED" },
      select: { id: true },
    });
    if (!heir) throw new Error("El usuario destino no existe o no está aprobado");

    const to = heir.id;
    const from = args.userId;
    await prisma.$transaction([
      prisma.convocatoria.updateMany({ where: { createdBy: from }, data: { createdBy: to } }),
      prisma.attendanceSession.updateMany({ where: { createdById: from }, data: { createdById: to } }),
      prisma.test.updateMany({ where: { createdById: from }, data: { createdById: to } }),
      prisma.testEvaluation.updateMany({ where: { recordedById: from }, data: { recordedById: to } }),
      prisma.match.updateMany({ where: { createdById: from }, data: { createdById: to } }),
      prisma.matchLiveEvent.updateMany({ where: { createdById: from }, data: { createdById: to } }),
      prisma.calendarEvent.updateMany({ where: { createdById: from }, data: { createdById: to } }),
      prisma.coachReport.updateMany({ where: { createdById: from }, data: { createdById: to } }),
      prisma.activityLog.updateMany({ where: { userId: from }, data: { userId: to } }),
    ]);
    transferred = owned.counts;
  }

  try {
    await prisma.user.delete({ where: { id: args.userId } });
  } catch {
    throw new Error("No se pudo eliminar el usuario: aún tiene registros asociados");
  }

  await log({
    userId: ctx.userId,
    action: "USER_DELETED",
    entity: "user",
    entityId: args.userId,
    detail: `Usuario "${target.name}" (${target.email}) eliminado vía MCP${
      transferred ? ` (registros transferidos a ${args.transferToUserId})` : ""
    }`,
  });

  return {
    ok: true,
    deleted: { id: args.userId, name: target.name, email: target.email },
    transferred,
  };
}

/** Lista los accesos activos: tokens de URL y sesiones OAuth del MCP. */
export async function listAccess(ctx: McpAuthContext, args: { userId?: string }) {
  assertCanManageUsers(ctx);
  const where = args.userId ? { userId: args.userId } : {};
  const [urlTokens, oauthTokens] = await Promise.all([
    prisma.mcpUrlToken.findMany({
      where: { ...where, revokedAt: null },
      orderBy: { createdAt: "desc" },
      include: { user: { select: { name: true, email: true } } },
    }),
    prisma.mcpAccessToken.findMany({
      where: { ...where, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
      include: { user: { select: { name: true, email: true } } },
    }),
  ]);
  return {
    urlTokens: urlTokens.map((t) => ({
      id: t.id,
      user: t.user.name,
      email: t.user.email,
      label: t.label,
      tokenPrefix: t.tokenPrefix,
      createdAt: t.createdAt.toISOString(),
      lastUsedAt: t.lastUsedAt?.toISOString() ?? null,
    })),
    oauthSessions: oauthTokens.map((t) => ({
      id: t.id,
      user: t.user.name,
      email: t.user.email,
      clientId: t.clientId,
      createdAt: t.createdAt.toISOString(),
      expiresAt: t.expiresAt.toISOString(),
    })),
  };
}

/**
 * Quita accesos: un token concreto (tokenId) o todos los de un usuario (userId).
 * Con blockAccount=true además bloquea la cuenta (REJECTED), lo que también
 * invalida su sesión web en la próxima petición.
 */
export async function revokeAccess(
  ctx: McpAuthContext,
  args: { tokenId?: string; userId?: string; blockAccount?: boolean }
) {
  assertCanManageUsers(ctx);
  if (!args.tokenId && !args.userId) throw new Error("Indica tokenId o userId");

  let userId = args.userId;
  let revoked = { urlTokens: 0, oauthSessions: 0 };

  if (args.tokenId) {
    const url = await prisma.mcpUrlToken.findUnique({
      where: { id: args.tokenId },
      select: { id: true, userId: true, revokedAt: true },
    });
    const oauth = url
      ? null
      : await prisma.mcpAccessToken.findUnique({
          where: { id: args.tokenId },
          select: { id: true, userId: true },
        });
    const owner = url?.userId ?? oauth?.userId;
    if (!owner) throw new Error("Token no encontrado");
    const ownerUser = await prisma.user.findUnique({ where: { id: owner }, select: { role: true } });
    if (owner !== ctx.userId && ownerUser && !canAssignRole(ctx.role, normalizeRole(ownerUser.role))) {
      mcpForbidden("No tenés permiso para revocar accesos de este usuario");
    }
    if (url) {
      await prisma.mcpUrlToken.update({ where: { id: url.id }, data: { revokedAt: new Date() } });
      revoked.urlTokens = 1;
    } else if (oauth) {
      await prisma.mcpAccessToken.delete({ where: { id: oauth.id } });
      revoked.oauthSessions = 1;
    }
    userId = owner;
  } else if (userId) {
    const target = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (!target) throw new Error("Usuario no encontrado");
    if (userId !== ctx.userId && !canAssignRole(ctx.role, normalizeRole(target.role))) {
      mcpForbidden("No tenés permiso para revocar accesos de este usuario");
    }
    const [u, o] = await Promise.all([
      prisma.mcpUrlToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } }),
      prisma.mcpAccessToken.deleteMany({ where: { userId } }),
      prisma.mcpAuthorizationCode.deleteMany({ where: { userId } }),
    ]);
    revoked = { urlTokens: u.count, oauthSessions: o.count };
  }

  let blocked = false;
  if (args.blockAccount) {
    if (!userId) throw new Error("blockAccount requiere userId");
    if (userId === ctx.userId) mcpForbidden("No podés bloquear tu propia cuenta");
    await prisma.user.update({ where: { id: userId }, data: { accountStatus: "REJECTED" } });
    blocked = true;
  }

  await log({
    userId: ctx.userId,
    action: "ACCESS_REVOKED",
    entity: "user",
    entityId: userId,
    detail: `Accesos revocados vía MCP (url: ${revoked.urlTokens}, oauth: ${revoked.oauthSessions}${
      blocked ? ", cuenta bloqueada" : ""
    })`,
  });

  return { ok: true, userId, revoked, accountBlocked: blocked };
}

/**
 * Pone como contraseña el DNI en las cuentas de jugador que siguen con correo
 * temporal. Con dryRun solo cuenta cuántas cambiaría.
 */
export async function resetTemporaryPasswords(
  ctx: McpAuthContext,
  args: { confirm: boolean; dryRun?: boolean }
) {
  assertCanManageUsers(ctx);
  const dryRun = args.dryRun !== false;
  if (!dryRun && args.confirm !== true) {
    throw new Error("Debes enviar confirm=true (y dryRun=false) para aplicar el cambio");
  }

  const users = await prisma.user.findMany({
    where: { role: "PARENT", email: { endsWith: "@waterpolo.com", mode: "insensitive" } },
    select: { id: true, email: true },
  });
  const targets = users
    .map((u) => ({ id: u.id, dni: u.email.split("@")[0].trim() }))
    .filter((u) => /^\d{6,}$/.test(u.dni));

  if (dryRun) {
    return { dryRun: true, wouldReset: targets.length, skipped: users.length - targets.length };
  }

  for (const t of targets) {
    await prisma.user.update({
      where: { id: t.id },
      data: { passwordHash: await bcrypt.hash(t.dni, 10) },
    });
  }
  await prisma.passwordResetToken.deleteMany({ where: { userId: { in: targets.map((t) => t.id) } } });

  await log({
    userId: ctx.userId,
    action: "TEMP_PASSWORDS_RESET",
    entity: "user",
    detail: `Contraseña temporal = DNI aplicada a ${targets.length} cuentas vía MCP`,
  });

  return { dryRun: false, reset: targets.length, skipped: users.length - targets.length };
}

/** Registro de actividad del sistema (quién hizo qué). */
export async function listActivityLogs(
  ctx: McpAuthContext,
  args: { entity?: string; action?: string; userId?: string; limit?: number }
) {
  if (!canViewAdminLogs(ctx.role)) mcpForbidden("Solo administración puede ver el log de actividad");
  const logs = await prisma.activityLog.findMany({
    where: {
      ...(args.entity ? { entity: args.entity } : {}),
      ...(args.action ? { action: args.action } : {}),
      ...(args.userId ? { userId: args.userId } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: args.limit ?? 50,
    include: { user: { select: { name: true, email: true } } },
  });
  return logs.map((l) => ({
    id: l.id,
    at: l.createdAt.toISOString(),
    user: l.user.name,
    action: l.action,
    entity: l.entity,
    entityId: l.entityId,
    detail: l.detail,
  }));
}

/** Catálogo de tests físicos/natación y cantidad de marcas. */
export async function listTests(ctx: McpAuthContext, args: { category?: string }) {
  if (!canAccessTestsCatalog(ctx.role)) mcpForbidden("No tenés permiso para ver los tests");
  const tests = await prisma.test.findMany({
    where: args.category ? { category: args.category as never } : {},
    orderBy: { name: "asc" },
    include: { _count: { select: { evaluations: true } } },
  });
  return tests.map((t) => ({
    id: t.id,
    name: t.name,
    unit: t.unit,
    category: t.category,
    higherIsBetter: t.higherIsBetter,
    description: t.description,
    evaluations: t._count.evaluations,
  }));
}

/** Marcas registradas de un test (ranking opcional por jugador). */
export async function listTestEvaluations(
  ctx: McpAuthContext,
  args: { testId?: string; playerId?: string; limit?: number }
) {
  if (!canAccessTestsCatalog(ctx.role)) mcpForbidden("No tenés permiso para ver los tests");
  const rows = await prisma.testEvaluation.findMany({
    where: {
      ...(args.testId ? { testId: args.testId } : {}),
      ...(args.playerId ? { playerId: args.playerId } : {}),
    },
    orderBy: { evalDate: "desc" },
    take: args.limit ?? 100,
    include: {
      test: { select: { name: true, unit: true } },
      player: {
        select: { firstName: true, paternalLastName: true, maternalLastName: true },
      },
      recordedBy: { select: { name: true } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    test: r.test.name,
    unit: r.test.unit,
    player: formatPlayerName(r.player),
    value: r.value,
    date: dateOnly(r.evalDate),
    notes: r.notes,
    recordedBy: r.recordedBy.name,
  }));
}

/** Períodos de temporada de asistencia. */
export async function listAttendanceSeasons(ctx: McpAuthContext) {
  if (!canAccessAdminPanel(ctx.role)) mcpForbidden("Solo administración puede ver las temporadas");
  const periods = await prisma.attendanceSeasonPeriod.findMany({
    orderBy: { startDate: "desc" },
    include: { _count: { select: { sessions: true } } },
  });
  return periods.map((p) => ({
    id: p.id,
    name: p.name,
    startDate: dateOnly(p.startDate),
    endDate: dateOnly(p.endDate),
    sessions: p._count.sessions,
  }));
}
