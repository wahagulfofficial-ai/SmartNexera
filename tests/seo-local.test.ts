import { describe, expect, it } from "vitest";
import { compareNap, localTerms, samePhone, sameText } from "@/lib/seo/local";
import { extractPage } from "@/lib/seo/html";
import { analyzeCrawl } from "@/lib/seo/analyze";

describe("NAP comparison", () => {
  it("matches phones and names despite formatting", () => {
    expect(samePhone("+974 4412 3456", "44123456")).toBe(true);
    expect(samePhone("+974 4412 3456", "+974 5555 0000")).toBe(false);
    expect(sameText("SmartNexera W.L.L.", "smartnexera wll")).toBe(false);
    expect(sameText("SmartNexera", "SmartNexera Doha")).toBe(true);
    expect(compareNap({ name: "SmartNexera", address: "Building 5, Street 830, Doha", phone: "+97444123456" }, { name: "SmartNexera", address: "Bldg 5 St 830 Doha", phone: "4412 9999" }).map((c) => c.state)).toEqual(["match", "match", "different"]);
  });
  it("finds local keywords", () => {
    expect(localTerms(["seo agency doha", "seo tips", "dentist near me", "Al Wakra clinic"], ["Doha", "al wakra"])).toEqual(["seo agency doha", "dentist near me", "Al Wakra clinic"]);
  });
});

describe("local audit checks", () => {
  it("flags schema NAP mismatch and weak location pages", () => {
    const home = extractPage(`<html><head><title>Home</title><script type="application/ld+json">{"@type":"Dentist","name":"Other Clinic","telephone":"+974 5555 0000","address":{"streetAddress":"x","addressLocality":"Doha"}}</script></head><body><a href="tel:+97444123456">Call</a></body></html>`, "https://me.com/");
    expect(home.localBusiness[0]).toMatchObject({ type: "Dentist", name: "Other Clinic", locality: "Doha" });
    const wakra = extractPage(`<html><head><title>Our branch</title></head><body><h1>Branch</h1></body></html>`, "https://me.com/wakra");
    const page = (url: string, data: unknown, depth: number) => ({ url, finalUrl: url, status: 200, chain: [], loop: false, ms: 100, depth, inSitemap: true, xRobots: null, data });
    const crawl = {
      startUrl: "https://me.com/", robots: { found: true, allow: [], disallow: [], sitemaps: [], crawlDelaySec: null, raw: "" }, sitemap: { found: true, files: [], urls: [], errors: [] },
      pages: [page("https://me.com/", home, 0), page("https://me.com/wakra", wakra, 1)], blockedByRobots: [], inlinks: {}, external: [], httpToHttps: true, homepage: null, stoppedEarly: false,
    } as unknown as Parameters<typeof analyzeCrawl>[0];
    const issues = analyzeCrawl(crawl, {
      url: "https://me.com", isLocalBusiness: true, contactPhone: "+974 4412 3456", primaryLanguage: "en", secondaryLanguages: [], businessName: "SmartNexera",
      locations: [{ name: "Al Wakra", city: "Al Wakra", phone: "+974 4400 1111", landing_page_url: "/wakra" }, { name: "Lusail", city: "Lusail", phone: null, landing_page_url: null }],
    });
    const codes = issues.map((i) => i.code);
    expect(codes).toContain("nap_schema_mismatch");
    expect(codes).toContain("location_page:Al Wakra");
    expect(issues.find((i) => i.code === "location_page:Al Wakra")!.evidence).toContain("does not mention Al Wakra");
    expect(codes).toContain("location_page_missing:Lusail");
  });
});
