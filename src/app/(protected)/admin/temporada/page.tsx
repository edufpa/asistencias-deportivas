"use client";

import { useEffect, useMemo, useState } from "react";
import type { Category, SessionType } from "@prisma/client";
import { CalendarRange, Pencil, Trash2 } from "lucide-react";
import { RoleGate } from "@/components/RoleGate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  EmptyState,
  FilterChip,
  FilterChipGroup,
  LoadingState,
  PageHeader,
  PageShell,
} from "@/components/layout";
import { canAccessAdminPanel } from "@/lib/permissions";
import { CATEGORIES, CATEGORY_LABELS } from "@/lib/player";
import {
  buildSeasonSessionOptions,
  describeWeekdays,
  formatTimeRange,
  SESSION_SORT_ORDER,
  WEEKDAY_OPTIONS,
  type AttendanceSeasonPeriodDto,
  type SeasonSlotConfig,
} from "@/lib/attendanceSeasonShared";

type SlotDraft = SeasonSlotConfig;
type SessionEntry = {
  enabled: boolean;
  weekdays: number[];
  categories: Category[];
  slots: SlotDraft[];
};
type SessionDraft = Record<SessionType, SessionEntry>;
type FormState = {
  id: string | null;
  name: string;
  startDate: string;
  endDate: string;
  /** Fecha efectiva de inicio de entrenamientos ("" = desde el inicio de la vigencia) */
  trainingStartDate: string;
  sessions: SessionDraft;
};

const SESSION_CHOICES: { value: SessionType; label: string; description: string }[] = [
  { value: "TURNO_MANANA", label: "Piscina 1", description: "Primer turno de piscina" },
  { value: "TURNO_TARDE", label: "Piscina 2", description: "Segundo turno de piscina" },
  { value: "PESAS", label: "Pesas", description: "Entrenamiento de gimnasio" },
];

function todayDateOnly() {
  return new Date().toISOString().split("T")[0];
}

function emptyForm(): FormState {
  const today = todayDateOnly();
  return {
    id: null,
    name: "",
    startDate: today,
    endDate: today,
    trainingStartDate: "",
    sessions: {
      TURNO_MANANA: { enabled: true, weekdays: [], categories: [], slots: [] },
      TURNO_TARDE: { enabled: true, weekdays: [], categories: [], slots: [] },
      PESAS: { enabled: true, weekdays: [], categories: [], slots: [] },
    },
  };
}

function formFromPeriod(period: AttendanceSeasonPeriodDto): FormState {
  const form = emptyForm();
  form.id = period.id;
  form.name = period.name;
  form.startDate = period.startDate;
  form.endDate = period.endDate;
  form.trainingStartDate = period.trainingStartDate ?? "";
  for (const choice of SESSION_CHOICES) {
    const session = period.sessions.find((s) => s.sessionType === choice.value);
    form.sessions[choice.value] = {
      enabled: Boolean(session),
      weekdays: session?.weekdays ?? [],
      categories: session?.categories ?? [],
      slots: (session?.slots ?? []).map((slot) => ({ ...slot })),
    };
  }
  return form;
}

function payloadFromForm(form: FormState) {
  return {
    name: form.name,
    startDate: form.startDate,
    endDate: form.endDate,
    trainingStartDate: form.trainingStartDate || null,
    sessions: SESSION_CHOICES.filter((choice) => form.sessions[choice.value].enabled).map(
      (choice) => ({
        sessionType: choice.value,
        weekdays: form.sessions[choice.value].weekdays,
        categories: form.sessions[choice.value].categories,
        slots: form.sessions[choice.value].slots,
        sortOrder: SESSION_SORT_ORDER[choice.value],
      })
    ),
  };
}

function describeCategories(categories: Category[]) {
  if (categories.length === 0) return "Todas las categorías";
  return CATEGORIES.filter((c) => categories.includes(c))
    .map((c) => CATEGORY_LABELS[c])
    .join(", ");
}

function periodSessionLabels(period: AttendanceSeasonPeriodDto) {
  return buildSeasonSessionOptions(period.sessions).map((session) => ({
    ...session,
    weekdayText: describeWeekdays(session.weekdays),
    categoryText: describeCategories(session.categories ?? []),
    slots: period.sessions.find((s) => s.sessionType === session.value)?.slots ?? [],
  }));
}

const ALL_WEEKDAYS = [1, 2, 3, 4, 5, 6, 0];

function newSlot(weekdays: number[]): SlotDraft {
  return {
    weekdays: weekdays.length > 0 ? weekdays : ALL_WEEKDAYS,
    categories: [],
    startTime: "06:00",
    endTime: "07:30",
  };
}

function SlotsEditor({
  slots,
  sessionWeekdays,
  sessionCategories,
  onChange,
}: {
  slots: SlotDraft[];
  sessionWeekdays: number[];
  sessionCategories: Category[];
  onChange: (slots: SlotDraft[]) => void;
}) {
  const availableDays = sessionWeekdays.length > 0 ? sessionWeekdays : ALL_WEEKDAYS;
  const availableCategories = sessionCategories.length > 0 ? sessionCategories : CATEGORIES;

  function patch(index: number, next: Partial<SlotDraft>) {
    onChange(slots.map((slot, i) => (i === index ? { ...slot, ...next } : slot)));
  }
  function toggle<T>(list: T[], value: T): T[] {
    return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
  }

  return (
    <div className="mt-3 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">Horarios por día y categoría</span>
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...slots, newSlot(availableDays)])}>
          + Horario
        </Button>
      </div>
      {slots.length === 0 && (
        <p className="text-xs text-muted-foreground">Sin horario definido.</p>
      )}
      {slots.map((slot, index) => (
        <div key={index} className="space-y-2 rounded-md border bg-muted/30 p-2">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="time"
              className="w-28"
              value={slot.startTime}
              onChange={(e) => patch(index, { startTime: e.target.value })}
            />
            <span className="text-muted-foreground">a</span>
            <Input
              type="time"
              className="w-28"
              value={slot.endTime}
              onChange={(e) => patch(index, { endTime: e.target.value })}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ml-auto"
              onClick={() => onChange(slots.filter((_, i) => i !== index))}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
          <FilterChipGroup label="Días">
            {WEEKDAY_OPTIONS.filter((day) => availableDays.includes(day.value)).map((day) => (
              <FilterChip
                key={day.value}
                active={slot.weekdays.includes(day.value)}
                onClick={() => patch(index, { weekdays: toggle(slot.weekdays, day.value) })}
              >
                {day.short}
              </FilterChip>
            ))}
          </FilterChipGroup>
          <FilterChipGroup label="Categorías">
            <FilterChip
              active={slot.categories.length === 0}
              onClick={() => patch(index, { categories: [] })}
            >
              Todas
            </FilterChip>
            {CATEGORIES.filter((c) => availableCategories.includes(c)).map((category) => (
              <FilterChip
                key={category}
                active={slot.categories.includes(category)}
                onClick={() => patch(index, { categories: toggle(slot.categories, category) })}
              >
                {CATEGORY_LABELS[category]}
              </FilterChip>
            ))}
          </FilterChipGroup>
        </div>
      ))}
    </div>
  );
}

function TemporadaAdminContent() {
  const [periods, setPeriods] = useState<AttendanceSeasonPeriodDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<FormState>(() => emptyForm());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const sortedPeriods = useMemo(
    () => [...periods].sort((a, b) => a.startDate.localeCompare(b.startDate)),
    [periods]
  );

  async function fetchPeriods() {
    setLoading(true);
    const res = await fetch("/api/admin/attendance-season");
    if (res.ok) setPeriods(await res.json());
    setLoading(false);
  }

  useEffect(() => {
    fetchPeriods();
  }, []);

  function openCreate() {
    setForm(emptyForm());
    setError("");
    setDialogOpen(true);
  }

  function openEdit(period: AttendanceSeasonPeriodDto) {
    setForm(formFromPeriod(period));
    setError("");
    setDialogOpen(true);
  }

  function updateSession(
    sessionType: SessionType,
    next: Partial<SessionEntry>
  ) {
    setForm((prev) => ({
      ...prev,
      sessions: {
        ...prev.sessions,
        [sessionType]: { ...prev.sessions[sessionType], ...next },
      },
    }));
  }

  function toggleWeekday(sessionType: SessionType, weekday: number) {
    const current = form.sessions[sessionType].weekdays;
    const next = current.includes(weekday)
      ? current.filter((d) => d !== weekday)
      : [...current, weekday];
    updateSession(sessionType, { weekdays: next });
  }

  function toggleCategory(sessionType: SessionType, category: Category) {
    const current = form.sessions[sessionType].categories;
    const next = current.includes(category)
      ? current.filter((c) => c !== category)
      : [...current, category];
    updateSession(sessionType, { categories: next });
  }

  async function handleSave() {
    setSaving(true);
    setError("");
    const method = form.id ? "PUT" : "POST";
    const url = form.id ? `/api/admin/attendance-season/${form.id}` : "/api/admin/attendance-season";
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payloadFromForm(form)),
    });
    setSaving(false);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError((body as { error?: string }).error ?? "Error al guardar el periodo");
      return;
    }
    setDialogOpen(false);
    fetchPeriods();
  }

  async function handleDelete(period: AttendanceSeasonPeriodDto) {
    if (!confirm(`¿Eliminar el periodo "${period.name}"?`)) return;
    await fetch(`/api/admin/attendance-season/${period.id}`, { method: "DELETE" });
    fetchPeriods();
  }

  return (
    <PageShell>
      <PageHeader
        title="Configurador de temporada"
        description="Define la vigencia de cada temporada, cuándo empiezan los entrenamientos y los turnos, días, categorías y horarios."
        actions={<Button onClick={openCreate}>+ Nuevo periodo</Button>}
      />

      <Card>
        <CardContent className="py-4 text-sm text-muted-foreground">
          Los turnos de piscina se llaman <strong>Piscina 1</strong> y <strong>Piscina 2</strong>.
          Cada turno puede tener horarios de inicio y fin distintos por día y categoría (también las pesas). Cada turno puede asignarse solo a ciertas categorías (por ejemplo,
          mañana y tarde para Sub-14, Sub-16 y Sub-18, y un solo turno para Sub-12 y Open). Sin categorías
          marcadas, el turno aplica a todas. Los reportes pueden elegir estos periodos directamente.
        </CardContent>
      </Card>

      {loading ? (
        <div className="py-12">
          <LoadingState message="Cargando temporada..." />
        </div>
      ) : sortedPeriods.length === 0 ? (
        <EmptyState message="No hay periodos configurados todavía" />
      ) : (
        <div className="grid gap-3">
          {sortedPeriods.map((period) => (
            <Card key={period.id}>
              <CardHeader className="pb-2">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <CalendarRange className="h-4 w-4 text-blue-500" />
                      {period.name}
                    </CardTitle>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Vigencia: {period.startDate} → {period.endDate}
                      {period.trainingStartDate && ` · Entrenamientos desde ${period.trainingStartDate}`}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => openEdit(period)}>
                      <Pencil className="mr-1 h-3.5 w-3.5" />
                      Editar
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => handleDelete(period)}>
                      <Trash2 className="mr-1 h-3.5 w-3.5" />
                      Eliminar
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-2">
                  {periodSessionLabels(period).map((session) => (
                    <Badge key={session.value} variant="secondary" className="gap-1">
                      {session.label}
                      <span className="text-muted-foreground">· {session.weekdayText}</span>
                      {session.value !== "PESAS" && (
                        <span className="text-muted-foreground">· {session.categoryText}</span>
                      )}
                      {session.slots.length > 0 && (
                        <span className="text-muted-foreground">
                          · {Array.from(new Set(session.slots.map((sl) => formatTimeRange(sl.startTime, sl.endTime)))).join(" / ")}
                        </span>
                      )}
                    </Badge>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{form.id ? "Editar periodo" : "Nuevo periodo"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-5 overflow-x-hidden py-2">
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_11rem_11rem]">
              <div className="space-y-1">
                <Label>Nombre</Label>
                <Input
                  value={form.name}
                  placeholder="Ej: Enero-Febrero 2026"
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>Vigencia desde</Label>
                <Input
                  type="date"
                  value={form.startDate}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>Vigencia hasta</Label>
                <Input
                  type="date"
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label>Inicio efectivo de entrenamientos</Label>
              <Input
                type="date"
                className="w-44"
                value={form.trainingStartDate}
                min={form.startDate}
                max={form.endDate}
                onChange={(e) => setForm({ ...form, trainingStartDate: e.target.value })}
              />
              <p className="text-xs text-muted-foreground">
                Opcional. Antes de esta fecha no se ofrecen turnos. Vacío = desde el inicio de la vigencia.
              </p>
            </div>

            <div className="space-y-3">
              {SESSION_CHOICES.map((choice) => {
                const session = form.sessions[choice.value];
                return (
                  <div key={choice.value} className="rounded-lg border p-3">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <label className="flex cursor-pointer items-start gap-2">
                        <input
                          type="checkbox"
                          checked={session.enabled}
                          onChange={(e) => updateSession(choice.value, { enabled: e.target.checked })}
                          className="mt-1"
                        />
                        <span>
                          <span className="block font-medium">{choice.label}</span>
                          <span className="block text-xs text-muted-foreground">
                            {choice.description}
                          </span>
                        </span>
                      </label>
                      <Badge variant="outline" className="w-fit">
                        {describeWeekdays(session.weekdays)}
                      </Badge>
                    </div>
                    {session.enabled && (
                      <FilterChipGroup label="Días" className="mt-3">
                        <FilterChip
                          active={session.weekdays.length === 0}
                          onClick={() => updateSession(choice.value, { weekdays: [] })}
                        >
                          Todos
                        </FilterChip>
                        {WEEKDAY_OPTIONS.map((day) => (
                          <FilterChip
                            key={day.value}
                            active={session.weekdays.includes(day.value)}
                            onClick={() => toggleWeekday(choice.value, day.value)}
                          >
                            {day.short}
                          </FilterChip>
                        ))}
                      </FilterChipGroup>
                    )}
                    {session.enabled && choice.value !== "PESAS" && (
                      <FilterChipGroup label="Categorías" className="mt-3">
                        <FilterChip
                          active={session.categories.length === 0}
                          onClick={() => updateSession(choice.value, { categories: [] })}
                        >
                          Todas
                        </FilterChip>
                        {CATEGORIES.map((category) => (
                          <FilterChip
                            key={category}
                            active={session.categories.includes(category)}
                            onClick={() => toggleCategory(choice.value, category)}
                          >
                            {CATEGORY_LABELS[category]}
                          </FilterChip>
                        ))}
                      </FilterChipGroup>
                    )}
                    {session.enabled && (
                      <SlotsEditor
                        slots={session.slots}
                        sessionWeekdays={session.weekdays}
                        sessionCategories={choice.value === "PESAS" ? [] : session.categories}
                        onChange={(slots) => updateSession(choice.value, { slots })}
                      />
                    )}
                  </div>
                );
              })}
            </div>

            {error && <p className="text-sm text-red-600">{error}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? "Guardando..." : "Guardar periodo"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageShell>
  );
}

export default function TemporadaAdminPage() {
  return (
    <RoleGate allow={canAccessAdminPanel} message="Acceso restringido — solo administración.">
      <TemporadaAdminContent />
    </RoleGate>
  );
}
