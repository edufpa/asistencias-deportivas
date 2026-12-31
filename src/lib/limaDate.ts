const LIMA_TZ = "America/Lima";

/** Fecha (YYYY-MM-DD) en Lima, desplazada `offsetDays` días. */
export function limaDateOnly(offsetDays = 0, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: LIMA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const base = new Date(`${parts}T00:00:00.000Z`);
  base.setUTCDate(base.getUTCDate() + offsetDays);
  return base.toISOString().slice(0, 10);
}
