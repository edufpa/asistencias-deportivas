export type SummaryType = "TURNO_MANANA" | "TURNO_TARDE" | "PESAS";
export const SUMMARY_TYPES: SummaryType[] = ["TURNO_MANANA", "TURNO_TARDE", "PESAS"];
export const SUMMARY_TYPE_LABELS: Record<SummaryType, string> = {
  TURNO_MANANA: "Piscina 1",
  TURNO_TARDE: "Piscina 2",
  PESAS: "Pesas",
};

/** Un registro de asistencia de un jugador. Toda falta (justificada o no) cuenta igual. */
export type SummaryRecord = { date: string; type: SummaryType; attended: boolean };

export type Cell = "y" | "n" | null;

export function pct(attended: number, total: number): number | null {
  return total > 0 ? Math.round((attended / total) * 100) : null;
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Lunes de la semana (YYYY-MM-DD) a la que pertenece la fecha. */
export function mondayOf(date: string): string {
  const day = new Date(`${date}T00:00:00.000Z`).getUTCDay(); // 0 = domingo
  return addDays(date, -((day + 6) % 7));
}

export function countOf(records: SummaryRecord[]) {
  const attended = records.filter((r) => r.attended).length;
  return { attended, absent: records.length - attended, total: records.length };
}

export function inRange(records: SummaryRecord[], from: string, to: string): SummaryRecord[] {
  return records.filter((r) => r.date >= from && r.date <= to);
}

const WEEKDAY_SHORT = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const WEEKDAY_LONG = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
export const weekdayShort = (date: string) => WEEKDAY_SHORT[new Date(`${date}T00:00:00.000Z`).getUTCDay()];
export const weekdayLong = (date: string) => WEEKDAY_LONG[new Date(`${date}T00:00:00.000Z`).getUTCDay()];

export type WeeklyData = {
  from: string; // lunes
  to: string; // domingo
  days: { date: string; label: string }[]; // lun–vie, más sáb/dom si hubo sesiones
  rows: { type: SummaryType; label: string; cells: Cell[]; attended: number; absent: number; pct: number | null }[];
  attended: number;
  absent: number;
  total: number;
  pct: number | null;
  prevPct: number | null;
  absences: { date: string; dayLabel: string; typeLabel: string }[];
  monthPct: number | null;
  monthAttended: number;
  monthTotal: number;
};

/** Resumen de la semana lunes–domingo que contiene `anyDateOfWeek`. */
export function buildWeekly(records: SummaryRecord[], anyDateOfWeek: string): WeeklyData {
  const from = mondayOf(anyDateOfWeek);
  const to = addDays(from, 6);
  const week = inRange(records, from, to);

  const dates = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const hasWeekend = (i: number) => week.some((r) => r.date === dates[i]);
  const shown = dates.filter((_, i) => i < 5 || hasWeekend(i));
  const days = shown.map((date) => ({ date, label: weekdayShort(date) }));

  const rows = SUMMARY_TYPES.map((type) => {
    const ofType = week.filter((r) => r.type === type);
    const cells: Cell[] = shown.map((date) => {
      const rec = ofType.find((r) => r.date === date);
      return rec ? (rec.attended ? "y" : "n") : null;
    });
    const c = countOf(ofType);
    return { type, label: SUMMARY_TYPE_LABELS[type], cells, attended: c.attended, absent: c.absent, pct: pct(c.attended, c.total) };
  });

  const c = countOf(week);
  const prev = countOf(inRange(records, addDays(from, -7), addDays(from, -1)));
  const monthStart = `${to.slice(0, 7)}-01`;
  const month = countOf(inRange(records, monthStart, to));

  const absences = week
    .filter((r) => !r.attended)
    .sort((a, b) => a.date.localeCompare(b.date) || a.type.localeCompare(b.type))
    .map((r) => ({ date: r.date, dayLabel: weekdayLong(r.date), typeLabel: SUMMARY_TYPE_LABELS[r.type] }));

  return {
    from, to, days, rows,
    attended: c.attended, absent: c.absent, total: c.total,
    pct: pct(c.attended, c.total), prevPct: pct(prev.attended, prev.total),
    absences,
    monthPct: pct(month.attended, month.total), monthAttended: month.attended, monthTotal: month.total,
  };
}

export type MonthlyData = {
  month: string; // YYYY-MM
  from: string;
  to: string;
  attended: number;
  absent: number;
  total: number;
  pct: number | null;
  prevPct: number | null;
  byType: { type: SummaryType; label: string; attended: number; absent: number; pct: number | null }[];
  weeks: { label: string; attended: number; total: number; pct: number | null }[];
};

export function monthBounds(month: string): { from: string; to: string } {
  const from = `${month}-01`;
  const next = new Date(`${from}T00:00:00.000Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  next.setUTCDate(0);
  return { from, to: next.toISOString().slice(0, 10) };
}

export function previousMonth(month: string): string {
  const d = new Date(`${month}-01T00:00:00.000Z`);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 7);
}

/** Mes (YYYY-MM) que se resume cuando el cron corre `today` (el día 1 resume el mes anterior). */
export function monthToSummarize(today: string): string {
  return previousMonth(today.slice(0, 7));
}

export function buildMonthly(records: SummaryRecord[], month: string): MonthlyData {
  const { from, to } = monthBounds(month);
  const inMonth = inRange(records, from, to);
  const c = countOf(inMonth);
  const prevB = monthBounds(previousMonth(month));
  const prev = countOf(inRange(records, prevB.from, prevB.to));

  const byType = SUMMARY_TYPES.map((type) => {
    const t = countOf(inMonth.filter((r) => r.type === type));
    return { type, label: SUMMARY_TYPE_LABELS[type], attended: t.attended, absent: t.absent, pct: pct(t.attended, t.total) };
  }).filter((t) => t.attended + t.absent > 0);

  const weeks: MonthlyData["weeks"] = [];
  for (let start = mondayOf(from); start <= to; start = addDays(start, 7)) {
    const w = countOf(inRange(inMonth, start, addDays(start, 6)));
    if (w.total === 0) continue;
    const shownFrom = start < from ? from : start;
    const end = addDays(start, 6);
    const shownTo = end > to ? to : end;
    weeks.push({
      label: `${Number(shownFrom.slice(8))}–${Number(shownTo.slice(8))}`,
      attended: w.attended, total: w.total, pct: pct(w.attended, w.total),
    });
  }

  return {
    month, from, to,
    attended: c.attended, absent: c.absent, total: c.total,
    pct: pct(c.attended, c.total), prevPct: pct(prev.attended, prev.total),
    byType, weeks,
  };
}

export type SessionInfo = { date: string; type: SummaryType; category: string | null; genders: string[] };

/**
 * Agrega como falta cada sesión de la categoría del jugador en la que no figura, siempre que
 * en esa sesión se haya registrado a alguien de su mismo género. Así quien no asistió ni
 * quedó registrado también aparece con sus faltas.
 */
export function withInferredAbsences(
  actual: SummaryRecord[],
  player: { category: string; gender: string },
  sessions: SessionInfo[]
): SummaryRecord[] {
  const seen = new Set(actual.map((r) => `${r.date}|${r.type}`));
  const extra: SummaryRecord[] = [];
  for (const session of sessions) {
    if (session.category !== player.category) continue;
    if (seen.has(`${session.date}|${session.type}`)) continue;
    if (!session.genders.includes(player.gender)) continue;
    extra.push({ date: session.date, type: session.type, attended: false });
  }
  return [...actual, ...extra];
}

export type TestEvaluationRow = {
  testId: string;
  testName: string;
  unit: string;
  higherIsBetter: boolean;
  date: string;
  value: number;
};

export type TestEvolution = {
  testName: string;
  unit: string;
  current: number;
  currentDate: string;
  previous: number | null;
  /** Variación (current - previous); null si es la primera medición. */
  change: number | null;
  /** true = mejoró, false = empeoró, null = igual o sin comparación. */
  improved: boolean | null;
};

/**
 * Tests medidos en el mes: última medición del mes frente a la anterior (del mes o previa).
 * Si un test no se midió en el mes, no aparece.
 */
export function buildTestEvolution(evals: TestEvaluationRow[], month: string): TestEvolution[] {
  const { from, to } = monthBounds(month);
  const byTest = new Map<string, TestEvaluationRow[]>();
  for (const e of evals) {
    if (e.date > to) continue;
    (byTest.get(e.testId) ?? byTest.set(e.testId, []).get(e.testId)!).push(e);
  }
  const out: TestEvolution[] = [];
  for (const list of byTest.values()) {
    const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
    const inMonth = sorted.filter((e) => e.date >= from);
    if (inMonth.length === 0) continue;
    const current = inMonth[inMonth.length - 1];
    const before = sorted.filter((e) => e !== current && e.date <= current.date);
    const previous = before.length ? before[before.length - 1] : null;
    const change = previous ? Math.round((current.value - previous.value) * 100) / 100 : null;
    out.push({
      testName: current.testName,
      unit: current.unit,
      current: current.value,
      currentDate: current.date,
      previous: previous ? previous.value : null,
      change,
      improved: change === null || change === 0 ? null : (change > 0) === current.higherIsBetter,
    });
  }
  return out.sort((a, b) => a.testName.localeCompare(b.testName));
}
