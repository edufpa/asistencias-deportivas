import { describe, it } from "node:test";
import assert from "node:assert";
import {
  canAccessDashboard,
  canAccessInformes,
  canAccessPartidos,
  canAccessPesasAttendancePage,
  canAccessPlayersList,
  canAccessTorneos,
  canEditAttendance,
  defaultHomePath,
  navLinksForRole,
  normalizeRole,
  usesPesasAttendanceDedicatedUx,
} from "../src/lib/permissions";

describe("perfil Preparador físico", () => {
  const role = "PREPARADOR_FISICO" as const;
  const email = "preparador@example.com";

  it("se reconoce como rol propio", () => {
    assert.strictEqual(normalizeRole("PREPARADOR_FISICO"), "PREPARADOR_FISICO");
  });

  it("solo ve la pantalla de pesas en el menú", () => {
    assert.deepStrictEqual(navLinksForRole(role, email), [
      { href: "/asistencias/pesas", label: "Asistencia Pesas" },
    ]);
  });

  it("entra directo a pesas", () => {
    assert.strictEqual(defaultHomePath(role, email), "/asistencias/pesas");
    assert.strictEqual(usesPesasAttendanceDedicatedUx(email, role), true);
  });

  it("puede abrir y editar la asistencia de pesas", () => {
    assert.strictEqual(canAccessPesasAttendancePage(role, email), true);
    assert.strictEqual(canEditAttendance(role, email), true);
  });

  it("no accede al resto de secciones", () => {
    assert.strictEqual(canAccessDashboard(role), false);
    assert.strictEqual(canAccessPlayersList(role), false);
    assert.strictEqual(canAccessTorneos(role), false);
    assert.strictEqual(canAccessInformes(role), false);
    assert.strictEqual(canAccessPartidos(role), false);
  });

  it("el entrenador normal conserva su menú y gana el enlace a pesas", () => {
    const links = navLinksForRole("COACH", email).map((l) => l.href);
    assert.ok(links.includes("/asistencias/pesas"));
    assert.ok(links.includes("/dashboard"));
  });
});
