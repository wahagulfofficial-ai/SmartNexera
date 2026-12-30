import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanTitle, exportsFor, family, SUPPORTED } from "@/lib/docmaster/formats";
import { getDmDictionary } from "@/lib/docmaster/i18n";
import { CATEGORIES, missingFields, plainNumber, TEMPLATES, templateStep, type Template } from "@/lib/docmaster/templates";

const py = readFileSync("services/docmaster/docmaster/formats.py", "utf8");
const words = (s: string) => [...s.matchAll(/"([a-z]+)"/g)].map((m) => m[1]);

describe("formats", () => {
  it("offers exactly what the engine opens", () => {
    const engine = ["WORD", "SHEET", "SLIDES", "IMAGE"].flatMap((n) => words(py.match(new RegExp(`^${n} = \\{(.+)\\}`, "m"))![1]));
    expect([...SUPPORTED].sort()).toEqual([...engine, "pdf", "zip"].sort());
  });
  it("offers exactly the downloads the engine makes", () => {
    const block = py.match(/EXPORTS = \{([\s\S]+?)\n\}/)![1];
    for (const [, key, list] of block.matchAll(/"(\w+)": \[(.+)\]/g)) {
      const ext = key === "image" ? "png" : key;
      expect(exportsFor(ext)).toEqual(words(list).filter((x) => x !== ext));
    }
    expect(family("tif")).toBe("image");
    expect(exportsFor("zip")).toEqual([]);
  });
  it("cleans file names", () => {
    expect(cleanTitle("../../etc/passwd")).not.toMatch(/[\\/]/);
    expect(cleanTitle('a"b\u0000c')).toBe("a b c");
    expect(cleanTitle("...")).toBe("Document");
    expect(cleanTitle("عرض سعر 12")).toBe("عرض سعر 12");
  });
});

/** Answers for every field, as a person would type them. */
function filled(t: Template) {
  return Object.fromEntries(t.fields.map((f) => [f.name, f.type === "rows"
    ? [1, 2].map((i) => Object.fromEntries(f.columns!.map((c) => [c.key, c.numeric ? String(i * 10) : `${c.label.en} ${i}`])))
    : f.type === "number" ? "5" : f.type === "date" ? "2027-01-15" : f.name === "currency" ? "QAR" : `${f.label.en} text`]));
}

describe("templates", () => {
  it("has the 30 templates, each once and in both languages", () => {
    expect(TEMPLATES).toHaveLength(30);
    expect(new Set(TEMPLATES.map((t) => t.key)).size).toBe(30);
    for (const t of TEMPLATES) {
      expect(CATEGORIES[t.category]).toBeDefined();
      for (const l of [t.name, t.about, ...t.fields.map((f) => f.label)]) { expect(l.en).toBeTruthy(); expect(l.ar).toBeTruthy(); }
    }
  });
  it("makes the steps that the engine tests run", async () => {
    const steps = TEMPLATES.flatMap((t) => (t.finance ? (["en", "ar"] as const) : (["en"] as const)).map((lang) => ({ template: t.key, step: templateStep(t, filled(t), lang, {}) })));
    await expect(JSON.stringify(steps, null, 1) + "\n").toMatchFileSnapshot("../services/docmaster/tests/fixtures/templates.json");
  });
  it("never fills in what the person left out", () => {
    const t = TEMPLATES.find((x) => x.finance === "invoice")!;
    const s = templateStep(t, { customer_name: "Acme", items: [{ description: "Pump", quantity: "2", unit_price: "" }] }, "en");
    expect(s.args).toMatchObject({ number: null, date: null, vat_rate: null, currency: null });
    expect((s.args.items as { unit_price: string }[])[0].unit_price).toBe("");
    expect(missingFields(t, {})).toContain("customer_name");
  });
  it("treats typed formulas as text", () => {
    const t = TEMPLATES.find((x) => x.kind === "sheet")!;
    const row = t.fields.find((f) => f.type === "rows")!;
    const s = templateStep(t, { [row.name]: [Object.fromEntries(row.columns!.map((c) => [c.key, '=HYPERLINK("http://x")']))] }, "en");
    expect(JSON.stringify(s.args)).not.toContain('"=HYPERLINK');
  });
  it("reads numbers the way people type them", () => {
    expect(plainNumber("1,250.50")).toBe("1250.50");
    expect(plainNumber("١٬٢٥٠٫٥")).toBe("1250.5");
    expect(plainNumber("about 5")).toBe("about 5");
  });
});

it("has the same texts in Arabic and English", () => {
  const shape = (o: unknown): unknown => (o && typeof o === "object" ? Object.fromEntries(Object.entries(o).sort().map(([k, v]) => [k, shape(v)])) : typeof o);
  const [ar, en] = [getDmDictionary("ar"), getDmDictionary("en")];
  // The engine explains its refusals in English itself, so Arabic has a few more of those.
  expect(Object.keys(ar.errors)).toEqual(expect.arrayContaining(Object.keys(en.errors)));
  expect(shape({ ...ar, errors: {} })).toEqual(shape({ ...en, errors: {} }));
});
