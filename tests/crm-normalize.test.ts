import { describe, expect, it } from "vitest";
import { normalizeCompanyName, normalizeDomain, normalizeEmail, normalizePhone, normalizeWebsite } from "@/lib/crm/normalize";

describe("normalizeEmail", () => {
  it("lower-cases and trims", () => expect(normalizeEmail("  Sara@AlNoor.QA ")).toBe("sara@alnoor.qa"));
  it("rejects invalid", () => {
    expect(normalizeEmail("not-an-email")).toBeNull();
    expect(normalizeEmail("")).toBeNull();
    expect(normalizeEmail(null)).toBeNull();
  });
});

describe("normalizeDomain / normalizeWebsite", () => {
  it("strips scheme, www, path and port", () => {
    expect(normalizeDomain("https://www.Example.qa/contact?x=1")).toBe("example.qa");
    expect(normalizeDomain("example.com.qa:8080")).toBe("example.com.qa");
    expect(normalizeDomain("http://shop.example.ae")).toBe("shop.example.ae");
  });
  it("rejects non-domains", () => {
    expect(normalizeDomain("hello world")).toBeNull();
    expect(normalizeDomain("localhost")).toBeNull();
  });
  it("adds https to bare domains", () => {
    expect(normalizeWebsite("example.qa")).toBe("https://example.qa");
    expect(normalizeWebsite("http://example.qa/x")).toBe("http://example.qa/x");
    expect(normalizeWebsite("nope")).toBeNull();
  });
});

describe("normalizePhone", () => {
  it("handles international formats", () => {
    expect(normalizePhone("+974 5006 3073")).toBe("97450063073");
    expect(normalizePhone("00974 50063073")).toBe("97450063073");
    expect(normalizePhone("+971 50 123 4567")).toBe("971501234567");
  });
  it("adds the country code for local numbers", () => {
    expect(normalizePhone("5006 3073")).toBe("97450063073"); // Qatar default
    expect(normalizePhone("050 123 4567", "United Arab Emirates")).toBe("971501234567");
    expect(normalizePhone("0501234567", "Saudi Arabia")).toBe("966501234567");
    expect(normalizePhone("9999 1234", "Kuwait")).toBe("96599991234");
  });
  it("keeps numbers already including a GCC code", () => {
    expect(normalizePhone("97450063073")).toBe("97450063073");
  });
  it("rejects junk", () => {
    expect(normalizePhone("123")).toBeNull();
    expect(normalizePhone("")).toBeNull();
    expect(normalizePhone("abc")).toBeNull();
  });
});

describe("normalizeCompanyName", () => {
  it("removes legal suffixes and punctuation", () => {
    expect(normalizeCompanyName("Al Noor Trading W.L.L.")).toBe("al noor");
    expect(normalizeCompanyName("Gulf Tech LLC")).toBe("gulf tech");
    expect(normalizeCompanyName("Blue-Sky Co.")).toBe("blue sky");
  });
  it("keeps Arabic names", () => expect(normalizeCompanyName("مطعم النخيل")).toBe("مطعم النخيل"));
  it("returns null for empty", () => expect(normalizeCompanyName("  ")).toBeNull());
});
