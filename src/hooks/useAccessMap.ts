"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import type { AccessMap } from "@/lib/accessLevels";

/** Niveles de acceso efectivos del usuario (null mientras carga: no se oculta nada). */
export function useAccessMap(): AccessMap | null {
  const { status } = useSession();
  const [map, setMap] = useState<AccessMap | null>(null);

  useEffect(() => {
    if (status !== "authenticated") return;
    let cancelled = false;
    fetch("/api/me/access")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.access) setMap(data.access as AccessMap);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [status]);

  return map;
}
