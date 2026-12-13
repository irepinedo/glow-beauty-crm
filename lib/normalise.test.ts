import { describe, it } from "node:test";
import assert from "node:assert/strict";
const expect = (v: unknown) => ({ toBe: (e: unknown) => assert.equal(v, e), toBeNull: () => assert.equal(v, null) });
import {
  normAmount, normCard, normConsent, normDate, normEmail, normName, normPhone, firstNameKey,
} from "./normalise";

describe("normEmail", () => {
  it("trims and lowercases", () => {
    expect(normEmail("  Lucia.Ruiz@Mail.TEST ")).toBe("lucia.ruiz@mail.test");
  });
  it("strips a +tag but keeps dots", () => {
    expect(normEmail("ana.vidal+glow@correo.test")).toBe("ana.vidal@correo.test");
  });
  it("returns null for unusable values instead of guessing", () => {
    expect(normEmail("")).toBeNull();
    expect(normEmail("marta@correo")).toBeNull();      // no TLD
    expect(normEmail("pau@@mail.test")).toBeNull();     // double @
    expect(normEmail("no tiene")).toBeNull();
    expect(normEmail(null)).toBeNull();
  });
});

describe("normPhone", () => {
  it("accepts every Spanish format we receive", () => {
    for (const v of ["612345678", "612 345 678", "612-345-678", "+34 612 345 678", "0034612345678", "(+34) 612 34 56 78", "34612345678"]) {
      expect(normPhone(v)).toBe("+34612345678");
    }
  });
  it("rejects short, long, foreign or texty values", () => {
    expect(normPhone("61234567")).toBeNull();
    expect(normPhone("6123456789")).toBeNull();
    expect(normPhone("512345678")).toBeNull();
    expect(normPhone("+33 6 12 34 56 78")).toBeNull();
    expect(normPhone("llamar tarde")).toBeNull();
    expect(normPhone("")).toBeNull();
  });
});

describe("normName", () => {
  it("lowercases, strips accents and collapses spaces", () => {
    expect(normName("  MARÍA   LÓPEZ ")).toBe("maria lopez");
    expect(normName("María López")).toBe("maria lopez");
    expect(normName("Begoña Ibáñez")).toBe("begona ibanez");
  });
  it("refuses a phone typed into the name field", () => {
    expect(normName("612 345 678")).toBeNull();
    expect(normName("Ana 2")).toBeNull();
  });
  it("first name key", () => {
    expect(firstNameKey("José Luis Pérez")).toBe("jose");
    expect(firstNameKey("")).toBeNull();
  });
});

describe("normDate", () => {
  it("parses both formats to one representation", () => {
    expect(normDate("05/03/2025")).toBe("2025-03-05T00:00:00");
    expect(normDate("5/3/2025 18:42")).toBe("2025-03-05T18:42:00");
    expect(normDate("2025-03-05")).toBe("2025-03-05T00:00:00");
    expect(normDate("2025-03-05T18:42:10")).toBe("2025-03-05T18:42:00");
  });
  it("refuses impossible or ambiguous dates instead of rolling them over", () => {
    expect(normDate("31/02/2025")).toBeNull();
    expect(normDate("2025-13-01")).toBeNull();
    expect(normDate("03-05-2025")).toBeNull();
    expect(normDate("ayer")).toBeNull();
  });
});

describe("normAmount", () => {
  it("accepts dot and comma decimals", () => {
    expect(normAmount("24.95")).toBe(24.95);
    expect(normAmount("24,95")).toBe(24.95);
    expect(normAmount("24,95 €")).toBe(24.95);
    expect(normAmount("30")).toBe(30);
  });
  it("refuses ambiguous values", () => {
    expect(normAmount("1.024,95")).toBeNull();
    expect(normAmount("abc")).toBeNull();
    expect(normAmount("")).toBeNull();
  });
});

describe("normCard and normConsent", () => {
  it("card", () => {
    expect(normCard(" gb004211 ")).toBe("GB004211");
    expect(normCard("GB04211")).toBeNull();
    expect(normCard("")).toBeNull();
  });
  it("consent: empty is unknown, never false", () => {
    expect(normConsent("S")).toBe(true);
    expect(normConsent("opt_in")).toBe(true);
    expect(normConsent("N")).toBe(false);
    expect(normConsent("opt_out")).toBe(false);
    expect(normConsent("")).toBeNull();
  });
});
