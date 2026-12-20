import { describe, expect, it } from "vitest";
import { anchorKind, findLinkTo, linkIntersect, profileAnalysis } from "@/lib/seo/backlinks";

const link = (source: string, anchor: string | null, extra: Record<string, unknown> = {}) => ({ source_url: source, target_url: "https://me.com/", anchor, rel: null, status: "active", suspicious: false, first_seen: "2026-11-01", ...extra });

describe("backlink profile", () => {
  it("classifies anchors", () => {
    expect(anchorKind("SmartNexera", ["smartnexera"], [])).toBe("branded");
    expect(anchorKind("https://me.com", [], [])).toBe("url");
    expect(anchorKind("click here", [], [])).toBe("generic");
    expect(anchorKind("ai chatbot doha", [], ["AI chatbot Doha"])).toBe("exact_keyword");
    expect(anchorKind(null, [], [])).toBe("empty");
  });
  it("flags over-optimized anchors, concentration and suspicious links", () => {
    const links = [
      ...Array.from({ length: 6 }, (_, i) => link(`https://a${i}.com/p`, "ai chatbot doha")),
      ...Array.from({ length: 6 }, (_, i) => link(`https://big.com/p${i}`, "SmartNexera")),
      link("https://spam.xyz/", "casino", { suspicious: true }),
    ];
    const p = profileAnalysis(links, ["smartnexera"], ["ai chatbot doha"], new Date("2026-12-20"));
    expect(p.referringDomains).toBe(8);
    expect(p.flags.map((f) => f.pattern)).toEqual(expect.arrayContaining(["Over-optimized anchors", "Suspicious links"]));
    expect(p.topDomains[0]).toEqual({ domain: "big.com", links: 6 });
  });
});

describe("link checks", () => {
  it("finds our link and its rel on a linking page", () => {
    const hit = findLinkTo([{ url: "https://other.com/", anchor: "x", nofollow: false }, { url: "https://www.me.com/services", anchor: "Our services", nofollow: true, rel: "sponsored nofollow" }], "me.com");
    expect(hit).toEqual({ anchor: "Our services", rel: "sponsored nofollow" });
    expect(findLinkTo([{ url: "https://other.com/", anchor: "x", nofollow: false }], "me.com")).toBeNull();
  });
  it("lists domains linking to competitors but not to us", () => {
    const r = linkIntersect([{ name: "A", domains: ["news.com", "blog.com", "me-links.com"] }, { name: "B", domains: ["www.news.com"] }], ["me-links.com"]);
    expect(r[0]).toEqual({ domain: "news.com", competitors: ["A", "B"] });
    expect(r.map((x) => x.domain)).not.toContain("me-links.com");
  });
});
