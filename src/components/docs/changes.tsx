import type { Comparison } from "@/lib/docmaster/types";
import type { DmDictionary } from "@/lib/docmaster/i18n";

/** Line by line differences. Changed figures carry a label, not only a colour. */
export function Changes({ c, t }: { c: Comparison; t: DmDictionary }) {
  if (c.same) return <p className="text-sm text-slate-400">{t.quality.none}</p>;
  return (
    <div>
      <p className="mb-2 text-xs text-slate-400">{t.quality.changed}: {c.changed} · {t.quality.added}: {c.added} · {t.quality.removed}: {c.removed}</p>
      <ul className="space-y-2">
        {c.changes.map((x, i) => (
          <li key={i} className={`rounded-lg border p-2.5 text-sm ${x.numbers ? "border-amber-500/40 bg-amber-500/5" : "border-white/10"}`}>
            {x.numbers && <p className="mb-1 text-xs font-semibold text-amber-300">{t.quality.figuresChanged}</p>}
            {x.before && <p dir="auto" className="whitespace-pre-wrap break-words text-slate-400"><span className="me-2 text-xs text-slate-500">{t.quality.before}</span><del className="decoration-red-400/70">{x.before}</del></p>}
            {x.after && <p dir="auto" className="whitespace-pre-wrap break-words"><span className="me-2 text-xs text-slate-500">{t.quality.after}</span><ins className="no-underline">{x.after}</ins></p>}
          </li>
        ))}
      </ul>
      {c.cut && <p className="mt-2 text-xs text-slate-500">{t.quality.more}</p>}
    </div>
  );
}
