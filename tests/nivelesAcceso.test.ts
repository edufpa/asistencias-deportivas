import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  apiRequestAllowed,
  defaultAccessLevel,
  firstAllowedPath,
  isNavLinkAllowed,
  resolveAccessLevel,
  resolveAccessMap,
  resourceForPage,
  apiResourceForPath,
} from "../src/lib/accessLevels";

describe("niveles de acceso", () => {
  it("sin cambios guardados todo queda como hoy", () => {
    assert.equal(defaultAccessLevel("COACH", "asistencia_pesas"), "EDIT");
    assert.equal(defaultAccessLevel("COACH", "admin"), "NONE");
    assert.equal(defaultAccessLevel("COMISION", "admin"), "EDIT");
    assert.equal(defaultAccessLevel("COMISION", "asistencia_pesas"), "NONE");
    assert.equal(defaultAccessLevel("COMISION", "asistencia_pesas", "site.eduardo@gmail.com"), "EDIT");
  });

  it("Owner siempre tiene todo, aunque haya cambios", () => {
    const map = resolveAccessMap("OWNER", { COACH: { dashboard: "NONE" } });
    assert.ok(Object.values(map).every((l) => l === "EDIT"));
  });

  it("un cambio guardado reemplaza el valor por defecto", () => {
    const o = { COACH: { reportes: "NONE" as const, admin: "VIEW" as const } };
    assert.equal(resolveAccessLevel("COACH", "reportes", o), "NONE");
    assert.equal(resolveAccessLevel("COACH", "admin", o), "VIEW");
    assert.equal(resolveAccessLevel("COACH", "tests", o), "EDIT");
  });

  it("Super Admin no puede perder Administración", () => {
    assert.equal(resolveAccessLevel("SUPER_ADMIN", "admin", { SUPER_ADMIN: { admin: "NONE" } }), "EDIT");
  });

  it("Jugador y Preparador físico ignoran cambios", () => {
    assert.equal(resolveAccessLevel("PARENT", "dashboard", { PARENT: { dashboard: "EDIT" } }), "NONE");
  });

  it("páginas y APIs se asocian a su sección (la más específica gana)", () => {
    assert.equal(resourceForPage("/asistencias/pesas"), "asistencia_pesas");
    assert.equal(resourceForPage("/asistencias"), "asistencia_piscina");
    assert.equal(resourceForPage("/reportes/partidos"), "partidos");
    assert.equal(resourceForPage("/reportes"), "reportes");
    assert.equal(resourceForPage("/cuenta"), null);
    assert.equal(apiResourceForPath("/api/admin/attendance-season")?.id, "admin");
    assert.equal(apiResourceForPath("/api/asistencias/sessions"), null);
  });

  it("Solo ver bloquea escrituras; Sin acceso bloquea todo salvo lecturas compartidas", () => {
    assert.equal(apiRequestAllowed("VIEW", "GET", false), true);
    assert.equal(apiRequestAllowed("VIEW", "POST", false), false);
    assert.equal(apiRequestAllowed("NONE", "GET", false), false);
    assert.equal(apiRequestAllowed("NONE", "GET", true), true);
    assert.equal(apiRequestAllowed("NONE", "DELETE", true), false);
    assert.equal(apiRequestAllowed("EDIT", "PUT", false), true);
  });

  it("el menú oculta lo que no se puede ver y redirige a algo permitido", () => {
    const map = resolveAccessMap("COACH", { COACH: { dashboard: "NONE" } });
    assert.equal(isNavLinkAllowed("/dashboard", map), false);
    assert.equal(isNavLinkAllowed("/players", map), true);
    assert.equal(isNavLinkAllowed("/dashboard", null), true);
    assert.equal(firstAllowedPath(map), "/asistencias");
  });
});
