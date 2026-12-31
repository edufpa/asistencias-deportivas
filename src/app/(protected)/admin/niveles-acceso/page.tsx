"use client";

import { useEffect, useState } from "react";
import { RoleGate } from "@/components/RoleGate";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { LoadingState, PageHeader, PageShell } from "@/components/layout";
import {
  ACCESS_LEVELS,
  ACCESS_LEVEL_LABELS,
  type AccessLevel,
  type AccessResource,
} from "@/lib/accessLevels";
import { ROLE_LABELS, type AppRole } from "@/lib/permissions";

type MatrixRow = {
  role: AppRole;
  levels: Record<AccessResource, { level: AccessLevel; default: AccessLevel }>;
};
type Data = { resources: { id: AccessResource; label: string }[]; matrix: MatrixRow[] };

function NivelesContent() {
  const [data, setData] = useState<Data | null>(null);
  const [pending, setPending] = useState<Record<string, AccessLevel>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function load() {
    const res = await fetch("/api/admin/access-levels");
    if (res.ok) setData(await res.json());
    setPending({});
  }

  useEffect(() => {
    load();
  }, []);

  const key = (role: AppRole, resource: AccessResource) => `${role}:${resource}`;

  async function save() {
    setSaving(true);
    setMessage("");
    const changes = Object.entries(pending).map(([k, level]) => {
      const [role, resource] = k.split(":");
      return { role, resource, level };
    });
    const res = await fetch("/api/admin/access-levels", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ changes }),
    });
    setSaving(false);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setMessage((body as { error?: string }).error ?? "No se pudo guardar");
      return;
    }
    setMessage("Cambios guardados");
    await load();
  }

  async function resetAll() {
    if (!confirm("¿Volver todos los perfiles a los valores por defecto?")) return;
    await fetch("/api/admin/access-levels", { method: "DELETE" });
    setMessage("Valores por defecto restaurados");
    await load();
  }

  return (
    <PageShell>
      <PageHeader
        title="Niveles de acceso"
        description="Define qué puede ver y editar cada perfil. Owner siempre tiene todo; Jugador y Preparador físico tienen un acceso fijo."
        actions={<Button variant="outline" onClick={resetAll}>Restaurar valores por defecto</Button>}
      />
      {!data ? (
        <div className="py-12">
          <LoadingState message="Cargando niveles..." />
        </div>
      ) : (
        <Card>
          <CardContent className="overflow-x-auto py-4">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b text-left">
                  <th className="py-2 pr-3 font-medium">Sección</th>
                  {data.matrix.map((row) => (
                    <th key={row.role} className="px-2 py-2 font-medium">
                      {ROLE_LABELS[row.role]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.resources.map((resource) => (
                  <tr key={resource.id} className="border-b last:border-0">
                    <td className="py-2 pr-3 font-medium">{resource.label}</td>
                    {data.matrix.map((row) => {
                      const cell = row.levels[resource.id];
                      const value = pending[key(row.role, resource.id)] ?? cell.level;
                      const locked = row.role === "SUPER_ADMIN" && resource.id === "admin";
                      return (
                        <td key={row.role} className="px-2 py-2">
                          <select
                            value={value}
                            disabled={locked}
                            onChange={(e) =>
                              setPending((prev) => ({
                                ...prev,
                                [key(row.role, resource.id)]: e.target.value as AccessLevel,
                              }))
                            }
                            className={`w-full rounded-md border bg-background px-2 py-1 ${
                              value !== cell.default ? "border-blue-400" : ""
                            }`}
                          >
                            {ACCESS_LEVELS.map((level) => (
                              <option key={level} value={level}>
                                {ACCESS_LEVEL_LABELS[level]}
                              </option>
                            ))}
                          </select>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-4 flex items-center gap-3">
              <Button onClick={save} disabled={saving || Object.keys(pending).length === 0}>
                {saving ? "Guardando..." : "Guardar cambios"}
              </Button>
              {message && <span className="text-sm text-muted-foreground">{message}</span>}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Borde azul = distinto del valor por defecto. Los cambios aplican en pocos segundos.
              El Super Admin siempre conserva Administración.
            </p>
          </CardContent>
        </Card>
      )}
    </PageShell>
  );
}

export default function NivelesAccesoPage() {
  return (
    <RoleGate allow={(role) => role === "OWNER"} message="Acceso restringido — solo el Owner.">
      <NivelesContent />
    </RoleGate>
  );
}
