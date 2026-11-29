import "server-only";
import { cache } from "react";
import { getPublicClient } from "./supabase/public";
import { defaultServices, type Service } from "./data/services";
import { defaultAgents, type Agent } from "./data/agents";
import { defaultPricing, type PricingPlan } from "./data/pricing";
import { siteConfig } from "./site";
import type { Localized } from "./i18n/config";
import type { WhatsAppTopic } from "./whatsapp";

export type SiteSettings = {
  siteName: string;
  whatsappNumber: string;
  contactEmail: string;
  logoUrl: string | null;
  address: Localized<string>;
  socials: { instagram?: string; facebook?: string; linkedin?: string; x?: string; tiktok?: string };
  /** Optional overrides for homepage hero text */
  heroTitle?: Localized<string> | null;
  heroDescription?: Localized<string> | null;
};

export const defaultSettings: SiteSettings = {
  siteName: siteConfig.name,
  whatsappNumber: siteConfig.defaultWhatsApp,
  contactEmail: "",
  logoUrl: null,
  address: { en: "Doha, Qatar", ar: "الدوحة، قطر" },
  socials: {},
  heroTitle: null,
  heroDescription: null,
};

export type Testimonial = {
  id: string;
  authorName: string;
  authorRole?: string | null;
  company?: string | null;
  rating?: number | null;
  content: Localized<string>;
};

/* ---------- row mappers (DB snake_case -> app camelCase) ---------- */

type Row = Record<string, unknown>;

export function mapService(r: Row): Service {
  return {
    slug: String(r.slug),
    icon: (r.icon as Service["icon"]) ?? "bot",
    whatsappTopic: ((r.whatsapp_topic as WhatsAppTopic) ?? "general"),
    pricingKey: (r.pricing_key as string) ?? undefined,
    sortOrder: Number(r.sort_order ?? 0),
    isActive: Boolean(r.is_active),
    content: r.content as Service["content"],
  };
}

export function mapAgent(r: Row): Agent {
  return {
    id: String(r.id),
    slug: String(r.slug),
    icon: (r.icon as string) ?? "bot",
    imageUrl: (r.image_url as string) ?? null,
    sortOrder: Number(r.sort_order ?? 0),
    isActive: Boolean(r.is_active),
    content: r.content as Agent["content"],
  };
}

export function mapPricing(r: Row): PricingPlan {
  return {
    id: String(r.id),
    serviceKey: String(r.service_key),
    price: r.price === null || r.price === undefined ? null : Number(r.price),
    currency: (r.currency as string) || "QAR",
    sortOrder: Number(r.sort_order ?? 0),
    isFeatured: Boolean(r.is_featured),
    isActive: Boolean(r.is_active),
    content: r.content as PricingPlan["content"],
  };
}

/* ---------- loaders with safe fallbacks ---------- */

async function safe<T>(fn: () => Promise<T | null>, fallback: T): Promise<T> {
  try {
    const result = await fn();
    return result ?? fallback;
  } catch (err) {
    console.error("[content] falling back to defaults:", err);
    return fallback;
  }
}

export const getSettings = cache(async (): Promise<SiteSettings> =>
  safe(async () => {
    const db = getPublicClient();
    if (!db) return null;
    const { data, error } = await db.from("site_settings").select("key, value");
    if (error) throw error;
    const merged: SiteSettings = { ...defaultSettings };
    for (const row of data ?? []) {
      (merged as Record<string, unknown>)[row.key as string] = row.value;
    }
    if (!merged.whatsappNumber) merged.whatsappNumber = defaultSettings.whatsappNumber;
    return merged;
  }, defaultSettings),
);

export const getServices = cache(async (): Promise<Service[]> =>
  safe(async () => {
    const db = getPublicClient();
    if (!db) return null;
    const { data, error } = await db.from("services").select("*").eq("is_active", true).order("sort_order");
    if (error) throw error;
    return data && data.length ? data.map(mapService) : null;
  }, defaultServices),
);

export async function getService(slug: string) {
  const services = await getServices();
  return services.find((s) => s.slug === slug) ?? defaultServices.find((s) => s.slug === slug) ?? null;
}

export const getAgents = cache(async (): Promise<Agent[]> =>
  safe(async () => {
    const db = getPublicClient();
    if (!db) return null;
    const { data, error } = await db.from("ai_agents").select("*").eq("is_active", true).order("sort_order");
    if (error) throw error;
    return data && data.length ? data.map(mapAgent) : null;
  }, defaultAgents),
);

export const getPricing = cache(async (): Promise<PricingPlan[]> =>
  safe(async () => {
    const db = getPublicClient();
    if (!db) return null;
    const { data, error } = await db.from("pricing").select("*").eq("is_active", true).order("sort_order");
    if (error) throw error;
    return data && data.length ? data.map(mapPricing) : null;
  }, defaultPricing),
);

export const getTestimonials = cache(async (): Promise<Testimonial[]> =>
  safe(async () => {
    const db = getPublicClient();
    if (!db) return null;
    const { data, error } = await db
      .from("testimonials")
      .select("*")
      .eq("is_published", true)
      .order("sort_order");
    if (error) throw error;
    return (data ?? []).map((r) => ({
      id: String(r.id),
      authorName: r.author_name,
      authorRole: r.author_role,
      company: r.company,
      rating: r.rating,
      content: r.content,
    }));
  }, []),
);
