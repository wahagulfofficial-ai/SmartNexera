import { describe, expect, it } from "vitest";
import { csvCell, csvToObjects, parseCsv, toCsv } from "@/lib/crm/csv";
import { SALES_STAGES, isStage, scoreBand } from "@/lib/crm/stages";

describe("parseCsv", () => {
  it("parses quotes, escaped quotes, commas and CRLF", () => {
    const rows = parseCsv('a,b,c\r\n"x, y","he said ""hi""",3\r\n');
    expect(rows).toEqual([["a", "b", "c"], ["x, y", 'he said "hi"', "3"]]);
  });
  it("handles newlines inside quotes and a BOM", () => {
    expect(parseCsv('﻿name,notes\n"A","line1\nline2"')).toEqual([["name", "notes"], ["A", "line1\nline2"]]);
  });
  it("skips blank lines", () => expect(parseCsv("a\n\n\nb\n")).toEqual([["a"], ["b"]]));
});

describe("csvToObjects", () => {
  it("normalises header names", () => {
    expect(csvToObjects("Business Name,E-mail,Phone Number\nAl Noor, a@b.qa ,5006")).toEqual([
      { business_name: "Al Noor", e_mail: "a@b.qa", phone_number: "5006" },
    ]);
  });
});

describe("csv output", () => {
  it("neutralises formula injection", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe(`"'=HYPERLINK(1)"`);
    expect(csvCell("+974")).toBe(`"'+974"`);
    expect(csvCell(null)).toBe('""');
  });
  it("round-trips through the parser", () => {
    const text = toCsv(["a", "b"], [{ a: 'x "q"', b: "1,2" }]);
    expect(csvToObjects(text)).toEqual([{ a: 'x "q"', b: "1,2" }]);
  });
});

describe("stages and scores", () => {
  it("has the 15 pipeline stages from the spec in order", () => {
    expect(SALES_STAGES.map((s) => s.label)).toEqual([
      "New Lead", "Researching", "Qualified", "Approval Required", "Contacted", "Responded", "Interested", "Demo Booked",
      "Proposal Preparing", "Proposal Sent", "Negotiation", "Won", "Lost", "Not Interested", "Opted Out",
    ]);
    expect(isStage("won")).toBe(true);
    expect(isStage("converted")).toBe(false);
  });
  it("bands scores as Hot 75-100, Warm 45-74, Cold 0-44", () => {
    expect(scoreBand(100)).toBe("hot");
    expect(scoreBand(75)).toBe("hot");
    expect(scoreBand(74)).toBe("warm");
    expect(scoreBand(45)).toBe("warm");
    expect(scoreBand(44)).toBe("cold");
    expect(scoreBand(0)).toBe("cold");
    expect(scoreBand(null)).toBeNull();
  });
});
