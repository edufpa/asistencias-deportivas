import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildSeasonSessionOptions,
  effectiveTrainingStart,
  SESSION_LABELS,
  type SeasonSessionConfig,
} from "../src/lib/attendanceSeasonShared";
import { validateAttendanceSeasonPayload } from "../src/lib/attendanceSeasonShared";

const base = { name: "Verano", startDate: "2027-01-01", endDate: "2027-02-28" };

describe("turnos de piscina", () => {
  it("siempre se llaman Piscina 1 y Piscina 2", () => {
    assert.equal(SESSION_LABELS.TURNO_MANANA, "Piscina 1");
    assert.equal(SESSION_LABELS.TURNO_TARDE, "Piscina 2");
    const one: SeasonSessionConfig[] = [
      { sessionType: "TURNO_TARDE", weekdays: [], categories: [], sortOrder: 2 },
    ];
    assert.equal(buildSeasonSessionOptions(one)[0].label, "Piscina 2");
  });
});

describe("validación de la temporada", () => {
  it("inicio de entrenamientos debe estar dentro de la vigencia", () => {
    const sessions = [{ sessionType: "TURNO_MANANA" }];
    assert.equal(
      validateAttendanceSeasonPayload({ ...base, trainingStartDate: "2027-01-10", sessions }).ok,
      true
    );
    assert.equal(
      validateAttendanceSeasonPayload({ ...base, trainingStartDate: "2026-12-01", sessions }).ok,
      false
    );
    assert.equal(
      validateAttendanceSeasonPayload({ ...base, trainingStartDate: "2027-03-01", sessions }).ok,
      false
    );
  });

  it("sin fecha efectiva, los entrenamientos empiezan con la vigencia", () => {
    assert.equal(
      effectiveTrainingStart({ startDate: "2027-01-01", trainingStartDate: null }),
      "2027-01-01"
    );
    assert.equal(
      effectiveTrainingStart({ startDate: "2027-01-01", trainingStartDate: "2027-01-10" }),
      "2027-01-10"
    );
  });

  it("los periodos existentes (sin slots ni fecha efectiva) siguen siendo válidos", () => {
    const r = validateAttendanceSeasonPayload({
      ...base,
      sessions: [{ sessionType: "TURNO_MANANA" }, { sessionType: "TURNO_TARDE" }],
    });
    assert.ok(r.ok);
    if (r.ok) assert.equal(r.data.trainingStartDate, null);
  });
});
