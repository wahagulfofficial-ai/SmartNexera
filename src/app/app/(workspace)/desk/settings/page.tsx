import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { deskSettings, requireDesk } from "@/lib/desk/server";
import { minutesToTime } from "@/lib/desk/time";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { Card, Field, inputClass } from "@/components/admin/ui";
import { DeskFlash, mainButton, quietButton } from "@/components/desk/ui";
import { CopyLink } from "@/components/desk/client";
import { addService, changeService, saveBookingPage, saveHours } from "../../../desk-actions";

export const metadata: Metadata = { title: "Settings" };

export default async function DeskSettingsPage({ searchParams }: PageProps<"/app/desk/settings">) {
  const sp = await searchParams;
  const ctx = await requireDesk();
  const { supabase, workspace, locale, d, writable, isAdmin } = ctx;
  if (!isAdmin) redirect("/app?error=forbidden");
  const s = await deskSettings(ctx);
  const t = d.settings;
  const [{ data: services }, { data: hours }, h] = await Promise.all([
    supabase.from("fd_services").select("id, name_en, name_ar, active").eq("workspace_id", workspace.id).order("name_en"),
    supabase.from("fd_hours").select("weekday, closed, open_min, close_min").eq("workspace_id", workspace.id),
    headers(),
  ]);
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const link = `${h.get("x-forwarded-proto") ?? "https"}://${host}/book/${s.slug}`;
  // 1 to 7 March 2026 run from Sunday to Saturday.
  const dayName = new Intl.DateTimeFormat(locale === "ar" ? "ar-QA" : "en-GB", { weekday: "long", timeZone: "UTC" });

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold">{t.title}</h1>
      <DeskFlash sp={sp} d={d} t={getWorkspaceDictionary(locale).app} locale={locale} />
      {!writable && <p className="text-sm text-amber-200">{d.readOnly}</p>}
      <Card>
        <h2 className="mb-1 font-semibold">{t.page}</h2>
        {s.booking_enabled && (
          <div className="mb-5 mt-3">
            <p className="mb-2 text-sm text-slate-400">{t.pageHint}</p>
            <CopyLink path={link} copy={t.copy} copied={t.copied} />
            <a href={`/${locale}/book/${s.slug}`} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block py-1 text-sm text-cyan hover:underline">{t.open}</a>
          </div>
        )}
        <form action={saveBookingPage} className="mt-3 space-y-3">
          <label className="flex items-center gap-3 py-1"><input type="checkbox" name="enabled" defaultChecked={s.booking_enabled} className="h-5 w-5 accent-cyan" /> {t.on}</label>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t.link}><input name="slug" required defaultValue={s.slug} maxLength={50} dir="ltr" autoCapitalize="none" className={inputClass} /></Field>
            <Field label={t.whatsapp}><input name="whatsapp" type="tel" defaultValue={s.whatsapp ? `+${s.whatsapp}` : ""} maxLength={30} dir="ltr" className={inputClass} /></Field>
          </div>
          <Field label={t.alert} hint={t.alertHint}><input name="alert" type="email" defaultValue={s.alert_email ?? ""} maxLength={200} dir="ltr" className={inputClass} /></Field>
          <Field label={t.introEn}><textarea name="introEn" rows={2} maxLength={400} defaultValue={s.intro_en ?? ""} dir="ltr" className={inputClass} /></Field>
          <Field label={t.introAr}><textarea name="introAr" rows={2} maxLength={400} defaultValue={s.intro_ar ?? ""} dir="rtl" className={inputClass} /></Field>
          {writable && <button type="submit" className={mainButton}>{t.save}</button>}
        </form>
      </Card>

      <section id="services" className="scroll-mt-6">
        <Card>
          <h2 className="mb-3 font-semibold">{t.services}</h2>
          {!services?.length ? <p className="mb-4 text-sm text-slate-400">{t.noServices}</p> : (
            <ul className="mb-5 divide-y divide-white/10">
              {services.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className={`min-w-0 break-words ${v.active ? "" : "text-slate-500"}`}>{v.name_en}{v.name_ar && v.name_ar !== v.name_en && <span className="text-slate-400"> · {v.name_ar}</span>}</span>
                  {writable && (
                    <form action={changeService} className="flex items-center gap-2">
                      <input type="hidden" name="id" value={v.id} />
                      <button type="submit" name="action" value={v.active ? "hide" : "show"} aria-pressed={v.active} className={`${quietButton} ${v.active ? "text-emerald-300" : "text-slate-400"}`}>{t.shown} {v.active ? "✓" : "✕"}</button>
                      <button type="submit" name="action" value="remove" className={quietButton}>{t.remove}</button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
          {writable && (
            <form action={addService} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
              <Field label={t.nameEn}><input name="nameEn" maxLength={100} dir="ltr" className={inputClass} /></Field>
              <Field label={t.nameAr}><input name="nameAr" maxLength={100} dir="rtl" className={inputClass} /></Field>
              <button type="submit" className={mainButton}>{t.addService}</button>
            </form>
          )}
        </Card>
      </section>

      <section id="hours" className="scroll-mt-6">
        <Card>
          <h2 className="mb-3 font-semibold">{t.hours}</h2>
          <form action={saveHours}>
            <div className="divide-y divide-white/10">
              {[0, 1, 2, 3, 4, 5, 6].map((w) => {
                const r = hours?.find((x) => x.weekday === w) ?? { closed: false, open_min: 540, close_min: 1260 };
                const name = dayName.format(new Date(Date.UTC(2026, 2, 1 + w)));
                return (
                  <div key={w} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
                    <span className="w-24 font-medium">{name}</span>
                    <input type="time" name={`open${w}`} defaultValue={minutesToTime(r.open_min)} aria-label={`${name}, ${t.from}`} className={`${inputClass} w-32!`} />
                    <input type="time" name={`close${w}`} defaultValue={r.close_min === 1440 ? "00:00" : minutesToTime(r.close_min)} aria-label={`${name}, ${t.to}`} className={`${inputClass} w-32!`} />
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name={`closed${w}`} defaultChecked={r.closed} className="h-5 w-5 accent-cyan" /> {t.closed}</label>
                  </div>
                );
              })}
            </div>
            {writable && <button type="submit" className={`${mainButton} mt-4`}>{t.save}</button>}
          </form>
        </Card>
      </section>
      <div className="flex flex-wrap gap-2">
        <Link href="/app/team" className={quietButton}>{t.staff}</Link>
        <Link href="/app/settings" className={quietButton}>{t.business}</Link>
      </div>
    </div>
  );
}
