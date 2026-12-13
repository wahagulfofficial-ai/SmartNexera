import "server-only";
import { Resend } from "resend";
import { getServiceClient } from "./supabase/admin";
import { siteConfig } from "./site";

export type LeadEmail = {
  id?: string;
  name: string;
  businessName?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  industry?: string | null;
  country?: string | null;
  service?: string | null;
  message?: string | null;
  source?: string | null;
  pageUrl?: string | null;
  locale?: string | null;
  utm?: string | null;
};

/**
 * Notification recipient: the private admin setting "notificationEmail",
 * otherwise the LEAD_NOTIFICATION_EMAIL environment variable. The address is
 * never hardcoded because the repository is public.
 */
export async function getRecipient(): Promise<string | null> {
  try {
    const db = getServiceClient();
    if (db) {
      const { data } = await db.from("private_settings").select("value").eq("key", "notificationEmail").maybeSingle();
      if (typeof data?.value === "string" && data.value.includes("@")) return data.value;
    }
  } catch (err) {
    console.error("[notify] could not read notificationEmail", err);
  }
  return process.env.LEAD_NOTIFICATION_EMAIL || null;
}

const esc = (v: unknown) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/**
 * Emails a new lead to the business inbox. Never throws: a failed email
 * must not lose the lead, which is already saved in Supabase.
 */
export async function sendLeadNotification(lead: LeadEmail) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.warn("[notify] RESEND_API_KEY is not set; lead email skipped");
    return { sent: false as const, reason: "not_configured" };
  }
  try {
    const to = await getRecipient();
    if (!to) {
      // falls back to LEAD_NOTIFICATION_EMAIL above; nothing to send to
      console.warn("[notify] no notification email configured; lead email skipped");
      return { sent: false as const, reason: "no_recipient" };
    }
    const from = process.env.EMAIL_FROM || "SmartNexera Website <onboarding@resend.dev>";
    const waDigits = (lead.whatsapp ?? "").replace(/\D/g, "").replace(/^00/, "");
    const rows: [string, string | null | undefined][] = [
      ["Name", lead.name],
      ["Business", lead.businessName],
      ["WhatsApp", lead.whatsapp],
      ["Email", lead.email],
      ["Industry", lead.industry],
      ["Country", lead.country],
      ["Service", lead.service],
      ["Source", lead.source],
      ["Page", lead.pageUrl],
      ["Language", lead.locale],
      ["Campaign", lead.utm],
    ];
    const filled = rows.filter(([, v]) => v);
    const subject = `New inquiry: ${lead.name}${lead.service ? ` - ${lead.service}` : ""}`.slice(0, 150);
    const adminUrl = lead.id ? `${siteConfig.url}/admin/leads/${lead.id}` : `${siteConfig.url}/admin/leads`;

    const html = `<!doctype html><html><body style="margin:0;background:#f4f6fb;font-family:Arial,Helvetica,sans-serif;color:#0B1020">
<div style="max-width:560px;margin:24px auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb">
<div style="background:#0B1020;padding:20px 24px;color:#fff"><strong style="font-size:18px">Smart<span style="color:#00D4FF">Nexera</span></strong><div style="color:#94a3b8;font-size:13px;margin-top:4px">New website inquiry</div></div>
<table style="width:100%;border-collapse:collapse;font-size:14px">${filled
      .map(([k, v]) => `<tr><td style="padding:10px 24px;color:#64748b;width:120px;border-bottom:1px solid #f1f5f9">${esc(k)}</td><td style="padding:10px 24px;border-bottom:1px solid #f1f5f9">${esc(v)}</td></tr>`)
      .join("")}</table>
${lead.message ? `<div style="padding:16px 24px"><div style="color:#64748b;font-size:13px;margin-bottom:6px">Message</div><div style="white-space:pre-wrap;font-size:14px">${esc(lead.message)}</div></div>` : ""}
<div style="padding:16px 24px 24px">
${waDigits ? `<a href="https://wa.me/${waDigits}" style="display:inline-block;background:#25D366;color:#0B1020;text-decoration:none;padding:10px 16px;border-radius:8px;font-weight:bold;margin-right:8px">Reply on WhatsApp</a>` : ""}
${lead.id ? `<a href="${esc(adminUrl)}" style="display:inline-block;background:#2563EB;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;font-weight:bold">Open in dashboard</a>` : ""}
</div></div></body></html>`;

    const text = [
      "New website inquiry",
      "",
      ...filled.map(([k, v]) => `${k}: ${v}`),
      ...(lead.message ? ["", "Message:", lead.message] : []),
      "",
      ...(lead.id ? [`Dashboard: ${adminUrl}`] : []),
    ].join("\n");

    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from,
      to,
      subject,
      html,
      text,
      ...(lead.email ? { replyTo: lead.email } : {}),
    });
    if (error) {
      console.error("[notify] email failed:", error.message);
      return { sent: false as const, reason: "send_failed" };
    }
    return { sent: true as const };
  } catch (err) {
    console.error("[notify] email error", err);
    return { sent: false as const, reason: "error" };
  }
}
