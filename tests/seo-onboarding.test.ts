import { describe, expect, it } from "vitest";
import { detectFromHomepage } from "@/lib/seo/onboarding-detect";
import { cmsSupport, ONBOARDING_LABELS, onboardingComplete, onboardingSteps, type OnboardingInput } from "@/lib/seo/onboarding";

const base: OnboardingInput = { url: "https://a.test", businessName: null, productsServices: null, industry: null, country: null, primaryLanguage: "en", gsc: null, ga4: null, cmsConnected: false, technology: [], verified: false, seoAudit: false, securityAudit: false, strategy: false, monitoringApproved: false };

describe("website onboarding", () => {
  it("has the brief's 11 steps in order", () => {
    expect(ONBOARDING_LABELS).toHaveLength(11);
    expect(ONBOARDING_LABELS[4]).toContain("Search Console");
    expect(ONBOARDING_LABELS[10]).toContain("monitoring");
  });
  it("tracks a new website", () => {
    const s = onboardingSteps(base);
    expect(s.map((x) => x.status)).toEqual(["done", "todo", "todo", "done", "todo", "todo", "optional", "todo", "waiting", "waiting", "todo"]);
    expect(onboardingComplete(s)).toBe(false);
  });
  it("is complete without the optional CMS step", () => {
    const s = onboardingSteps({ ...base, businessName: "A", productsServices: "B", industry: "C", country: "QA", gsc: "connected", ga4: "connected", verified: true, seoAudit: true, securityAudit: true, strategy: true, monitoringApproved: true });
    expect(onboardingComplete(s)).toBe(true);
    expect(s[6].status).toBe("optional");
  });
  it("explains Google connection states", () => {
    expect(onboardingSteps({ ...base, gsc: "needs_property" })[4].hint).toContain("property");
  });
  it("says honestly which CMS connections exist", () => {
    expect(cmsSupport(["WordPress"])).toContain("not available yet");
    expect(cmsSupport(["Next.js"])).toContain("GitHub");
  });
  it("detects technology, language and title from the homepage", () => {
    const d = detectFromHomepage('<html lang="ar-QA"><head><title> Acme | Home </title></head><body><script src="/wp-content/x.js"></script></body></html>', new Headers());
    expect(d).toEqual({ technology: ["WordPress"], language: "ar", title: "Acme | Home" });
  });
});
