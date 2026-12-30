"use client";

import { useState } from "react";
import { inputClass } from "@/components/admin/ui";

/** A colour picker that can also stay empty, so the standard colour is used. */
export function ColorField({ name, label, value }: { name: string; label: string; value: string }) {
  const [v, setV] = useState(value);
  return (
    <div className="text-sm">
      <span className="mb-1 block text-slate-300" id={`${name}-l`}>{label}</span>
      <div className="flex gap-2">
        <input type="color" aria-labelledby={`${name}-l`} value={/^#[0-9a-f]{6}$/i.test(v) ? v : "#1e3a8a"} onChange={(e) => setV(e.target.value)} className="h-9 w-12 shrink-0 rounded border border-white/10 bg-navy" />
        <input name={name} dir="ltr" aria-labelledby={`${name}-l`} value={v} onChange={(e) => setV(e.target.value)} placeholder="#1E3A8A" pattern="#[0-9a-fA-F]{6}" maxLength={7} className={inputClass} />
      </div>
    </div>
  );
}
