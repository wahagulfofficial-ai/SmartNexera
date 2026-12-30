import "server-only";
import { Resend } from "resend";
import { getServiceClient } from "@/lib/supabase/admin";

const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Tells the salon about a new request. Never throws: the request is already saved and shown in the dashboard. */
export async function sendRequestAlert(slug: string, r: { reference: string; name: string; service: string; when: string; link: string }) {
  const apiKey = process.env.RESEND_API_KEY;
  const db = getServiceClient();
  if (!apiKey || !db) return { sent: false as const };
  try {
    const { data } = await db.from("fd_settings").select("alert_email").eq("slug", slug).maybeSingle();
    if (!data?.alert_email) return { sent: false as const };
    const rows = [["Customer", r.name], ["Service", r.service], ["Time asked for", r.when], ["Reference", r.reference]];
    const { error } = await new Resend(apiKey).emails.send({
      from: process.env.EMAIL_FROM || "SmartNexera <onboarding@resend.dev>",
      to: data.alert_email,
      subject: "New appointment request / طلب موعد جديد",
      html: `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;color:#0B1020"><p>A customer is waiting for your answer.</p><p dir="rtl">هناك عميل بانتظار ردك.</p><table style="font-size:14px">${rows.map(([k, v]) => `<tr><td style="padding:4px 12px;color:#64748b">${k}</td><td style="padding:4px 12px">${esc(v)}</td></tr>`).join("")}</table><p><a href="${esc(r.link)}" style="display:inline-block;background:#2563EB;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;font-weight:bold">Answer / الرد</a></p></body></html>`,
      text: `A customer is waiting for your answer.\n\n${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${r.link}`,
    });
    if (error) console.error("[desk] alert email failed:", error.message);
    return { sent: !error };
  } catch (err) {
    console.error("[desk] alert email error", err);
    return { sent: false as const };
  }
}
