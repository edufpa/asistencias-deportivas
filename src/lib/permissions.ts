export type AppRole =
  | "OWNER"
  | "SUPER_ADMIN"
  | "COMISION"
  | "DELEGADO"
  | "COACH"
  | "PREPARADOR_FISICO"
  | "PARENT";

/** Comisión con permiso para modificar asistencias. */
export const COMISION_ATTENDANCE_EDITOR_EMAIL = "site.eduardo@gmail.com";

export function normalizeEmail(email: string | null | undefined): string {
  return (email ?? "").trim().toLowerCase();
}

/** Pantalla /asistencias/pesas: Owner, Super Admin, entrenadores, preparador físico y el editor de comisión. */
export function canAccessPesasAttendancePage(role: AppRole, email?: string | null): boolean {
  if (!canAccessAsistenciasSheet(role)) return false;
  if (isSuperAdminLike(role) || role === "COACH" || role === "PREPARADOR_FISICO") return true;
  return canComisionEditAttendanceAndScores(email);
}

/** Perfil que solo puede ver la pantalla de pesas. */
export function isPesasOnlyRole(role: string | null | undefined): boolean {
  return role === "PREPARADOR_FISICO";
}

/** UX dedicada: solo menú pesas y redirección al login. */
export function usesPesasAttendanceDedicatedUx(
  email: string | null | undefined,
  role?: string | null
): boolean {
  return isPesasOnlyRole(role);
}

export function canComisionEditAttendanceAndScores(email: string | null | undefined): boolean {
  return normalizeEmail(email) === COMISION_ATTENDANCE_EDITOR_EMAIL;
}

/** Owner y Super Admin: mismo poder operativo sobre la plataforma. */
export function isSuperAdminLike(role: AppRole): boolean {
  return role === "OWNER" || role === "SUPER_ADMIN";
}

/** Mismos permisos operativos que comisión (sin super admin). */
export function hasComisionLikeRole(role: AppRole): boolean {
  return role === "COMISION" || role === "DELEGADO";
}

/** ADMIN legacy → SUPER_ADMIN */
export function normalizeRole(role: string | undefined | null): AppRole {
  if (!role) return "COACH";
  if (role === "OWNER") return "OWNER";
  if (role === "ADMIN" || role === "SUPER_ADMIN") return "SUPER_ADMIN";
  if (role === "COMISION") return "COMISION";
  if (role === "DELEGADO") return "DELEGADO";
  if (role === "PARENT") return "PARENT";
  if (role === "PREPARADOR_FISICO") return "PREPARADOR_FISICO";
  return "COACH";
}

export const ROLE_LABELS: Record<AppRole, string> = {
  OWNER: "Owner",
  SUPER_ADMIN: "Super Admin",
  COMISION: "Comisión",
  DELEGADO: "Delegado",
  COACH: "Entrenador",
  PREPARADOR_FISICO: "Preparador físico",
  PARENT: "Jugador",
};

export const ASSIGNABLE_ROLES: AppRole[] = [
  "OWNER",
  "SUPER_ADMIN",
  "COMISION",
  "DELEGADO",
  "COACH",
  "PREPARADOR_FISICO",
  "PARENT",
];

export type NavLink = { href: string; label: string };

export function canManageUsers(role: AppRole): boolean {
  return isSuperAdminLike(role) || hasComisionLikeRole(role);
}

/**
 * Quién puede asignar un perfil o editar a un usuario con ese perfil.
 * Solo el Owner toca a Super Admin y a otros Owner; el Super Admin gestiona el resto.
 */
export function canAssignRole(actor: AppRole, target: AppRole): boolean {
  if (actor === "OWNER") return true;
  if (target === "OWNER" || target === "SUPER_ADMIN") return false;
  return actor === "SUPER_ADMIN" || hasComisionLikeRole(actor);
}

export function canEditPlayers(role: AppRole): boolean {
  return isSuperAdminLike(role) || hasComisionLikeRole(role);
}

export function canCreatePlayers(role: AppRole): boolean {
  return canEditPlayers(role);
}

export function canDeletePlayers(role: AppRole): boolean {
  return canEditPlayers(role);
}

export function canEditAttendance(role: AppRole, email?: string | null): boolean {
  if (role === "PARENT") return false;
  if (isPesasOnlyRole(role)) return true;
  if (hasComisionLikeRole(role)) return canComisionEditAttendanceAndScores(email);
  return true;
}

export function canViewPerformanceScores(role: AppRole): boolean {
  void role;
  return false;
}

export function canAccessTorneos(role: AppRole): boolean {
  return role !== "PARENT" && role !== "PREPARADOR_FISICO";
}

export function canAccessPartidos(role: AppRole): boolean {
  return role !== "PARENT" && role !== "PREPARADOR_FISICO";
}

export function canCreateCoachReport(role: AppRole): boolean {
  return role === "COACH" || hasComisionLikeRole(role) || isSuperAdminLike(role);
}

export function canViewCoachReports(role: AppRole): boolean {
  return canCreateCoachReport(role);
}

export function canAccessInformes(role: AppRole): boolean {
  return canViewCoachReports(role);
}

export function canAccessReportes(role: AppRole): boolean {
  return role !== "PARENT" && role !== "PREPARADOR_FISICO";
}

export function canAccessTestsCatalog(role: AppRole): boolean {
  return role !== "PARENT" && role !== "PREPARADOR_FISICO";
}

export function canAccessPlayersList(role: AppRole): boolean {
  return role !== "PARENT" && role !== "PREPARADOR_FISICO";
}

export function canAccessDashboard(role: AppRole): boolean {
  return role !== "PARENT" && role !== "PREPARADOR_FISICO";
}

export function canAccessAdminPanel(role: AppRole): boolean {
  return isSuperAdminLike(role) || hasComisionLikeRole(role);
}

export function canViewAdminLogs(role: AppRole): boolean {
  return canAccessAdminPanel(role);
}

export function canAccessAsistenciasSheet(role: AppRole): boolean {
  return role !== "PARENT";
}

export function defaultHomePath(role: AppRole, email?: string | null): string {
  if (role === "PARENT") return "/mi-perfil";
  if (usesPesasAttendanceDedicatedUx(email, role)) return "/asistencias/pesas";
  return "/dashboard";
}

/** Contacto, familiares, permisos escolares y fotos de documento — no visible para entrenadores. */
export function canViewPlayerContactData(role: AppRole): boolean {
  return isSuperAdminLike(role) || hasComisionLikeRole(role) || role === "PARENT";
}

/** @deprecated Usar canViewPlayerContactData */
export const canViewPlayerSensitiveData = canViewPlayerContactData;

export function navLinksForRole(role: AppRole, email?: string | null): NavLink[] {
  const links: NavLink[] = [];
  if (canAccessDashboard(role) && !usesPesasAttendanceDedicatedUx(email, role)) {
    links.push({ href: "/dashboard", label: "Dashboard" });
  }
  if (canAccessPlayersList(role) && !usesPesasAttendanceDedicatedUx(email, role)) {
    links.push({ href: "/players", label: "Jugadores" });
  }
  if (canAccessAsistenciasSheet(role)) {
    links.push({
      href: usesPesasAttendanceDedicatedUx(email, role) ? "/asistencias/pesas" : "/asistencias",
      label: usesPesasAttendanceDedicatedUx(email, role) ? "Asistencia Pesas" : "Asistencia Piscina",
    });
  }
  if (
    !usesPesasAttendanceDedicatedUx(email, role) &&
    canAccessPesasAttendancePage(role, email)
  ) {
    links.push({ href: "/asistencias/pesas", label: "Asistencia Pesas" });
  }
  if (canAccessReportes(role) && !usesPesasAttendanceDedicatedUx(email, role)) {
    links.push({ href: "/reportes", label: "Reporte Asistencias" });
  }
  if (role === "PARENT") {
    links.push({ href: "/mi-perfil", label: "Mi perfil" });
  } else if (canAccessTestsCatalog(role)) {
    links.push({ href: "/tests", label: "Tests" });
  }
  if (canAccessTorneos(role) && !usesPesasAttendanceDedicatedUx(email, role)) {
    links.push({ href: "/convocatorias", label: "Torneos" });
  }
  if (canAccessInformes(role) && !usesPesasAttendanceDedicatedUx(email, role)) {
    links.push({ href: "/informes", label: "Informes" });
  }
  if (canAccessPartidos(role) && !usesPesasAttendanceDedicatedUx(email, role)) {
    links.push({ href: "/reportes/partidos", label: "Partidos" });
  }
  if (!usesPesasAttendanceDedicatedUx(email, role)) {
    links.push({ href: "/calendario", label: "Calendario" });
  }
  return links;
}
