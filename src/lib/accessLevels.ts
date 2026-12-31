import {
  canAccessAdminPanel,
  canAccessAsistenciasSheet,
  canAccessDashboard,
  canAccessInformes,
  canAccessPartidos,
  canAccessPesasAttendancePage,
  canAccessPlayersList,
  canAccessReportes,
  canAccessTestsCatalog,
  canAccessTorneos,
  canCreateCoachReport,
  canEditAttendance,
  canEditPlayers,
  type AppRole,
} from "@/lib/permissions";

export type AccessLevel = "NONE" | "VIEW" | "EDIT";

export const ACCESS_LEVELS: AccessLevel[] = ["NONE", "VIEW", "EDIT"];

export const ACCESS_LEVEL_LABELS: Record<AccessLevel, string> = {
  NONE: "Sin acceso",
  VIEW: "Solo ver",
  EDIT: "Ver y editar",
};

export type AccessResource =
  | "dashboard"
  | "players"
  | "asistencia_piscina"
  | "asistencia_pesas"
  | "reportes"
  | "torneos"
  | "informes"
  | "tests"
  | "partidos"
  | "calendario"
  | "admin";

export const ACCESS_RESOURCES: {
  id: AccessResource;
  label: string;
  /** Páginas de la sección (la más específica primero). */
  pages: string[];
  /** Rutas de API cuyas escrituras (y lecturas, si no es compartida) se controlan. */
  apis: string[];
  /** La API es usada por otras pantallas: solo se controlan las escrituras. */
  sharedReads?: boolean;
}[] = [
  { id: "dashboard", label: "Dashboard", pages: ["/dashboard"], apis: ["/api/dashboard"] },
  { id: "players", label: "Jugadores", pages: ["/players"], apis: ["/api/players"], sharedReads: true },
  { id: "asistencia_pesas", label: "Asistencia Pesas", pages: ["/asistencias/pesas"], apis: [] },
  { id: "asistencia_piscina", label: "Asistencia Piscina", pages: ["/asistencias"], apis: [] },
  { id: "partidos", label: "Partidos", pages: ["/reportes/partidos"], apis: ["/api/matches"] },
  { id: "reportes", label: "Reporte Asistencias", pages: ["/reportes"], apis: ["/api/reportes"] },
  { id: "torneos", label: "Torneos", pages: ["/convocatorias"], apis: ["/api/convocatorias"] },
  { id: "informes", label: "Informes", pages: ["/informes"], apis: ["/api/informes"] },
  { id: "tests", label: "Tests", pages: ["/tests"], apis: ["/api/tests"], sharedReads: true },
  { id: "calendario", label: "Calendario", pages: ["/calendario"], apis: ["/api/calendario"], sharedReads: true },
  { id: "admin", label: "Administración", pages: ["/admin"], apis: ["/api/admin", "/api/users"] },
];

/** Perfiles cuyo acceso se puede configurar. Owner siempre tiene todo; Jugador y Preparador físico son fijos. */
export const CONFIGURABLE_ROLES: AppRole[] = ["SUPER_ADMIN", "COMISION", "DELEGADO", "COACH"];

export type AccessMap = Record<AccessResource, AccessLevel>;
export type AccessOverrides = Partial<Record<string, Partial<Record<AccessResource, AccessLevel>>>>;

export function isAccessResource(value: string): value is AccessResource {
  return ACCESS_RESOURCES.some((r) => r.id === value);
}

export function isAccessLevel(value: string): value is AccessLevel {
  return (ACCESS_LEVELS as string[]).includes(value);
}

/** Nivel por defecto: lo que hoy permiten las reglas fijas del código. */
export function defaultAccessLevel(
  role: AppRole,
  resource: AccessResource,
  email?: string | null
): AccessLevel {
  if (role === "OWNER") return "EDIT";
  const edit = (view: boolean, canEdit: boolean): AccessLevel =>
    !view ? "NONE" : canEdit ? "EDIT" : "VIEW";
  switch (resource) {
    case "dashboard":
      return edit(canAccessDashboard(role), false);
    case "players":
      return edit(canAccessPlayersList(role), canEditPlayers(role));
    case "asistencia_piscina":
      return edit(canAccessAsistenciasSheet(role), canEditAttendance(role, email));
    case "asistencia_pesas":
      return edit(canAccessPesasAttendancePage(role, email), canEditAttendance(role, email));
    case "reportes":
      return edit(canAccessReportes(role), false);
    case "torneos":
      return edit(canAccessTorneos(role), canEditPlayers(role) || role === "COACH");
    case "informes":
      return edit(canAccessInformes(role), canCreateCoachReport(role));
    case "tests":
      return edit(canAccessTestsCatalog(role), role !== "DELEGADO");
    case "partidos":
      return edit(canAccessPartidos(role), canAccessPartidos(role));
    case "calendario":
      return edit(role !== "PREPARADOR_FISICO", role !== "PARENT");
    case "admin":
      return edit(canAccessAdminPanel(role), canAccessAdminPanel(role));
  }
}

/** Nivel mínimo que no se puede quitar (evita que la administración se quede sin acceso). */
export function minimumAccessLevel(role: AppRole, resource: AccessResource): AccessLevel {
  if (role === "SUPER_ADMIN" && resource === "admin") return "EDIT";
  return "NONE";
}

export function isRoleConfigurable(role: AppRole): boolean {
  return CONFIGURABLE_ROLES.includes(role);
}

const LEVEL_RANK: Record<AccessLevel, number> = { NONE: 0, VIEW: 1, EDIT: 2 };

export function resolveAccessLevel(
  role: AppRole,
  resource: AccessResource,
  overrides: AccessOverrides = {},
  email?: string | null
): AccessLevel {
  if (role === "OWNER") return "EDIT";
  const base = defaultAccessLevel(role, resource, email);
  if (!isRoleConfigurable(role)) return base;
  const override = overrides[role]?.[resource];
  const level = override ?? base;
  const min = minimumAccessLevel(role, resource);
  return LEVEL_RANK[level] < LEVEL_RANK[min] ? min : level;
}

export function resolveAccessMap(
  role: AppRole,
  overrides: AccessOverrides = {},
  email?: string | null
): AccessMap {
  return Object.fromEntries(
    ACCESS_RESOURCES.map((r) => [r.id, resolveAccessLevel(role, r.id, overrides, email)])
  ) as AccessMap;
}

/** Sección de una página, o null si no está controlada. */
export function resourceForPage(pathname: string): AccessResource | null {
  let best: { id: AccessResource; length: number } | null = null;
  for (const resource of ACCESS_RESOURCES) {
    for (const page of resource.pages) {
      if ((pathname === page || pathname.startsWith(`${page}/`)) && (!best || page.length > best.length)) {
        best = { id: resource.id, length: page.length };
      }
    }
  }
  return best?.id ?? null;
}

export function apiResourceForPath(
  pathname: string
): { id: AccessResource; sharedReads: boolean } | null {
  for (const resource of ACCESS_RESOURCES) {
    for (const api of resource.apis) {
      if (pathname === api || pathname.startsWith(`${api}/`)) {
        return { id: resource.id, sharedReads: Boolean(resource.sharedReads) };
      }
    }
  }
  return null;
}

/** ¿Se permite esta solicitud a la API según el nivel? */
export function apiRequestAllowed(level: AccessLevel, method: string, sharedReads: boolean): boolean {
  const isRead = method === "GET" || method === "HEAD";
  if (level === "EDIT") return true;
  if (level === "VIEW") return isRead;
  return isRead && sharedReads;
}

/** Primera página a la que el perfil puede entrar (para redirigir tras un bloqueo). */
export function firstAllowedPath(map: AccessMap): string {
  const order: [AccessResource, string][] = [
    ["dashboard", "/dashboard"],
    ["asistencia_piscina", "/asistencias"],
    ["asistencia_pesas", "/asistencias/pesas"],
    ["players", "/players"],
    ["calendario", "/calendario"],
  ];
  return order.find(([id]) => map[id] !== "NONE")?.[1] ?? "/cuenta";
}

/** Enlaces del menú (por ruta) que corresponden a cada sección. */
export const NAV_HREF_RESOURCE: Record<string, AccessResource> = {
  "/dashboard": "dashboard",
  "/players": "players",
  "/asistencias": "asistencia_piscina",
  "/asistencias/pesas": "asistencia_pesas",
  "/reportes": "reportes",
  "/tests": "tests",
  "/convocatorias": "torneos",
  "/informes": "informes",
  "/reportes/partidos": "partidos",
  "/calendario": "calendario",
};

export function isNavLinkAllowed(href: string, map: AccessMap | null): boolean {
  if (!map) return true;
  const resource = NAV_HREF_RESOURCE[href];
  return !resource || map[resource] !== "NONE";
}
