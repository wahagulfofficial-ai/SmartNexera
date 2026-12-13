import { describe, expect, it } from "vitest";
import {
  DEFAULT_PLAN,
  billableSeats,
  canUseAssistant,
  effectiveStatus,
  estimateCents,
  periodCents,
  toLocal,
  priceLabel,
  trialDaysLeft,
  type Subscription,
} from "@/lib/workspace/billing";
import { buildAssistantPrompt } from "@/lib/workspace/prompt";
import { JOB_ROLE_KEYS, ROLE_PACKS, jobRoleLabel } from "@/lib/workspace/role-packs";

const now = new Date("2026-12-13T10:00:00Z");
const trial = (endsInDays: number): Subscription => ({
  status: "trialing",
  trialStartedAt: new Date(now.getTime() - (30 - endsInDays) * 86400000).toISOString(),
  trialEndsAt: new Date(now.getTime() + endsInDays * 86400000).toISOString(),
  currentPeriodEnd: null,
  graceUntil: null,
});

describe("trial status", () => {
  it("counts remaining days, rounding up", () => {
    expect(trialDaysLeft(trial(30).trialEndsAt, now)).toBe(30);
    expect(trialDaysLeft(new Date(now.getTime() + 3600000).toISOString(), now)).toBe(1);
    expect(trialDaysLeft(trial(-1).trialEndsAt, now)).toBe(0);
  });

  it("expires a trial by server time and blocks the assistant", () => {
    expect(effectiveStatus(trial(5), "active", now)).toBe("trialing");
    expect(effectiveStatus(trial(0), "active", now)).toBe("expired");
    expect(canUseAssistant(effectiveStatus(trial(0), "active", now))).toBe(false);
    expect(canUseAssistant("trialing")).toBe(true);
  });

  it("past due keeps access only inside the grace period", () => {
    const pastDue: Subscription = { ...trial(-10), status: "past_due", graceUntil: new Date(now.getTime() + 86400000).toISOString() };
    expect(effectiveStatus(pastDue, "active", now)).toBe("past_due");
    expect(effectiveStatus({ ...pastDue, graceUntil: new Date(now.getTime() - 1).toISOString() }, "active", now)).toBe("expired");
  });

  it("a paid period that ended gets the grace days, then expires", () => {
    const paid = (endedDaysAgo: number): Subscription => ({
      ...trial(-40),
      status: "active",
      currentPeriodEnd: new Date(now.getTime() - endedDaysAgo * 86400000).toISOString(),
    });
    expect(effectiveStatus(paid(-10), "active", now, 7)).toBe("active");
    expect(effectiveStatus(paid(1), "active", now, 7)).toBe("past_due");
    expect(effectiveStatus(paid(8), "active", now, 7)).toBe("expired");
  });

  it("suspension wins over any subscription status", () => {
    expect(effectiveStatus({ ...trial(5), status: "active" }, "suspended", now)).toBe("suspended");
  });
});

describe("seat billing", () => {
  it("bills active users only, per user", () => {
    expect(billableSeats(DEFAULT_PLAN, 7)).toBe(7);
    expect(estimateCents(DEFAULT_PLAN, 7)).toBe(3500);
    expect(estimateCents(DEFAULT_PLAN, 0)).toBe(0);
  });

  it("bills one unit per company when configured", () => {
    const perCompany = { ...DEFAULT_PLAN, billingUnit: "per_workspace" as const };
    expect(billableSeats(perCompany, 25)).toBe(1);
    expect(estimateCents(perCompany, 25)).toBe(500);
    expect(priceLabel(perCompany)).toContain("per company");
  });

  it("computes multi-month Fawran amounts and the QAR equivalent", () => {
    expect(periodCents(DEFAULT_PLAN, 3, 3)).toBe(4500);
    expect(periodCents(DEFAULT_PLAN, 0, 1)).toBe(500);
    expect(toLocal(4500, 3.64)).toBe(163.8);
    expect(toLocal(500, 3.64)).toBe(18.2);
  });

  it("returns no estimate when no price is configured", () => {
    const noPrice = { ...DEFAULT_PLAN, priceCents: null };
    expect(estimateCents(noPrice, 4)).toBeNull();
    expect(priceLabel(noPrice)).toBeNull();
  });

  it("states the unit and interval in the price label", () => {
    expect(priceLabel(DEFAULT_PLAN)).toBe("$5 per active user / month");
  });
});

describe("role packs and prompt", () => {
  it("has a label, focus and starters for every built-in role", () => {
    for (const key of JOB_ROLE_KEYS) {
      expect(ROLE_PACKS[key].label.en).toBeTruthy();
      expect(ROLE_PACKS[key].label.ar).toBeTruthy();
      expect(ROLE_PACKS[key].focus.length).toBeGreaterThan(0);
      expect(ROLE_PACKS[key].starters.en?.length).toBe(3);
    }
  });

  it("labels custom roles from the workspace", () => {
    expect(jobRoleLabel("custom_qhse", "en", [{ key: "custom_qhse", label: "QHSE Officer", responsibilities: null }])).toBe("QHSE Officer");
  });

  const base = {
    companyName: "Acme Maintenance",
    industry: "maintenance",
    country: "Qatar",
    timeZone: "Asia/Qatar",
    userName: "Sara",
    userTitle: null,
    accessRole: "employee",
    department: "Operations",
    now,
  };

  it("builds a role-aware prompt with the approval and safety rules", () => {
    const p = buildAssistantPrompt({ ...base, jobRole: "technician" });
    expect(p).toContain("Technician");
    expect(p).toContain("Job cards and maintenance checklists");
    expect(p).toContain("Acme Maintenance");
    expect(p).toContain("competent person");
    expect(p).toContain("Never invent");
    expect(p).toMatch(/cannot do these/);
    expect(p).toContain("13 December 2026");
  });

  it("uses custom role responsibilities", () => {
    const p = buildAssistantPrompt({
      ...base,
      jobRole: "custom_qhse",
      customRole: { key: "custom_qhse", label: "QHSE Officer", responsibilities: "Incident reports and audits" },
    });
    expect(p).toContain("QHSE Officer");
    expect(p).toContain("Incident reports and audits");
  });

  it("survives an invalid time zone", () => {
    expect(() => buildAssistantPrompt({ ...base, jobRole: "ceo", timeZone: "Not/AZone" })).not.toThrow();
  });
});

import { zonedLocalToUtc } from "@/lib/workspace/time";

describe("time zones", () => {
  it("converts a workspace wall-clock time to UTC", () => {
    expect(zonedLocalToUtc("2026-12-14T09:00", "Asia/Qatar")?.toISOString()).toBe("2026-12-14T06:00:00.000Z");
    expect(zonedLocalToUtc("2026-12-14T09:00", "Asia/Karachi")?.toISOString()).toBe("2026-12-14T04:00:00.000Z");
    expect(zonedLocalToUtc("2026-07-01T09:00", "Europe/London")?.toISOString()).toBe("2026-07-01T08:00:00.000Z");
    expect(zonedLocalToUtc("nonsense", "Asia/Qatar")).toBeNull();
  });
});

import { safeNext } from "@/lib/workspace/safe-next";

describe("post-login redirect", () => {
  it("allows only /app paths", () => {
    expect(safeNext("/app/invite/abc")).toBe("/app/invite/abc");
    expect(safeNext("https://evil.example")).toBe("/app");
    expect(safeNext("//evil.example/app")).toBe("/app");
    expect(safeNext("/admin")).toBe("/app");
    expect(safeNext(null)).toBe("/app");
  });
});
