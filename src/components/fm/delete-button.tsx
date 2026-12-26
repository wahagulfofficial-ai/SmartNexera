"use client";

import { useState } from "react";
import { deleteDocument, deleteRecord } from "@/app/app/fm-actions";

/** Deleting takes two taps, so nothing is lost by a slip on a phone. */
export function DeleteButton({ kind, id, label }: { kind: "job" | "observation" | "equipment" | "contractor" | "checklist" | "report" | "document"; id: string; label: string }) {
  const [sure, setSure] = useState(false);
  const style = "rounded-lg border border-red-500/40 px-3 py-2 text-sm text-red-300 hover:bg-red-500/10";
  if (!sure) return <button type="button" onClick={() => setSure(true)} className={style}>{label}</button>;
  return (
    <form action={kind === "document" ? deleteDocument : deleteRecord} className="inline">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <button type="submit" className={`${style} bg-red-500/20 font-semibold`} onBlur={() => setSure(false)} autoFocus>{label}?</button>
    </form>
  );
}
