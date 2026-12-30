import Link from "next/link";
import type { ReactNode } from "react";
import type { DeskDictionary } from "@/lib/desk/i18n";
import type { WorkspaceDictionary } from "@/lib/workspace/i18n";
import { formatWhen, replyText, waUrl, type RequestStatus } from "@/lib/desk/messages";
import type { Locale } from "@/lib/i18n/config";
import { AppFlash } from "@/components/workspace/flash";
import { answerRequest } from "@/app/app/desk-actions";
import { inputClass } from "@/components/admin/ui";

export const quietButton = "inline-flex min-h-10 items-center justify-center rounded-lg border border-white/15 px-3 py-2 text-sm hover:bg-white/5";
export const mainButton = "inline-flex min-h-10 items-center justify-center rounded-lg bg-brand px-4 py-2 text-sm font-semibold hover:bg-brand-600";
export const waButton = "inline-flex min-h-10 items-center justify-center rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold hover:bg-emerald-700";

type Search = Record<string, string | string[] | undefined>;

export function DeskFlash({ sp, d, t, locale }: { sp: Search; d: DeskDictionary; t: WorkspaceDictionary["app"]; locale: Locale }) {
  const own = typeof sp.error === "string" ? d.errors[sp.error] : undefined;
  if (own) return <p className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300" role="alert">{own}</p>;
  return <AppFlash searchParams={sp} t={t} locale={locale} />;
}

export function Tabs({ items, active }: { items: { href: string; key: string; label: string }[]; active: string }) {
  return (
    <div className="mb-4 flex flex-wrap gap-2 text-sm">
      {items.map((i) => (
        <Link key={i.key} href={i.href} aria-current={i.key === active ? "page" : undefined} className={`rounded-lg px-3 py-2 ${i.key === active ? "bg-white/10 font-semibold" : "text-slate-400 hover:text-white"}`}>{i.label}</Link>
      ))}
    </div>
  );
}

const colors: Record<string, string> = {
  new: "bg-cyan/15 text-cyan",
  suggested: "bg-amber-500/15 text-amber-300",
  confirmed: "bg-emerald-500/15 text-emerald-300",
  replied: "bg-emerald-500/15 text-emerald-300",
  declined: "bg-slate-500/20 text-slate-300",
  closed: "bg-slate-500/20 text-slate-300",
  late: "bg-red-500/15 text-red-300",
};
export function Pill({ kind, children }: { kind: string; children: ReactNode }) {
  return <span className={`inline-block shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${colors[kind] ?? colors.closed}`}>{children}</span>;
}

/** Phone numbers read left to right in Arabic too. */
export const Phone = ({ value }: { value: string }) => <a href={`tel:+${value}`} dir="ltr" className="text-cyan hover:underline">+{value}</a>;

export type RequestRow = {
  id: string; reference: string; customer_id: string; customer_name: string; service_name_en: string; service_name_ar: string | null;
  starts_at: string; suggested_at: string | null; note: string | null; locale: Locale; status: RequestStatus; fd_customers: { phone: string } | null;
};
export const REQUEST_COLUMNS = "id, reference, customer_id, customer_name, service_name_en, service_name_ar, starts_at, suggested_at, note, locale, status, fd_customers(phone)";

export const serviceName = (r: { service_name_en: string; service_name_ar: string | null }, locale: Locale) => (locale === "ar" && r.service_name_ar) || r.service_name_en;

export function RequestCard({ r, d, locale, salon, timeZone, writable, highlight = false }: {
  r: RequestRow; d: DeskDictionary; locale: Locale; salon: string; timeZone: string; writable: boolean; highlight?: boolean;
}) {
  const t = d.requests;
  const active = r.status === "suggested" && r.suggested_at ? r.suggested_at : r.starts_at;
  const late = new Date(active) <= new Date();
  const phone = r.fd_customers?.phone;
  const text = replyText({
    name: r.customer_name, salon, service: serviceName(r, r.locale), status: r.status,
    when: formatWhen(r.starts_at, r.locale, timeZone), suggested: r.suggested_at ? formatWhen(r.suggested_at, r.locale, timeZone) : null,
  }, r.locale);
  const button = (action: string, label: string, cls: string) => (
    <form action={answerRequest}>
      <input type="hidden" name="id" value={r.id} />
      <button type="submit" name="action" value={action} className={cls}>{label}</button>
    </form>
  );
  const open = r.status === "new" || r.status === "suggested";
  return (
    <li className={`rounded-xl border p-4 ${highlight ? "border-emerald-500/40 bg-emerald-500/5" : "border-white/10 bg-white/[0.03]"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words font-semibold"><Link href={`/app/desk/customers/${r.customer_id}`} className="hover:underline">{r.customer_name}</Link></p>
          <p className="break-words text-sm text-slate-300">{serviceName(r, locale)}</p>
        </div>
        <Pill kind={r.status}>{t.status[r.status]}</Pill>
      </div>
      <p className="mt-2 text-sm"><span className="text-slate-400">{t.asked}:</span> {formatWhen(r.starts_at, locale, timeZone)}</p>
      {r.status === "suggested" && r.suggested_at && <p className="text-sm"><span className="text-slate-400">{t.suggestedTime}:</span> {formatWhen(r.suggested_at, locale, timeZone)}</p>}
      {open && late && <p className="mt-1"><Pill kind="late">{t.late}</Pill></p>}
      {r.note && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-300">{r.note}</p>}
      <p className="mt-2 text-xs text-slate-400">{phone && <><Phone value={phone} /> · </>}{r.reference}</p>
      {highlight && <p className="mt-3 text-sm text-emerald-200">{t.tellCustomer}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {phone && <a href={waUrl(phone, text)} target="_blank" rel="noopener noreferrer" className={r.status === "new" ? quietButton : waButton}>{r.status === "new" ? t.whatsappAsk : t.whatsapp}</a>}
        {writable && open && !late && button("confirm", r.status === "suggested" ? t.confirmSuggested : t.confirm, mainButton)}
        {writable && open && button("decline", t.decline, quietButton)}
        {writable && r.status === "confirmed" && !late && button("decline", t.cancel, quietButton)}
      </div>
      {writable && r.status !== "declined" && (open || !late) && (
        <details className="mt-3">
          <summary className="cursor-pointer py-1 text-sm text-cyan">{t.suggest}</summary>
          <form action={answerRequest} className="mt-2 flex flex-wrap items-end gap-2">
            <input type="hidden" name="id" value={r.id} />
            <input type="hidden" name="action" value="suggest" />
            <label className="min-w-0 flex-1 basis-52"><span className="mb-1 block text-xs text-slate-400">{t.newTime}</span><input type="datetime-local" name="time" required className={inputClass} /></label>
            <button type="submit" className={mainButton}>{t.send}</button>
          </form>
        </details>
      )}
    </li>
  );
}

/** Name and phone, shared by the enquiry and follow-up forms. */
export function PersonFields({ d }: { d: DeskDictionary }) {
  return (
    <>
      <label className="block"><span className="mb-1 block text-xs text-slate-400">{d.name}</span><input name="name" required maxLength={120} className={inputClass} /></label>
      <label className="block"><span className="mb-1 block text-xs text-slate-400">{d.phone}</span><input name="phone" type="tel" inputMode="tel" required maxLength={30} dir="ltr" className={inputClass} /></label>
    </>
  );
}
