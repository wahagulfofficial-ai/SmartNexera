import "server-only";
import { Resend } from "resend";

const esc = (v: unknown) =>
  String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Sends a workspace invitation. Never throws. Returns sent=false when email
 * is not configured; the admin then shares the link shown in the app.
 */
export async function sendInvitationEmail(opts: { to: string; companyName: string; inviterName: string | null; link: string }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { sent: false as const };
  try {
    const from = process.env.EMAIL_FROM || "SmartNexera <onboarding@resend.dev>";
    const subject = `You're invited to ${opts.companyName} on SmartNexera`.slice(0, 150);
    const who = opts.inviterName ? `${esc(opts.inviterName)} invited you` : "You have been invited";
    const html = `<!doctype html><html><body style="margin:0;background:#f4f6fb;font-family:Arial,Helvetica,sans-serif;color:#0B1020">
<div style="max-width:560px;margin:24px auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb">
<div style="background:#0B1020;padding:20px 24px;color:#fff"><strong style="font-size:18px">Smart<span style="color:#00D4FF">Nexera</span></strong><div style="color:#94a3b8;font-size:13px;margin-top:4px">AI Personal Assistant</div></div>
<div style="padding:24px;font-size:15px;line-height:1.5">
<p>${who} to join <strong>${esc(opts.companyName)}</strong> on SmartNexera and get your own AI personal assistant.</p>
<p><a href="${esc(opts.link)}" style="display:inline-block;background:#2563EB;color:#fff;text-decoration:none;padding:12px 18px;border-radius:8px;font-weight:bold">Accept invitation</a></p>
<p style="color:#64748b;font-size:13px">The link works for 7 days and only for this email address. If you were not expecting this, you can ignore it.</p>
</div></div></body></html>`;
    const text = `${who.replace(/&amp;/g, "&")} to join ${opts.companyName} on SmartNexera.\n\nAccept: ${opts.link}\n\nThe link works for 7 days and only for this email address.`;
    const { error } = await new Resend(apiKey).emails.send({ from, to: opts.to, subject, html, text });
    if (error) {
      console.error("[workspace] invitation email failed:", error.message);
      return { sent: false as const };
    }
    return { sent: true as const };
  } catch (err) {
    console.error("[workspace] invitation email error", err);
    return { sent: false as const };
  }
}

/** Tells the SmartNexera owner that a customer reported a Fawran transfer to check. Never throws. */
export async function sendPaymentSubmittedEmail(opts: {
  companyName: string;
  reference: string;
  amount: string;
  localAmount: string;
  months: number;
  seats: number;
  adminUrl: string;
}) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { sent: false as const };
  try {
    const { getRecipient } = await import("@/lib/notify");
    const to = await getRecipient();
    if (!to) return { sent: false as const };
    const from = process.env.EMAIL_FROM || "SmartNexera <onboarding@resend.dev>";
    const rows: [string, string][] = [
      ["Company", opts.companyName],
      ["Fawran reference", opts.reference],
      ["Amount", `${opts.localAmount} (${opts.amount})`],
      ["Period", `${opts.months} month(s), ${opts.seats} seat(s)`],
    ];
    const html = `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;color:#0B1020">
<p>A customer reported a Fawran payment. Check your bank account, then confirm or reject it in the dashboard. Paid access starts only after you confirm.</p>
<table style="border-collapse:collapse;font-size:14px">${rows.map(([k, v]) => `<tr><td style="padding:6px 12px;color:#64748b">${esc(k)}</td><td style="padding:6px 12px">${esc(v)}</td></tr>`).join("")}</table>
<p><a href="${esc(opts.adminUrl)}" style="display:inline-block;background:#2563EB;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;font-weight:bold">Review payment</a></p>
</body></html>`;
    const text = `A customer reported a Fawran payment. Paid access starts only after you confirm.\n\n${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\nReview: ${opts.adminUrl}`;
    const { error } = await new Resend(apiKey).emails.send({
      from,
      to,
      subject: `Fawran payment to confirm: ${opts.companyName}`.slice(0, 150),
      html,
      text,
    });
    if (error) console.error("[workspace] payment email failed:", error.message);
    return { sent: !error };
  } catch (err) {
    console.error("[workspace] payment email error", err);
    return { sent: false as const };
  }
}
