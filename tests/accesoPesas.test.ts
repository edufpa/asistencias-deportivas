import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canAccessPesasAttendancePage, navLinksForRole } from "../src/lib/permissions";

describe("acceso a asistencia de pesas", () => {
  it("Owner y Super Admin entran y lo ven en el menú", () => {
    for (const role of ["OWNER", "SUPER_ADMIN"] as const) {
      assert.equal(canAccessPesasAttendancePage(role, "otro@correo.com"), true);
      assert.ok(navLinksForRole(role, "otro@correo.com").some((l) => l.href === "/asistencias/pesas"));
    }
  });
  it("Entrenador y Preparador físico siguen entrando; el jugador no", () => {
    assert.equal(canAccessPesasAttendancePage("COACH"), true);
    assert.equal(canAccessPesasAttendancePage("PREPARADOR_FISICO"), true);
    assert.equal(canAccessPesasAttendancePage("PARENT"), false);
    assert.equal(canAccessPesasAttendancePage("COMISION", "x@y.com"), false);
  });
});
