import { describe, it } from "node:test";
import assert from "node:assert";
import {
  buildSeasonSessionOptions,
  fallbackSeasonSessionOptions,
  sessionAppliesToCategory,
  type SeasonSessionConfig,
} from "../src/lib/attendanceSeasonShared";

// Verano: Sub-14/16/18 entrenan mañana y tarde; Sub-12 y Open solo tarde.
const verano: SeasonSessionConfig[] = [
  { sessionType: "TURNO_MANANA", weekdays: [], categories: ["SUB14", "SUB16", "SUB18"], slots: [], sortOrder: 1 },
  { sessionType: "TURNO_TARDE", weekdays: [], categories: [], slots: [], sortOrder: 2 },
];

function optionsFor(category: Parameters<typeof sessionAppliesToCategory>[1]) {
  return buildSeasonSessionOptions(verano.filter((s) => sessionAppliesToCategory(s, category)));
}

describe("turnos por categoría", () => {
  it("un turno sin categorías aplica a todas", () => {
    assert.strictEqual(sessionAppliesToCategory({ categories: [] }, "SUB12"), true);
    assert.strictEqual(sessionAppliesToCategory({}, "OPEN"), true);
  });

  it("un turno con categorías solo aplica a esas", () => {
    const s = { categories: ["SUB14", "SUB16"] as ("SUB14" | "SUB16")[] };
    assert.strictEqual(sessionAppliesToCategory(s, "SUB14"), true);
    assert.strictEqual(sessionAppliesToCategory(s, "SUB12"), false);
  });

  it("Sub-14, 16 y 18 ven mañana y tarde (Piscina 1 y Piscina 2)", () => {
    for (const cat of ["SUB14", "SUB16", "SUB18"] as const) {
      assert.deepStrictEqual(optionsFor(cat).map((o) => o.label), ["Piscina 1", "Piscina 2"]);
    }
  });

  it("Sub-12 y Open ven un solo turno (Piscina 2)", () => {
    for (const cat of ["SUB12", "OPEN"] as const) {
      const opts = optionsFor(cat);
      assert.deepStrictEqual(opts.map((o) => o.label), ["Piscina 2"]);
      assert.strictEqual(opts[0].value, "TURNO_TARDE");
    }
  });

  it("una categoría sin ningún turno asignado queda sin opciones", () => {
    const soloMayores = verano.filter((s) => s.sessionType === "TURNO_MANANA");
    const opts = buildSeasonSessionOptions(soloMayores.filter((s) => sessionAppliesToCategory(s, "SUB12")));
    assert.deepStrictEqual(opts, []);
  });

  it("sin periodo configurado todo sigue igual que antes", () => {
    assert.strictEqual(fallbackSeasonSessionOptions(true).length, 3);
  });
});
