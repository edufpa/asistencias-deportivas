"use client";

import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { formatPlayerName } from "@/lib/player";
import { cn } from "@/lib/utils";

export type AttendanceStatus = "ATTENDED" | "ABSENT_JUSTIFIED" | "ABSENT_UNJUSTIFIED" | null;

export type PlayerRecord = {
  playerId: string;
  firstName: string;
  paternalLastName: string;
  maternalLastName: string;
  birthYear: number;
  status: AttendanceStatus;
  performanceScore: number | null;
  absenceReason: string;
};

const STATUS_LABELS: Record<string, string> = {
  ATTENDED: "Asistió",
  ABSENT_JUSTIFIED: "Falta",
  ABSENT_UNJUSTIFIED: "Falta",
};

const STATUS_BUTTONS = [
  { val: null, label: "N/A", active: "bg-gray-300 text-gray-900 border-gray-400", idle: "bg-white text-gray-500 border-gray-300 hover:border-gray-500" },
  { val: "ATTENDED" as const, label: "Asistió", active: "bg-green-600 text-white border-green-600", idle: "bg-white text-gray-700 border-gray-300 hover:border-green-500" },
  { val: "ABSENT_UNJUSTIFIED" as const, label: "Falta", active: "bg-red-600 text-white border-red-600", idle: "bg-white text-gray-700 border-gray-300 hover:border-red-500" },
];

type Props = {
  records: PlayerRecord[];
  onStatusChange: (playerId: string, status: AttendanceStatus) => void;
  onAbsenceReasonChange: (playerId: string, value: string) => void;
  onAbsenceReasonBlur: (playerId: string) => void;
  savingPlayerId: string | null;
  error: string;
  readOnly?: boolean;
};

export function AttendancePlayerList({
  records,
  onStatusChange,
  onAbsenceReasonChange,
  onAbsenceReasonBlur,
  savingPlayerId,
  error,
  readOnly = false,
}: Props) {
  const attended = records.filter((r) => r.status === "ATTENDED").length;
  const absent = records.filter((r) => r.status && r.status !== "ATTENDED").length;
  const pending = records.filter((r) => r.status === null).length;

  return (
    <div className="space-y-3">
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="text-green-700 font-semibold">{attended} asistieron</span>
          <span className="text-red-600 font-semibold">{absent} faltaron</span>
          {pending > 0 && <span className="text-gray-400">{pending} sin marcar</span>}
        </div>
      )}

      {readOnly && (
        <p className="text-sm text-gray-500">Vista de solo lectura — asistencia de tus hijos</p>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {records.length === 0 ? (
        <p className="text-center py-10 text-muted-foreground">No hay jugadores en esta categoría</p>
      ) : (
        <div className="space-y-2">
          {records.map((record) => {
            const isSaving = savingPlayerId === record.playerId;
            return (
              <div
                key={record.playerId}
                className={cn("rounded-xl border bg-white p-3", isSaving && "opacity-70")}
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-lg font-semibold text-gray-900 truncate">{formatPlayerName(record)}</p>
                    <p className="text-sm text-muted-foreground">
                      {record.birthYear}
                      {isSaving && <span className="ml-2 text-xs">Guardando…</span>}
                    </p>
                  </div>

                  {readOnly ? (
                    <div className="sm:shrink-0">
                      <span
                        className={cn(
                          "inline-flex rounded-lg px-3 py-1.5 text-base font-semibold",
                          record.status === "ATTENDED"
                            ? "bg-green-100 text-green-800"
                            : record.status
                              ? "bg-red-100 text-red-800"
                              : "bg-gray-100 text-gray-500"
                        )}
                      >
                        {record.status ? STATUS_LABELS[record.status] : "Sin registro"}
                      </span>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2 sm:w-[min(100%,28rem)] sm:shrink-0">
                      {STATUS_BUTTONS.map((btn) => (
                        <button
                          key={String(btn.val)}
                          type="button"
                          disabled={isSaving}
                          onClick={() => onStatusChange(record.playerId, btn.val)}
                          className={cn(
                            "min-h-14 rounded-xl border-2 px-3 py-3 text-base font-bold transition-colors disabled:cursor-wait",
                            record.status === btn.val ? btn.active : btn.idle
                          )}
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {readOnly && record.status && record.status !== "ATTENDED" && record.absenceReason && (
                  <p className="mt-2 text-sm text-gray-500">{record.absenceReason}</p>
                )}

                {!readOnly && record.status && record.status !== "ATTENDED" && (
                  <div className="mt-2">
                    <Textarea
                      value={record.absenceReason}
                      onChange={(e) => onAbsenceReasonChange(record.playerId, e.target.value)}
                      onBlur={() => onAbsenceReasonBlur(record.playerId)}
                      placeholder="Motivo de la falta..."
                      rows={2}
                      className="text-base min-h-[44px] py-2 resize-none"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
