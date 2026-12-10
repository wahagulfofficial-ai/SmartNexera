/* eslint-disable @next/next/no-img-element */
import { requireAdmin } from "@/lib/admin/auth";
import { Card, Field, Flash, LocalizedFields, PageHeader, SubmitButton, inputClass } from "@/components/admin/ui";
import { defaultSettings, type SiteSettings } from "@/lib/content";
import { formatWhatsAppDisplay, whatsappLink } from "@/lib/whatsapp";
import { saveSettings } from "../../actions";

export default async function SettingsAdmin({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase } = await requireAdmin();
  const [{ data }, { data: notif }] = await Promise.all([
    supabase.from("site_settings").select("key, value"),
    supabase.from("private_settings").select("value").eq("key", "notificationEmail").maybeSingle(),
  ]);
  const notificationEmail = typeof notif?.value === "string" ? notif.value : "";
  const emailReady = Boolean(process.env.RESEND_API_KEY);
  const s: SiteSettings = { ...defaultSettings };
  for (const row of data ?? []) (s as Record<string, unknown>)[row.key] = row.value;
  const wa = s.whatsappNumber || defaultSettings.whatsappNumber;

  const localized = (key: "address" | "heroTitle" | "heroDescription") =>
    Object.fromEntries(Object.entries((s[key] as Record<string, string> | null) ?? {}).map(([l, v]) => [l, { [key]: v }]));
  const merge = (...objs: Record<string, Record<string, string>>[]) => {
    const out: Record<string, Record<string, string>> = {};
    for (const o of objs) for (const [l, v] of Object.entries(o)) out[l] = { ...(out[l] ?? {}), ...v };
    return out;
  };

  return (
    <>
      <PageHeader title="Website settings" />
      <Flash searchParams={sp} />
      <form action={saveSettings} className="space-y-5">
        <Card className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Field label="WhatsApp number" hint={`International format. Currently: ${formatWhatsAppDisplay(wa)}`}>
            <input name="whatsappNumber" defaultValue={wa} required className={inputClass} dir="ltr" />
          </Field>
          <Field label="Site name">
            <input name="siteName" defaultValue={s.siteName} className={inputClass} />
          </Field>
          <Field label="Contact email">
            <input name="contactEmail" type="email" defaultValue={s.contactEmail} className={inputClass} />
          </Field>
          <Field
            label="Send new inquiries to"
            hint={`Private: never shown on the website. Every form and chatbot lead is emailed here.${emailReady ? "" : " Email sending is off until RESEND_API_KEY is set in Vercel."}`}
          >
            <input name="notificationEmail" type="email" defaultValue={notificationEmail} placeholder={process.env.LEAD_NOTIFICATION_EMAIL ? "Using LEAD_NOTIFICATION_EMAIL" : "inbox@example.com"} className={inputClass} />
          </Field>
          <p className="text-xs text-slate-500 md:col-span-3">
            Test link: <a href={whatsappLink(wa)} target="_blank" rel="noopener noreferrer" className="break-all text-[#25D366] underline">{whatsappLink(wa)}</a>
          </p>
        </Card>

        <Card className="grid grid-cols-1 items-start gap-4 md:grid-cols-3">
          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-400">Logo</p>
            {s.logoUrl ? <img src={s.logoUrl} alt="Logo" className="h-12 w-auto rounded bg-white/5 p-1" /> : <p className="text-sm text-slate-500">Using the default SmartNexera logo.</p>}
          </div>
          <Field label="Upload logo" hint="PNG, JPG, WEBP or SVG, max 2 MB">
            <input type="file" name="logo" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="text-sm" />
          </Field>
          <div className="space-y-3">
            <Field label="Or logo URL"><input name="logoUrl" defaultValue={s.logoUrl ?? ""} className={inputClass} /></Field>
            {s.logoUrl && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="removeLogo" /> Use default logo</label>}
          </div>
        </Card>

        <Card className="grid grid-cols-1 gap-4 md:grid-cols-5">
          {(["instagram", "facebook", "linkedin", "x", "tiktok"] as const).map((k) => (
            <Field key={k} label={k}>
              <input name={`social.${k}`} defaultValue={s.socials?.[k] ?? ""} placeholder="https://" className={inputClass} />
            </Field>
          ))}
        </Card>

        <div>
          <h2 className="mb-3 font-semibold">Content</h2>
          <p className="mb-3 text-sm text-slate-400">Hero title and description are optional overrides for the homepage. Leave empty to use the default text.</p>
          <LocalizedFields
            values={merge(localized("address"), localized("heroTitle"), localized("heroDescription"))}
            fields={[
              { name: "address", label: "Address / location" },
              { name: "heroTitle", label: "Homepage headline (use a full stop to split the two lines)" },
              { name: "heroDescription", label: "Homepage description", type: "textarea", rows: 3 },
            ]}
          />
        </div>
        <SubmitButton>Save settings</SubmitButton>
      </form>
    </>
  );
}
