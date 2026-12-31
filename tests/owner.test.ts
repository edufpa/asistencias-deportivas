import { describe, it } from "node:test";
import assert from "node:assert";
import {
  canAccessAdminPanel,
  canAssignRole,
  canCreateCoachReport,
  canManageUsers,
  normalizeRole,
  ROLE_LABELS,
} from "../src/lib/permissions";

describe("perfil Owner", () => {
  it("se reconoce y tiene etiqueta", () => {
    assert.strictEqual(normalizeRole("OWNER"), "OWNER");
    assert.strictEqual(ROLE_LABELS.OWNER, "Owner");
  });

  it("tiene al menos el poder de un Super Admin", () => {
    assert.strictEqual(canManageUsers("OWNER"), true);
    assert.strictEqual(canAccessAdminPanel("OWNER"), true);
    assert.strictEqual(canCreateCoachReport("OWNER"), true);
  });

  it("solo el Owner gestiona Super Admin y Owner", () => {
    assert.strictEqual(canAssignRole("OWNER", "SUPER_ADMIN"), true);
    assert.strictEqual(canAssignRole("OWNER", "OWNER"), true);
    assert.strictEqual(canAssignRole("SUPER_ADMIN", "SUPER_ADMIN"), false);
    assert.strictEqual(canAssignRole("SUPER_ADMIN", "OWNER"), false);
    assert.strictEqual(canAssignRole("COMISION", "SUPER_ADMIN"), false);
    assert.strictEqual(canAssignRole("COMISION", "OWNER"), false);
  });

  it("el Super Admin sigue gestionando al resto", () => {
    for (const r of ["COMISION", "DELEGADO", "COACH", "PREPARADOR_FISICO", "PARENT"] as const) {
      assert.strictEqual(canAssignRole("SUPER_ADMIN", r), true);
    }
  });
});
