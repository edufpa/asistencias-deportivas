import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildMonthly,
  buildWeekly,
  mondayOf,
  monthToSummarize,
  type SummaryRecord,
} from "../src/lib/parentSummaryData";
import { renderMonthlyEmail, renderWeeklyEmail } from "../src/lib/parentSummaryEmail";

const rec = (date: string, type: SummaryRecord["type"], attended = true): SummaryRecord => ({ date, type, attended });

// Semana lun 11 – dom 17 de enero de 2027
const week = [
  ...["11", "12", "13", "14", "15"].flatMap((d) => [
    rec(`2027-01-${d}`, "TURNO_MANANA"),
    rec(`2027-01-${d}`, "TURNO_TARDE", !(d === "13")),
    rec(`2027-01-${d}`, "PESAS", !(d === "12" || d === "15")),
  ]),
];

describe("semana", () => {
  it("el domingo resume su propia semana (lunes a domingo)", () => {
    assert.equal(mondayOf("2027-01-17"), "2027-01-11");
    assert.equal(mondayOf("2027-01-11"), "2027-01-11");
  });

  it("cuenta asistidos / registrados; toda falta cuenta igual", () => {
    const w = buildWeekly(week, "2027-01-17");
    assert.equal(w.total, 15);
    assert.equal(w.attended, 12);
    assert.equal(w.absent, 3);
    assert.equal(w.pct, 80);
    assert.deepEqual(w.days.map((d) => d.label), ["Lun", "Mar", "Mié", "Jue", "Vie"]);
    assert.equal(w.absences.length, 3);
  });

  it("compara con la semana anterior", () => {
    const prev = [rec("2027-01-04", "TURNO_MANANA"), rec("2027-01-05", "TURNO_MANANA", false)];
    assert.equal(buildWeekly([...week, ...prev], "2027-01-17").prevPct, 50);
  });

  it("sin registros no hay porcentaje", () => {
    const w = buildWeekly([], "2027-01-17");
    assert.equal(w.total, 0);
    assert.equal(w.pct, null);
  });

  it("el sábado solo aparece si hubo sesión", () => {
    assert.equal(buildWeekly(week, "2027-01-17").days.length, 5);
    const withSat = buildWeekly([...week, rec("2027-01-16", "PESAS")], "2027-01-17");
    assert.deepEqual(withSat.days.map((d) => d.label).slice(-1), ["Sáb"]);
  });
});

describe("mes", () => {
  it("el día 1 resume el mes anterior", () => {
    assert.equal(monthToSummarize("2027-02-01"), "2027-01");
    assert.equal(monthToSummarize("2027-01-01"), "2026-12");
  });

  it("porcentaje del mes, por tipo y por semana", () => {
    const m = buildMonthly(week, "2027-01");
    assert.equal(m.pct, 80);
    assert.deepEqual(m.byType.map((t) => t.label), ["Piscina 1", "Piscina 2", "Pesas"]);
    assert.equal(m.weeks.length, 1);
    assert.equal(m.weeks[0].total, 15);
  });

  it("compara con el mes anterior", () => {
    const dec = [rec("2026-12-10", "PESAS"), rec("2026-12-11", "PESAS", false)];
    assert.equal(buildMonthly([...week, ...dec], "2027-01").prevPct, 50);
  });
});

describe("correo", () => {
  const child = { name: "Mateo Ejemplo", categoryLabel: "Sub 14" };
  it("semanal incluye porcentaje, faltas y escapa el nombre", () => {
    const { html, subject } = renderWeeklyEmail({
      parentName: "Carolina",
      child: { ...child, name: "<b>Mateo</b>" },
      data: buildWeekly(week, "2027-01-17"),
      appUrl: "https://x.test",
    });
    assert.match(subject, /80% de asistencia/);
    assert.match(html, /80%/);
    assert.match(html, /Faltas de la semana/);
    assert.ok(!html.includes("<b>Mateo</b>"));
    assert.ok(!/justific/i.test(html));
  });
  it("mensual incluye detalle y semana por semana", () => {
    const { html } = renderMonthlyEmail({ parentName: "Carolina", child, data: buildMonthly(week, "2027-01"), appUrl: "https://x.test" });
    assert.match(html, /Semana por semana/);
    assert.match(html, /enero de 2027/i);
  });
});
