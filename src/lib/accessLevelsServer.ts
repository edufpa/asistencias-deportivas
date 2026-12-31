import "server-only";

import type { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  ACCESS_RESOURCES,
  isAccessLevel,
  isAccessResource,
  isRoleConfigurable,
  type AccessLevel,
  type AccessOverrides,
  type AccessResource,
} from "@/lib/accessLevels";
import type { AppRole } from "@/lib/permissions";

const CACHE_MS = 15_000;
let cache: { at: number; value: AccessOverrides } | null = null;

export function invalidateAccessCache() {
  cache = null;
}

/** Cambios guardados en la base. Si la tabla no existe todavía, usa los valores por defecto. */
export async function loadAccessOverrides(): Promise<AccessOverrides> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  const value: AccessOverrides = {};
  try {
    const rows = await prisma.roleAccess.findMany();
    for (const row of rows) {
      if (!isAccessResource(row.resource) || !isAccessLevel(row.level)) continue;
      (value[row.role] ??= {})[row.resource] = row.level;
    }
  } catch {
    // sin cambios guardados
  }
  cache = { at: Date.now(), value };
  return value;
}

export type AccessChange = { role: AppRole; resource: AccessResource; level: AccessLevel };

export function validateAccessChange(role: string, resource: string, level: string): string | null {
  if (!isRoleConfigurable(role as AppRole)) {
    return "Ese perfil no es configurable (Owner tiene todo; Jugador y Preparador físico son fijos)";
  }
  if (!isAccessResource(resource)) {
    return `Sección inválida. Opciones: ${ACCESS_RESOURCES.map((r) => r.id).join(", ")}`;
  }
  if (!isAccessLevel(level)) return "Nivel inválido. Opciones: NONE, VIEW, EDIT";
  if (role === "SUPER_ADMIN" && resource === "admin" && level !== "EDIT") {
    return "El Super Admin debe conservar acceso completo a Administración";
  }
  return null;
}

export async function saveAccessChanges(changes: AccessChange[], userId: string): Promise<void> {
  await prisma.$transaction(
    changes.map((c) =>
      prisma.roleAccess.upsert({
        where: { role_resource: { role: c.role as UserRole, resource: c.resource } },
        create: { role: c.role as UserRole, resource: c.resource, level: c.level, updatedBy: userId },
        update: { level: c.level, updatedBy: userId },
      })
    )
  );
  invalidateAccessCache();
}

/** Quita los cambios guardados (todos, o los de un perfil) y vuelve a los valores por defecto. */
export async function resetAccessChanges(role?: AppRole): Promise<number> {
  const result = await prisma.roleAccess.deleteMany({
    where: role ? { role: role as UserRole } : {},
  });
  invalidateAccessCache();
  return result.count;
}
