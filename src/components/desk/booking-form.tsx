"use client";

import { startTransition, useActionState, useCallback, useState } from "react";
import type { BookState } from "@/app/(booking)/[locale]/book/[slug]/actions";

const input = "w-full rounded-lg border border-white/20 bg-navy-800 px-3 py-3 text-base text-white focus:border-cyan focus:outline-none";
const label = "mb-1.5 block text-sm font-medium";

type Labels = Record<"service" | "choose" | "day" | "time" | "name" | "phone" | "note" | "send" | "sending" | "privacy" | "doneTitle" | "done" | "reference" | "another" | "whatsapp", string> & { errors: Record<string, string> };

export function BookingForm({ action, services, days, labels: t, whatsapp }: {
  action: (prev: BookState, formData: FormData) => Promise<BookState>;
  services: { id: string; label: string }[];
  days: { value: string; label: string; times: { value: string; label: string }[] }[];
  labels: Labels;
  whatsapp: string | null;
}) {
  const [state, submit, pending] = useActionState(action, {});
  // What was typed is kept in state, so an error never empties the form.
  const [f, setF] = useState(() => {
    const v = state.values;
    return {
      service: services.some((s) => s.id === v?.service) ? v!.service : services.length === 1 ? services[0].id : "",
      day: days.some((d) => d.value === v?.day) ? v!.day : days[0].value,
      time: v?.time ?? "", name: v?.name ?? "", phone: v?.phone ?? "", note: v?.note ?? "",
    };
  });
  const [seen, setSeen] = useState<string>();
  // On a slow phone people start typing before the page is ready: take over what is already there.
  const adopt = useCallback((form: HTMLFormElement | null) => {
    if (!form) return;
    const data = new FormData(form);
    setF((p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, String(data.get(k) ?? v)])) as typeof p);
  }, []);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));
  const times = days.find((d) => d.value === f.day)?.times ?? [];

  if (state.reference && state.reference !== seen) {
    return (
      <div role="status" className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5">
        <h2 className="mb-2 text-xl font-semibold">{t.doneTitle}</h2>
        <p className="mb-4">{t.done}</p>
        <p className="mb-5 text-sm">{t.reference}: <strong dir="ltr" className="font-mono text-base">{state.reference}</strong></p>
        <div className="flex flex-wrap gap-3">
          {whatsapp && <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-emerald-600 px-4 py-3 font-semibold hover:bg-emerald-700">{t.whatsapp}</a>}
          <button type="button" onClick={() => { setSeen(state.reference); setF((p) => ({ ...p, time: "", note: "" })); }} className="rounded-lg border border-white/20 px-4 py-3 hover:bg-white/5">{t.another}</button>
        </div>
      </div>
    );
  }

  return (
    <form
      ref={adopt}
      action={submit}
      onSubmit={(e) => {
        // React empties a form after its action, which would clear the chosen time after an error.
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => submit(data));
      }}
      className="space-y-5"
    >
      <label className="block"><span className={label}>{t.service}</span>
        <select name="service" required value={f.service} onChange={set("service")} className={input}>
          <option value="" disabled>{t.choose}</option>
          {services.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </label>
      <label className="block"><span className={label}>{t.day}</span>
        <select name="day" required value={f.day} onChange={(e) => setF((p) => ({ ...p, day: e.target.value, time: "" }))} className={input}>
          {days.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
        </select>
      </label>
      <fieldset>
        <legend className={label}>{t.time}</legend>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {times.map((x) => (
            <label key={x.value} className="cursor-pointer rounded-lg border border-white/20 px-2 py-3 text-center text-sm tabular-nums has-checked:border-cyan has-checked:bg-cyan/15 has-checked:font-semibold has-focus-visible:outline-2 has-focus-visible:outline-cyan">
              <input type="radio" name="time" required value={x.value} checked={f.time === x.value} onChange={set("time")} className="sr-only" />{x.label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block"><span className={label}>{t.name}</span><input name="name" required minLength={2} maxLength={120} autoComplete="name" value={f.name} onChange={set("name")} className={input} /></label>
      <label className="block"><span className={label}>{t.phone}</span><input name="phone" type="tel" inputMode="tel" required maxLength={30} autoComplete="tel" dir="ltr" value={f.phone} onChange={set("phone")} className={input} /></label>
      <label className="block"><span className={label}>{t.note}</span><textarea name="note" rows={3} maxLength={500} value={f.note} onChange={set("note")} className={input} /></label>
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      {state.error && <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">{t.errors[state.error] ?? t.errors.error}</p>}
      <button type="submit" disabled={pending} className="w-full rounded-lg bg-brand px-4 py-3.5 text-base font-semibold hover:bg-brand-600 disabled:opacity-60">{pending ? t.sending : t.send}</button>
      <p className="text-sm text-slate-400">{t.privacy}</p>
    </form>
  );
}
