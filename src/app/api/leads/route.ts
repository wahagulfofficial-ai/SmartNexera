import { NextResponse } from "next/server";
import { leadSchema } from "@/lib/validation";
import { getServiceClient } from "@/lib/supabase/admin";
import { getClientIp, hashIp, rateLimit } from "@/lib/rate-limit";
import { sendLeadNotification } from "@/lib/notify";
import { createLead } from "@/lib/crm/records";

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

  // Save to Supabase when configured, and email the inquiry. The visitor
  // sees success if EITHER worked, so an inquiry is never lost because one
  // of the two services is missing or down.
  let leadId: string | undefined;
  let saved = false;
  const db = getServiceClient();
  if (!db) {
    console.error("[leads] Supabase is not configured (NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)");
  } else {
    const source = d.source ?? "website_form";
    const result = await createLead(
      db,
      {
        name: d.name,
        businessName: d.businessName,
        phone: d.whatsapp,
        email: d.email,
        industry: d.industry,
        country: d.country,
        service: d.service,
        message: d.message,
        // "service_page:website-development" -> source key "service_page"
        sourceKey: /^[a-z0-9_]{2,40}$/.test(source.split(":")[0]) ? source.split(":")[0] : "website_form",
        consent: "inbound_enquiry",
        consentEvidence: `Submitted enquiry form${d.pageUrl ? ` on ${d.pageUrl.slice(0, 300)}` : ""}`,
        extra: {
          source,
          page_url: d.pageUrl,
          referrer: d.referrer,
          utm_source: d.utmSource,
          utm_medium: d.utmMedium,
          utm_campaign: d.utmCampaign,
          locale: d.locale,
          ip_hash: hashIp(ip),
          user_agent: request.headers.get("user-agent")?.slice(0, 300),
        },
      },
      { mode: "inbound" },
    );
    if (result.status === "created" || result.status === "merged") {
      saved = true;
      leadId = result.leadId;
    } else {
      console.error("[leads] insert failed:", result.status === "error" ? result.error : result.status);
    }
  }

  const email = await sendLeadNotification({
    id: leadId,
    name: d.name,
    businessName: d.businessName,
    whatsapp: d.whatsapp,
    email: d.email,
    industry: d.industry,
    country: d.country,
    service: d.service,
    message: d.message,
    source: d.source ?? "website_form",
    pageUrl: d.pageUrl,
    locale: d.locale,
    utm: [d.utmSource, d.utmMedium, d.utmCampaign].filter(Boolean).join(" / ") || null,
  });

  if (!saved && !email.sent) {
    console.error(`[leads] inquiry could not be saved or emailed (email: ${email.reason})`);
    return NextResponse.json({ ok: false, error: "not_configured" }, { status: 503 });
  }

  return NextResponse.json({ ok: true }, { status: 201 });
}
