// Generates supabase/migrations/*_seed.sql from the default content in src/lib/data.
// Run: node scripts/generate-seed.ts   (Node 22.18+ strips TypeScript types natively)
import { writeFileSync } from "node:fs";
import { defaultServices } from "../src/lib/data/services.ts";
import { defaultAgents } from "../src/lib/data/agents.ts";
import { defaultPricing } from "../src/lib/data/pricing.ts";

const q = (v: unknown) => (v === null || v === undefined ? "null" : `'${String(v).replace(/'/g, "''")}'`);
const j = (v: unknown) => `${q(JSON.stringify(v))}::jsonb`;

let sql = "-- Seed default content. Safe to re-run: existing rows are kept.\n\n";

sql += "insert into public.site_settings (key, value) values\n";
sql += [
  ["siteName", "SmartNexera"],
  ["whatsappNumber", "97450063073"],
  ["contactEmail", ""],
  ["logoUrl", null],
  ["address", { en: "Doha, Qatar", ar: "الدوحة، قطر" }],
  ["socials", {}],
].map(([k, v]) => `  (${q(k)}, ${j(v)})`).join(",\n") + "\non conflict (key) do nothing;\n\n";

sql += "insert into public.services (slug, icon, whatsapp_topic, pricing_key, sort_order, is_active, content) values\n";
sql += defaultServices.map((s) => `  (${q(s.slug)}, ${q(s.icon)}, ${q(s.whatsappTopic)}, ${q(s.pricingKey)}, ${s.sortOrder}, true, ${j(s.content)})`).join(",\n");
sql += "\non conflict (slug) do nothing;\n\n";

sql += "insert into public.ai_agents (slug, icon, image_url, sort_order, is_active, content) values\n";
sql += defaultAgents.map((a) => `  (${q(a.slug)}, ${q(a.icon)}, null, ${a.sortOrder}, true, ${j(a.content)})`).join(",\n");
sql += "\non conflict (slug) do nothing;\n\n";

sql += "-- Pricing rows have NO price (null) so the site shows \"Contact for Pricing\" until set in the admin dashboard.\n";
sql += "insert into public.pricing (service_key, price, currency, sort_order, is_featured, is_active, content)\nselect * from (values\n";
sql += defaultPricing.map((p) => `  (${q(p.serviceKey)}, null::numeric, ${q(p.currency)}, ${p.sortOrder}, ${p.isFeatured}, true, ${j(p.content)})`).join(",\n");
sql += "\n) as v(service_key, price, currency, sort_order, is_featured, is_active, content)\nwhere not exists (select 1 from public.pricing);\n";

writeFileSync(new URL("../supabase/migrations/20261129000002_seed.sql", import.meta.url), sql);
console.log("seed written");
