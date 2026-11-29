import { NextResponse } from "next/server";
import { leadSchema } from "@/lib/validation";
import { getServiceClient } from "@/lib/supabase/admin";
import { getClientIp, hashIp, rateLimit } from "@/lib/rate-limit";
import { sendLeadNotification } from "@/lib/notify";

export async function POST(request: Request) {
  const ip = getClientIp(request.headers);
  const limited = rateLimit(`lead:${ip}`, 5, 10 * 60 * 1000);
  if (!limited.ok) {
    return NextResponse.json(
      { ok: false, error: "rate_limited" },
      { status: 429, headers: { "Retry-After": String(limited.retryAfter) } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }

  const parsed = leadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "validation", issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) },
      { status: 422 },
    );
  }
  const d = parsed.data;

  // Spam protection: honeypot filled, or form submitted inhumanly fast.
  // Respond with success so bots get no signal.
  if (d.website || (d.startedAt && Date.now() - d.startedAt < 2500)) {
    return NextResponse.json({ ok: true });
  }

  const db = getServiceClient();
  if (!db) {
    console.error("[leads] Supabase service client is not configured");
    return NextResponse.json({ ok: false, error: "not_configured" }, { status: 503 });
  }

  const { data: inserted, error } = await db.from("leads").insert({
    name: d.name,
    business_name: d.businessName,
    whatsapp: d.whatsapp,
    email: d.email,
    industry: d.industry,
    service: d.service,
    message: d.message,
    source: d.source ?? "website_form",
    page_url: d.pageUrl,
    referrer: d.referrer,
    utm_source: d.utmSource,
    utm_medium: d.utmMedium,
    utm_campaign: d.utmCampaign,
    locale: d.locale,
    ip_hash: hashIp(ip),
    user_agent: request.headers.get("user-agent")?.slice(0, 300),
  }).select("id").single();

  if (error) {
    console.error("[leads] insert failed:", error.message);
    return NextResponse.json({ ok: false, error: "server_error" }, { status: 500 });
  }

  await sendLeadNotification({
    id: inserted?.id,
    name: d.name,
    businessName: d.businessName,
    whatsapp: d.whatsapp,
    email: d.email,
    industry: d.industry,
    service: d.service,
    message: d.message,
    source: d.source ?? "website_form",
    pageUrl: d.pageUrl,
    locale: d.locale,
    utm: [d.utmSource, d.utmMedium, d.utmCampaign].filter(Boolean).join(" / ") || null,
  });

  return NextResponse.json({ ok: true }, { status: 201 });
}
