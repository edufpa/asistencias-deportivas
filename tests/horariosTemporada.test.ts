import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildSeasonSessionOptions,
  effectiveTrainingStart,
  resolveSlot,
  SESSION_LABELS,
  type SeasonSessionConfig,
} from "../src/lib/attendanceSeasonShared";
import { validateAttendanceSeasonPayload } from "../src/lib/attendanceSeasonShared";
import { getPlayerCategory, getConvocatoriaEligibleCategories } from "../src/lib/player";

const base = { name: "Verano", startDate: "2027-01-01", endDate: "2027-02-28" };

describe("turnos de piscina", () => {
  it("siempre se llaman Piscina 1 y Piscina 2", () => {
    assert.equal(SESSION_LABELS.TURNO_MANANA, "Piscina 1");
    assert.equal(SESSION_LABELS.TURNO_TARDE, "Piscina 2");
    const one: SeasonSessionConfig[] = [
      { sessionType: "TURNO_TARDE", weekdays: [], categories: [], slots: [], sortOrder: 2 },
    ];
    assert.equal(buildSeasonSessionOptions(one)[0].label, "Piscina 2");
  });
});

describe("horarios por día y categoría", () => {
  const slots = [
    { weekdays: [1, 3], categories: [], startTime: "06:00", endTime: "07:30" },
    { weekdays: [1], categories: ["SUB16" as const], startTime: "07:00", endTime: "08:30" },
  ];

  it("el horario de una categoría tiene prioridad sobre el de todas", () => {
    assert.equal(resolveSlot(slots, 1, "SUB16")?.startTime, "07:00");
    assert.equal(resolveSlot(slots, 1, "SUB14")?.startTime, "06:00");
    assert.equal(resolveSlot(slots, 3, "SUB16")?.startTime, "06:00");
    assert.equal(resolveSlot(slots, 2, "SUB16"), null);
  });

  it("las opciones traen el horario del día consultado", () => {
    const sessions: SeasonSessionConfig[] = [
      { sessionType: "PESAS", weekdays: [], categories: [], slots, sortOrder: 3 },
    ];
    const [opt] = buildSeasonSessionOptions(sessions, { weekday: 1, category: "SUB16" });
    assert.equal(opt.startTime, "07:00");
    assert.equal(opt.endTime, "08:30");
  });
});

describe("validación del payload", () => {
  const ok = (extra: object) =>
    validateAttendanceSeasonPayload({
      ...base,
      sessions: [{ sessionType: "TURNO_MANANA", ...extra }],
    });

  it("acepta horarios válidos y normaliza", () => {
    const r = ok({ slots: [{ weekdays: [1, 2], startTime: "06:00", endTime: "07:30" }] });
    assert.ok(r.ok);
    if (r.ok) assert.deepEqual(r.data.sessions[0].slots[0].weekdays, [1, 2]);
  });

  it("rechaza hora de fin anterior o formato inválido", () => {
    assert.equal(ok({ slots: [{ startTime: "08:00", endTime: "07:00" }] }).ok, false);
    assert.equal(ok({ slots: [{ startTime: "8:00", endTime: "9:00" }] }).ok, false);
  });

  it("rechaza dos horarios que se pisan en día y categoría", () => {
    const r = ok({
      slots: [
        { weekdays: [1], startTime: "06:00", endTime: "07:00" },
        { weekdays: [1, 2], startTime: "07:00", endTime: "08:00" },
      ],
    });
    assert.equal(r.ok, false);
  });

  it("rechaza un horario en un día fuera del turno", () => {
    assert.equal(
      ok({ weekdays: [1], slots: [{ weekdays: [2], startTime: "06:00", endTime: "07:00" }] }).ok,
      false
    );
  });

  it("pesas admite horarios por categoría y día", () => {
    const r = validateAttendanceSeasonPayload({
      ...base,
      sessions: [
        {
          sessionType: "PESAS",
          slots: [
            { weekdays: [2], categories: ["SUB15"], startTime: "17:00", endTime: "18:00" },
            { weekdays: [2], categories: ["SUB18"], startTime: "18:00", endTime: "19:00" },
          ],
        },
      ],
    });
    assert.ok(r.ok);
  });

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

describe("categoría Sub 15 preserva el historial", () => {
  it("antes de 2027 la clasificación es la histórica (15 años = Sub 16)", () => {
    assert.equal(getPlayerCategory(2011, 2026), "SUB16");
    assert.equal(getPlayerCategory(2012, 2026), "SUB14");
  });

  it("desde 2027 los de 15 años son Sub 15", () => {
    assert.equal(getPlayerCategory(2012, 2027), "SUB15");
    assert.equal(getPlayerCategory(2011, 2027), "SUB16");
    assert.equal(getPlayerCategory(2013, 2027), "SUB14");
  });

  it("una convocatoria Sub 16 convoca también a Sub 15; quienes eran elegibles siguen siéndolo", () => {
    assert.deepEqual(getConvocatoriaEligibleCategories("SUB16").sort(), ["SUB12", "SUB14", "SUB15", "SUB16"].sort());
    assert.deepEqual(getConvocatoriaEligibleCategories("SUB18").sort(), ["SUB14", "SUB15", "SUB16", "SUB18"].sort());
  });
});
