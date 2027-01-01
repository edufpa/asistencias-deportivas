import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { limaDateOnly } from "../src/lib/limaDate";

describe("fecha de Lima", () => {
  it("usa la fecha de Lima, no la de UTC", () => {
    // 2027-01-05 03:00 UTC = 2027-01-04 22:00 en Lima
    assert.equal(limaDateOnly(0, new Date("2027-01-05T03:00:00Z")), "2027-01-04");
    assert.equal(limaDateOnly(0, new Date("2027-01-05T13:30:00Z")), "2027-01-05");
  });
  it("ayer a las 08:30 de Lima es el día anterior", () => {
    assert.equal(limaDateOnly(-1, new Date("2027-01-05T13:30:00Z")), "2027-01-04");
    assert.equal(limaDateOnly(-1, new Date("2027-03-01T13:30:00Z")), "2027-02-28");
  });
});
