"use client";

import { useState } from "react";
import { deleteCustomer } from "@/app/app/desk-actions";
import { inputClass } from "@/components/admin/ui";

export function CopyLink({ path, copy, copied }: { path: string; copy: string; copied: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="flex gap-2">
      <input readOnly value={path} dir="ltr" onFocus={(e) => e.currentTarget.select()} className={`${inputClass} min-w-0`} aria-label={copy} />
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(path);
            setDone(true);
            setTimeout(() => setDone(false), 2000);
          } catch {
            // The link stays visible, so it can still be copied by hand.
          }
        }}
        className="shrink-0 rounded-lg border border-white/15 px-3 py-2 text-sm hover:bg-white/5"
      >
        {done ? copied : copy}
      </button>
    </div>
  );
}

/** Two steps, because everything about the customer goes with them. */
export function DeleteCustomer({ id, labels }: { id: string; labels: { delete: string; deleteSure: string; deleteYes: string; keep: string } }) {
  const [sure, setSure] = useState(false);
  if (!sure) return <button type="button" onClick={() => setSure(true)} className="py-2 text-sm text-red-300 hover:underline">{labels.delete}</button>;
  return (
    <form action={deleteCustomer} className="rounded-xl border border-red-500/40 p-4">
      <input type="hidden" name="id" value={id} />
      <p className="mb-3 text-sm">{labels.deleteSure}</p>
      <div className="flex gap-2">
        <button type="submit" className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold hover:bg-red-700">{labels.deleteYes}</button>
        <button type="button" onClick={() => setSure(false)} className="rounded-lg border border-white/15 px-4 py-2 text-sm hover:bg-white/5">{labels.keep}</button>
      </div>
    </form>
  );
}
