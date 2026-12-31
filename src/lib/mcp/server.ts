import { listAccessLevels, resetAccessLevels, runAttendanceAlertCheck, runParentSummaryTool, setAccessLevels } from "@/lib/mcp/tools-access";
import {
  createAttendanceSeason,
  deleteAttendanceSeason,
  listAttendanceSeasons,
  updateAttendanceSeason,
} from "@/lib/mcp/tools-seasons";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { McpAuthContext } from "@/lib/mcp/oauth";
import {
  attendanceSummary,
  dashboardStats,
  getConvocatoria,
  getInforme,
  getMatchStats,
  getPlayer,
  listConvocatorias,
  listInformes,
  listMatches,
  searchPlayers,
} from "@/lib/mcp/tools";
import {
  createCalendarEvent,
  deleteCalendarEvent,
  getCalendarEvent,
  listCalendarEvents,
  updateCalendarEvent,
} from "@/lib/mcp/tools-calendar";
import {
  getAttendanceSessionRecords,
  listAttendanceSessions,
  updateAttendance,
  updateAttendanceBatch,
} from "@/lib/mcp/tools-attendance";
import {
  createPlayer,
  deletePlayer,
  getPlayerDetail,
  listPlayers,
  updatePlayer,
} from "@/lib/mcp/tools-players-crud";
import {
  addPlayersToConvocatoria,
  createAttendanceSession,
  createConvocatoria,
  createMatch,
  cutPlayer,
  deleteAttendanceSession,
  deleteConvocatoria,
  deleteMatch,
  removePlayerFromConvocatoria,
  saveMatchStats,
  setPlayerCapNumber,
  updateConvocatoria,
  updateMatch,
} from "@/lib/mcp/tools-convocatorias";
import {
  createUser,
  deleteUser,
  listAccess,
  resetTemporaryPasswords,
  revokeAccess,
  setUserPassword,
  getUser,
  listActivityLogs,
  listTestEvaluations,
  listTests,
  listUsers,
  updateUser,
  usersSummary,
} from "@/lib/mcp/tools-admin";

const categoryEnum = z.enum(["SUB10", "SUB12", "SUB14", "SUB16", "SUB18", "OPEN", "MASTER"]);
const sessionTypeEnum = z.enum(["TURNO_MANANA", "TURNO_TARDE", "PESAS"]);
const attendanceStatusEnum = z.enum(["ATTENDED", "ABSENT_JUSTIFIED", "ABSENT_UNJUSTIFIED"]);
const eventCategoryEnum = z.enum([
  "TORNEO",
  "PARTIDO_PRACTICA",
  "INSCRIPCION",
  "CONGRESILLO",
  "PAGO_INSCRIPCION",
  "REUNION_PAPAS",
  "REUNION_ENTRENADORES",
  "REUNION_COMISION",
  "OTRAS",
]);
const eventLocationEnum = z.enum(["MEET", "OFICINA", "SALON_NAUTICO", "OTRO"]);
const roleEnum = z.enum(["OWNER", "SUPER_ADMIN", "COMISION", "DELEGADO", "COACH", "PREPARADOR_FISICO", "PARENT"]);
const accountStatusEnum = z.enum(["PENDING", "APPROVED", "REJECTED"]);
const eventAccessEnum = z.enum(["COMISION", "COACH", "PARENT"]);

const playerInputSchema = {
  firstName: z.string().optional(),
  paternalLastName: z.string().optional(),
  maternalLastName: z.string().optional(),
  documentType: z.enum(["DNI", "PASAPORTE", "CARNET_EXTRANJERIA"]).optional(),
  documentId: z.string().optional(),
  birthDate: z.string().optional().describe("YYYY-MM-DD"),
  gender: z.enum(["MALE", "FEMALE"]).optional(),
  membershipStatus: z.enum(["ASOCIADO", "NO_ASOCIADO"]).optional(),
  membershipCardNumber: z.string().optional(),
  federationCode: z.string().optional(),
  playerStatus: z.enum(["ACTIVE", "INACTIVE", "SUSPENDED"]).optional(),
  teamJoinDate: z.string().optional().describe("YYYY-MM-DD"),
  homeAddress: z.string().optional(),
  contactPhone: z.string().optional(),
  playerEmail: z.string().optional(),
  fatherName: z.string().optional(),
  fatherEmail: z.string().optional(),
  fatherPhone: z.string().optional(),
  motherName: z.string().optional(),
  motherEmail: z.string().optional(),
  motherPhone: z.string().optional(),
  tutorName: z.string().optional(),
  tutorEmail: z.string().optional(),
  tutorPhone: z.string().optional(),
  educationalCenter: z.string().optional(),
  educationLevel: z.string().optional(),
  absencePermissionContact: z.string().optional(),
  medicalInfo: z.string().optional(),
  bloodType: z.string().optional(),
  allergies: z.string().optional(),
  epsInsurance: z.string().optional(),
  observations: z.string().optional(),
};

function textResult(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  };
}

function errorResult(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  return {
    isError: true as const,
    content: [{ type: "text" as const, text: `Error: ${message}` }],
  };
}

export function createAsistenciasMcpServer(ctx: McpAuthContext): McpServer {
  const server = new McpServer({
    name: "asistencias",
    version: "1.13.0",
  });

  server.registerTool(
    "dashboard_stats",
    { description: "Resumen general del club: jugadores, convocatorias y cortes recientes." },
    async () => {
      try {
        return textResult(await dashboardStats());
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "list_convocatorias",
    {
      description: "Lista convocatorias con filtros opcionales.",
      inputSchema: {
        status: z.enum(["ACTIVE", "CLOSED"]).optional(),
        category: categoryEnum.optional(),
        gender: z.enum(["MALE", "FEMALE", "MIXED"]).optional(),
        limit: z.number().int().min(1).max(100).optional(),
      },
    },
    async (args) => {
      try {
        return textResult(await listConvocatorias(args));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "get_convocatoria",
    {
      description: "Detalle de convocatoria con jugadores activos.",
      inputSchema: { convocatoriaId: z.string().min(1) },
    },
    async (args) => {
      try {
        return textResult(await getConvocatoria(args));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "search_players",
    {
      description: "Busca jugadores por nombre o documento (rápido).",
      inputSchema: {
        query: z.string().min(1),
        limit: z.number().int().min(1).max(50).optional(),
      },
    },
    async (args) => {
      try {
        return textResult(await searchPlayers(args));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "get_player",
    {
      description: "Ficha resumida de jugador con asistencia reciente.",
      inputSchema: {
        playerId: z.string().min(1),
        attendanceDays: z.number().int().min(1).max(365).optional(),
      },
    },
    async (args) => {
      try {
        return textResult(await getPlayer(args));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "list_players",
    {
      description:
        "Listado de jugadores con búsqueda opcional. Respeta permisos del usuario autenticado.",
      inputSchema: {
        search: z.string().optional(),
        includeConvocatorias: z.boolean().optional(),
        limit: z.number().int().min(1).max(200).optional(),
      },
    },
    async (args) => {
      try {
        return textResult(await listPlayers(ctx, args));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "get_player_detail",
    {
      description: "Ficha completa de jugador con convocatorias. Oculta datos sensibles según rol.",
      inputSchema: { playerId: z.string().min(1) },
    },
    async (args) => {
      try {
        return textResult(await getPlayerDetail(ctx, args));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "create_player",
    {
      description:
        "Crea un jugador. Requiere rol comisión. Campos obligatorios: firstName, paternalLastName, documentId, birthDate y teléfono de papá/mamá/tutor.",
      inputSchema: playerInputSchema,
    },
    async (args) => {
      try {
        return textResult(await createPlayer(ctx, args));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "update_player",
    {
      description:
        "Actualiza un jugador existente. Requiere rol comisión. Enviar todos los campos obligatorios del jugador.",
      inputSchema: {
        playerId: z.string().min(1),
        ...playerInputSchema,
      },
    },
    async (args) => {
      try {
        return textResult(await updatePlayer(ctx, args));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "delete_player",
    {
      description:
        "Elimina un jugador (requiere confirm=true). Si tiene asistencias, estadísticas, tests o convocatorias, falla salvo que envíes includeHistory=true, que borra también ese historial. Solo comisión/delegado/super admin.",
      inputSchema: {
        playerId: z.string().min(1),
        confirm: z.boolean().describe("Debe ser true"),
        includeHistory: z.boolean().optional().describe("Borra también su historial"),
      },
    },
    async (args) => {
      try {
        return textResult(await deletePlayer(ctx, args));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "list_calendar_events",
    {
      description: "Lista eventos del calendario visibles para el usuario autenticado.",
      inputSchema: {
        month: z.string().optional().describe("Filtrar por mes YYYY-MM"),
        category: eventCategoryEnum.optional(),
        limit: z.number().int().min(1).max(100).optional(),
      },
    },
    async (args) => {
      try {
        return textResult(await listCalendarEvents(ctx, args));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "get_calendar_event",
    {
      description: "Detalle de un evento del calendario por ID.",
      inputSchema: { eventId: z.string().min(1) },
    },
    async (args) => {
      try {
        return textResult(await getCalendarEvent(ctx, args));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "create_calendar_event",
    {
      description:
        "Crea evento en calendario. Requiere comisión, delegado, entrenador o super admin.",
      inputSchema: {
        title: z.string().min(1),
        description: z.string().optional(),
        location: eventLocationEnum.optional(),
        locationOther: z.string().optional(),
        startDate: z.string().describe("YYYY-MM-DD"),
        endDate: z.string().optional().describe("YYYY-MM-DD"),
        startTime: z.string().optional().describe("HH:MM"),
        endTime: z.string().optional().describe("HH:MM"),
        category: eventCategoryEnum,
        accessLevels: z.array(eventAccessEnum).min(1),
      },
    },
    async (args) => {
      try {
        return textResult(await createCalendarEvent(ctx, args));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "update_calendar_event",
    {
      description: "Actualiza un evento del calendario.",
      inputSchema: {
        eventId: z.string().min(1),
        title: z.string().optional(),
        description: z.string().nullable().optional(),
        location: eventLocationEnum.nullable().optional(),
        locationOther: z.string().nullable().optional(),
        startDate: z.string().optional(),
        endDate: z.string().nullable().optional(),
        startTime: z.string().nullable().optional(),
        endTime: z.string().nullable().optional(),
        category: eventCategoryEnum.optional(),
        accessLevels: z.array(eventAccessEnum).optional(),
      },
    },
    async (args) => {
      try {
        return textResult(await updateCalendarEvent(ctx, args));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "delete_calendar_event",
    {
      description: "Elimina un evento del calendario. Solo comisión/delegado/super admin.",
      inputSchema: { eventId: z.string().min(1) },
    },
    async (args) => {
      try {
        return textResult(await deleteCalendarEvent(ctx, args));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "attendance_summary",
    {
      description: "Resumen de asistencia por categoría y género.",
      inputSchema: {
        category: categoryEnum,
        gender: z.enum(["MALE", "FEMALE"]),
        days: z.number().int().optional(),
        convocatoriaId: z.string().optional(),
      },
    },
    async (args) => {
      try {
        return textResult(await attendanceSummary(args));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  const sessionLocatorSchema = {
    sessionId: z.string().optional().describe("ID de la sesión (alternativa a fecha+turno)"),
    sessionDate: z.string().optional().describe("YYYY-MM-DD (si no usás sessionId)"),
    sessionType: sessionTypeEnum.optional(),
    category: categoryEnum.optional().describe("Requerido para planilla por categoría"),
    convocatoriaId: z.string().optional().describe("Para sesiones de convocatoria/torneo"),
  };

  server.registerTool(
    "list_attendance_sessions",
    {
      description:
        "Lista sesiones de asistencia por categoría o convocatoria. Útil para obtener sessionId antes de actualizar.",
      inputSchema: {
        category: categoryEnum.optional(),
        convocatoriaId: z.string().optional(),
        sessionDate: z.string().optional().describe("Filtrar por fecha YYYY-MM-DD"),
        limit: z.number().int().min(1).max(100).optional(),
      },
    },
    async (args) => {
      try {
        return textResult(await listAttendanceSessions(ctx, args));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "get_attendance_session_records",
    {
      description: "Registros de asistencia de una sesión (estado actual de cada jugador marcado).",
      inputSchema: sessionLocatorSchema,
    },
    async (args) => {
      try {
        return textResult(await getAttendanceSessionRecords(ctx, args));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "update_attendance",
    {
      description:
        "Marca asistencia de un jugador en una sesión. Requiere permiso de edición de asistencias.",
      inputSchema: {
        ...sessionLocatorSchema,
        playerId: z.string().min(1),
        status: attendanceStatusEnum,
        absenceReason: z.string().optional().describe("Motivo si está ausente"),
      },
    },
    async (args) => {
      try {
        return textResult(await updateAttendance(ctx, args));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "update_attendance_batch",
    {
      description:
        "Marca asistencia de varios jugadores en una sesión (lote). Opcionalmente limpia registros con clearPlayerIds.",
      inputSchema: {
        ...sessionLocatorSchema,
        records: z
          .array(
            z.object({
              playerId: z.string().min(1),
              status: attendanceStatusEnum,
              absenceReason: z.string().optional(),
            })
          )
          .min(1),
        clearPlayerIds: z.array(z.string()).optional(),
      },
    },
    async (args) => {
      try {
        return textResult(await updateAttendanceBatch(ctx, args));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "list_matches",
    {
      description: "Lista partidos de una convocatoria.",
      inputSchema: {
        convocatoriaId: z.string().min(1),
        limit: z.number().int().min(1).max(100).optional(),
      },
    },
    async (args) => {
      try {
        return textResult(await listMatches(args));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "get_match_stats",
    {
      description: "Estadísticas individuales de un partido.",
      inputSchema: { matchId: z.string().min(1) },
    },
    async (args) => {
      try {
        return textResult(await getMatchStats(args));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "list_informes",
    {
      description: "Lista informes del entrenador.",
      inputSchema: {
        convocatoriaId: z.string().optional(),
        status: z.enum(["DRAFT", "FINAL", "SENT"]).optional(),
        limit: z.number().int().min(1).max(100).optional(),
      },
    },
    async (args) => {
      try {
        return textResult(await listInformes(args));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "get_informe",
    {
      description: "Detalle de un informe del entrenador.",
      inputSchema: { informeId: z.string().min(1) },
    },
    async (args) => {
      try {
        return textResult(await getInforme(args));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  function reg<T extends Record<string, z.ZodTypeAny>>(
    name: string,
    description: string,
    inputSchema: T | undefined,
    handler: (args: z.infer<z.ZodObject<T>>) => Promise<unknown>
  ) {
    server.registerTool(
      name,
      inputSchema ? { description, inputSchema } : { description },
      (async (args: z.infer<z.ZodObject<T>>) => {
        try {
          return textResult(await handler(args));
        } catch (err) {
          return errorResult(err);
        }
      }) as never
    );
  }

  reg(
    "create_convocatoria",
    "Crea una convocatoria (categoría, género, cuerpo técnico opcional).",
    {
      name: z.string().min(1),
      category: categoryEnum,
      gender: z.enum(["MALE", "FEMALE", "MIXED"]).optional(),
      description: z.string().optional(),
      startDate: z.string().optional().describe("YYYY-MM-DD"),
      coachUserId: z.string().nullable().optional().describe("ID de usuario entrenador (null para quitar)"),
      assistant1UserId: z.string().nullable().optional(),
      assistant2UserId: z.string().nullable().optional(),
      delegateUserId: z.string().nullable().optional(),
    },
    (args) => createConvocatoria(ctx, args)
  );
  reg(
    "update_convocatoria",
    "Edita una convocatoria: nombre, categoría, género, estado (ACTIVE/CLOSED) y cuerpo técnico.",
    {
      convocatoriaId: z.string().min(1),
      name: z.string().optional(),
      description: z.string().nullable().optional(),
      category: categoryEnum.optional(),
      gender: z.enum(["MALE", "FEMALE", "MIXED"]).optional(),
      status: z.enum(["ACTIVE", "CLOSED"]).optional(),
      startDate: z.string().optional().describe("YYYY-MM-DD"),
      coachUserId: z.string().nullable().optional().describe("ID de usuario entrenador (null para quitar)"),
      assistant1UserId: z.string().nullable().optional(),
      assistant2UserId: z.string().nullable().optional(),
      delegateUserId: z.string().nullable().optional(),
    },
    (args) => updateConvocatoria(ctx, args)
  );
  reg(
    "delete_convocatoria",
    "Elimina una convocatoria con sus sesiones, asistencias y partidos. Irreversible; requiere confirm=true.",
    { convocatoriaId: z.string().min(1), confirm: z.boolean().describe("Debe ser true") },
    (args) => deleteConvocatoria(ctx, args)
  );
  reg(
    "add_players_to_convocatoria",
    "Agrega jugadores (por ID) a una convocatoria; ignora los que ya están.",
    { convocatoriaId: z.string().min(1), playerIds: z.array(z.string()).min(1) },
    (args) => addPlayersToConvocatoria(ctx, args)
  );
  reg(
    "remove_player_from_convocatoria",
    "Quita un jugador de una convocatoria (borra su registro en ella).",
    { convocatoriaId: z.string().min(1), playerId: z.string().min(1) },
    (args) => removePlayerFromConvocatoria(ctx, args)
  );
  reg(
    "set_player_cap_number",
    "Asigna el número de gorro (1-15) a un jugador de la convocatoria; null lo quita.",
    {
      convocatoriaId: z.string().min(1),
      playerId: z.string().min(1),
      capNumber: z.number().int().min(1).max(15).nullable(),
    },
    (args) => setPlayerCapNumber(ctx, args)
  );
  reg(
    "cut_player",
    "Corta a un jugador de la convocatoria, con motivo obligatorio.",
    {
      convocatoriaId: z.string().min(1),
      playerId: z.string().min(1),
      cutReason: z.string().min(1),
    },
    (args) => cutPlayer(ctx, args)
  );
  reg(
    "create_attendance_session",
    "Crea una sesión de asistencia (fecha + turno) en una convocatoria. Si ya existe, devuelve la existente.",
    {
      convocatoriaId: z.string().min(1),
      sessionDate: z.string().describe("YYYY-MM-DD"),
      sessionType: sessionTypeEnum,
    },
    (args) => createAttendanceSession(ctx, args)
  );
  reg(
    "delete_attendance_session",
    "Elimina una sesión de asistencia y sus registros. Requiere confirm=true.",
    { sessionId: z.string().min(1), confirm: z.boolean().describe("Debe ser true") },
    (args) => deleteAttendanceSession(ctx, args)
  );
  reg(
    "create_match",
    "Crea un partido (oficial o práctica) en una convocatoria.",
    {
      convocatoriaId: z.string().min(1),
      matchDate: z.string().describe("YYYY-MM-DD"),
      matchType: z.enum(["OFFICIAL", "PRACTICE"]),
      opponent: z.string().nullable().optional(),
      location: z.string().nullable().optional(),
      homeScore: z.number().int().nullable().optional().describe("Goles propios"),
      awayScore: z.number().int().nullable().optional().describe("Goles rival"),
      quarterDuration: z.number().int().nullable().optional().describe("Minutos por cuarto"),
      notes: z.string().nullable().optional(),
      evalOverall: z.number().int().min(1).max(4).nullable().optional(),
      evalAttack: z.number().int().min(1).max(4).nullable().optional(),
      evalDefense: z.number().int().min(1).max(4).nullable().optional(),
      evalFinishing: z.number().int().min(1).max(4).nullable().optional(),
    },
    (args) => createMatch(ctx, args)
  );
  reg(
    "update_match",
    "Edita un partido: fecha, tipo, rival, lugar, marcador, notas y evaluaciones (1-4).",
    {
      matchId: z.string().min(1),
      matchDate: z.string().optional().describe("YYYY-MM-DD"),
      matchType: z.enum(["OFFICIAL", "PRACTICE"]).optional(),
      opponent: z.string().nullable().optional(),
      location: z.string().nullable().optional(),
      homeScore: z.number().int().nullable().optional().describe("Goles propios"),
      awayScore: z.number().int().nullable().optional().describe("Goles rival"),
      quarterDuration: z.number().int().nullable().optional().describe("Minutos por cuarto"),
      notes: z.string().nullable().optional(),
      evalOverall: z.number().int().min(1).max(4).nullable().optional(),
      evalAttack: z.number().int().min(1).max(4).nullable().optional(),
      evalDefense: z.number().int().min(1).max(4).nullable().optional(),
      evalFinishing: z.number().int().min(1).max(4).nullable().optional(),
    },
    (args) => updateMatch(ctx, args)
  );
  reg(
    "delete_match",
    "Elimina un partido y sus estadísticas. Requiere confirm=true.",
    { matchId: z.string().min(1), confirm: z.boolean().describe("Debe ser true") },
    (args) => deleteMatch(ctx, args)
  );
  reg(
    "save_match_stats",
    "Guarda o actualiza (upsert) estadísticas por jugador y cuarto. Filas con todo en cero se ignoran; no borra las existentes. Los goles deben cuadrar con homeScore.",
    {
      matchId: z.string().min(1),
      stats: z
        .array(
          z.object({
            playerId: z.string(),
            quarter: z.number().int().min(1).max(8),
            minutesPlayed: z.number().int().nullable().optional(),
            goals: z.number().int().min(0).optional(),
            missedShots: z.number().int().min(0).optional(),
            exclusionsGenerated: z.number().int().min(0).optional(),
            exclusionsAgainst: z.number().int().min(0).optional(),
            penaltiesGenerated: z.number().int().min(0).optional(),
            penaltiesAgainst: z.number().int().min(0).optional(),
            assists: z.number().int().min(0).optional(),
            badPasses: z.number().int().min(0).optional(),
            counterattacks: z.number().int().min(0).optional(),
            blocksSteals: z.number().int().min(0).optional(),
          })
        )
        .min(1),
    },
    (args) => saveMatchStats(ctx, args)
  );

  const accessRoleEnum = z.enum(["SUPER_ADMIN", "COMISION", "DELEGADO", "COACH"]);
  const accessResourceEnum = z.enum([
    "dashboard", "players", "asistencia_piscina", "asistencia_pesas", "reportes",
    "torneos", "informes", "tests", "partidos", "calendario", "admin",
  ]);
  reg(
    "list_access_levels",
    "Matriz de niveles de acceso por perfil y sección (NONE sin acceso, VIEW solo ver, EDIT ver y editar), con el valor por defecto de cada celda. Solo Owner.",
    undefined,
    () => listAccessLevels(ctx)
  );
  reg(
    "set_access_levels",
    "Cambia niveles de acceso de uno o varios perfiles. Perfiles: SUPER_ADMIN, COMISION, DELEGADO, COACH. Secciones: dashboard, players, asistencia_piscina, asistencia_pesas, reportes, torneos, informes, tests, partidos, calendario, admin. Super Admin conserva siempre Administración. Solo Owner.",
    {
      changes: z
        .array(
          z.object({
            role: accessRoleEnum,
            resource: accessResourceEnum,
            level: z.enum(["NONE", "VIEW", "EDIT"]),
          })
        )
        .min(1),
    },
    (args) => setAccessLevels(ctx, args)
  );
  reg(
    "reset_access_levels",
    "Restaura los niveles de acceso por defecto (todos los perfiles, o solo `role`). Requiere confirm=true. Solo Owner.",
    { role: accessRoleEnum.optional(), confirm: z.boolean().describe("Debe ser true") },
    (args) => resetAccessLevels(ctx, args)
  );
  reg(
    "check_attendance_alert",
    "Revisa si una fecha (por defecto ayer, hora de Lima) tenía entrenamiento según la temporada y no tiene ninguna asistencia registrada (piscina o pesas). Por defecto solo simula; con send=true envía el correo a Owner y Super Admins (una sola vez por fecha). El envío automático corre cada día a las 08:30 (Lima). Solo Owner/Super Admin.",
    {
      date: z.string().optional().describe("YYYY-MM-DD; por defecto ayer"),
      send: z.boolean().optional().describe("true para enviar el correo; omitido = solo simular"),
    },
    (args) => runAttendanceAlertCheck(ctx, args)
  );
  reg(
    "parent_summary",
    "Resumen de asistencia para padres/jugadores con correo. kind=weekly (se envía domingos 12:00 Lima, semana lunes–domingo) o monthly (día 1 a las 18:00 Lima, mes anterior). period: fecha de la semana (weekly) o mes YYYY-MM (monthly). test=true envía un ejemplo con datos reales de un jugador (playerId opcional) solo a tu correo. Sin test: simula y cuenta destinatarios; send=true envía de verdad, solo si PARENT_SUMMARY_ENABLED=true. Solo Owner/Super Admin.",
    {
      kind: z.enum(["weekly", "monthly"]),
      period: z.string().optional(),
      test: z.boolean().optional(),
      send: z.boolean().optional(),
      playerId: z.string().optional(),
    },
    (args) => runParentSummaryTool(ctx, args)
  );
  reg(
    "list_users",
    "Lista usuarios del sistema con su perfil (OWNER, SUPER_ADMIN, COMISION, DELEGADO, COACH, PARENT) y estado de cuenta. Solo administración.",
    {
      role: roleEnum.optional(),
      accountStatus: accountStatusEnum.optional(),
      search: z.string().optional().describe("Nombre o email"),
      limit: z.number().int().min(1).max(500).optional(),
    },
    (args) => listUsers(ctx, args)
  );
  reg(
    "users_summary",
    "Cantidad de usuarios por perfil y por estado de cuenta, y perfiles disponibles.",
    undefined,
    () => usersSummary(ctx)
  );
  reg(
    "get_user",
    "Detalle de un usuario: perfil, estado y jugadores vinculados.",
    { userId: z.string().min(1) },
    (args) => getUser(ctx, args)
  );
  reg(
    "update_user",
    "Cambia nombre, perfil, estado de cuenta o jugadores vinculados (solo PARENT) de un usuario. Para la contraseña usa set_user_password.",
    {
      userId: z.string().min(1),
      name: z.string().optional(),
      role: roleEnum.optional(),
      accountStatus: accountStatusEnum.optional(),
      linkedPlayerIds: z.array(z.string()).optional().describe("Reemplaza los jugadores vinculados"),
    },
    (args) => updateUser(ctx, args)
  );
  reg(
    "create_user",
    "Crea un usuario (cuenta aprobada) con contraseña inicial, perfil y, si es PARENT, jugadores vinculados.",
    {
      name: z.string().min(1),
      email: z.string().min(3),
      password: z.string().min(6).describe("Contraseña inicial, mínimo 6 caracteres"),
      role: roleEnum.optional().describe("Por defecto COACH"),
      linkedPlayerIds: z.array(z.string()).optional(),
    },
    (args) => createUser(ctx, args)
  );
  reg(
    "set_user_password",
    "Cambia la contraseña de un usuario (mínimo 6 caracteres) e invalida enlaces de recuperación pendientes.",
    { userId: z.string().min(1), newPassword: z.string().min(6) },
    (args) => setUserPassword(ctx, args)
  );
  reg(
    "delete_user",
    "Elimina un usuario de forma irreversible (requiere confirm=true). Si tiene registros propios (convocatorias, sesiones, partidos, logs...), indica transferToUserId para pasárselos a otro usuario antes de borrarlo.",
    {
      userId: z.string().min(1),
      confirm: z.boolean().describe("Debe ser true"),
      transferToUserId: z.string().optional().describe("Usuario que hereda sus registros"),
    },
    (args) => deleteUser(ctx, args)
  );
  reg(
    "reset_temporary_passwords",
    "Pone como contraseña el DNI en las cuentas de jugador que siguen con correo temporal. Por defecto solo simula (dryRun); para aplicar envía dryRun=false y confirm=true.",
    { confirm: z.boolean(), dryRun: z.boolean().optional().describe("Por defecto true") },
    (args) => resetTemporaryPasswords(ctx, args)
  );
  reg(
    "list_access",
    "Lista accesos activos al MCP: tokens de URL y sesiones OAuth, por usuario o de todos.",
    { userId: z.string().optional() },
    (args) => listAccess(ctx, args)
  );
  reg(
    "revoke_access",
    "Quita accesos: un token concreto (tokenId) o todos los de un usuario (userId). Con blockAccount=true bloquea además su cuenta y su sesión web.",
    {
      tokenId: z.string().optional(),
      userId: z.string().optional(),
      blockAccount: z.boolean().optional(),
    },
    (args) => revokeAccess(ctx, args)
  );
  reg(
    "list_activity_logs",
    "Registro de actividad (quién hizo qué). Solo administración.",
    {
      entity: z.string().optional().describe("player, convocatoria, attendance, match, test, user"),
      action: z.string().optional(),
      userId: z.string().optional(),
      limit: z.number().int().min(1).max(200).optional(),
    },
    (args) => listActivityLogs(ctx, args)
  );
  reg(
    "list_tests",
    "Catálogo de tests (fuerza, natación, antropometría) con cantidad de marcas.",
    { category: z.enum(["FUERZA", "NATACION", "ANTROPOMETRIA"]).optional() },
    (args) => listTests(ctx, args)
  );
  reg(
    "list_test_evaluations",
    "Marcas registradas de tests, filtrables por test o jugador.",
    {
      testId: z.string().optional(),
      playerId: z.string().optional(),
      limit: z.number().int().min(1).max(500).optional(),
    },
    (args) => listTestEvaluations(ctx, args)
  );
  reg(
    "list_attendance_seasons",
    "Temporadas de asistencia con vigencia, fecha efectiva de inicio de entrenamientos y el detalle de cada turno (Piscina 1, Piscina 2, Pesas): días y categorías (vacío = todas). Solo administración.",
    undefined,
    () => listAttendanceSeasons(ctx)
  );

  const seasonSessionSchema = z.object({
    sessionType: z
      .enum(["TURNO_MANANA", "TURNO_TARDE", "PESAS"])
      .describe("TURNO_MANANA = Piscina 1, TURNO_TARDE = Piscina 2, PESAS = Pesas"),
    weekdays: z
      .array(z.number().int().min(0).max(6))
      .optional()
      .describe("Días de la semana en que se entrena (0=domingo … 6=sábado). Vacío u omitido = todos los días"),
    categories: z
      .array(categoryEnum)
      .optional()
      .describe("Categorías a las que se ofrece el turno de piscina. Vacío u omitido = todas. Se ignora en PESAS"),
  });
  const seasonFields = {
    name: z.string().min(1),
    startDate: z.string().describe("Vigencia de la temporada: desde (YYYY-MM-DD)"),
    endDate: z.string().describe("Vigencia de la temporada: hasta (YYYY-MM-DD)"),
    trainingStartDate: z
      .string()
      .nullable()
      .optional()
      .describe("Fecha efectiva de inicio de entrenamientos (YYYY-MM-DD, dentro de la vigencia). Omitido o null = desde el inicio de la vigencia; antes de esa fecha no se ofrecen turnos"),
    sessions: z.array(seasonSessionSchema).min(1).describe("Turnos del periodo (conjunto completo)"),
  };
  reg(
    "create_attendance_season",
    "Crea una temporada con vigencia, fecha efectiva de inicio de entrenamientos y turnos (Piscina 1, Piscina 2, Pesas), cada uno con categorías y días. Ejemplo: TURNO_MANANA con categories [SUB14,SUB16,SUB18] y TURNO_TARDE sin categories (todas). No puede cruzarse con otra temporada. Solo administración.",
    seasonFields,
    (args) => createAttendanceSeason(ctx, args)
  );
  reg(
    "update_attendance_season",
    "Reemplaza nombre, vigencia, inicio de entrenamientos y turnos de una temporada: envía el conjunto completo. Las sesiones y registros de asistencia ya guardados no se tocan. Solo administración.",
    { id: z.string().min(1), ...seasonFields },
    (args) => updateAttendanceSeason(ctx, args)
  );
  reg(
    "delete_attendance_season",
    "Elimina un periodo de temporada (requiere confirm=true). No borra asistencias ya registradas. Solo administración.",
    { id: z.string().min(1), confirm: z.boolean().describe("Debe ser true") },
    (args) => deleteAttendanceSeason(ctx, args)
  );

  return server;
}
