import { SCORE_BAND_STYLE, scoreBand, stageColor, stageLabel } from "@/lib/crm/stages";

export function StageBadge({ stage }: { stage: string }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${stageColor(stage)}`}>{stageLabel(stage)}</span>;
}

export function ScoreBadge({ score }: { score: number | null | undefined }) {
  const band = scoreBand(score);
  if (!band) return <span className="text-xs text-slate-600">—</span>;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${SCORE_BAND_STYLE[band]}`}>
      {score} <span className="capitalize">{band}</span>
    </span>
  );
}

export const qatarDate = (v: string | null | undefined, withTime = false) =>
  v
    ? new Date(v).toLocaleString("en-GB", {
        timeZone: "Asia/Qatar",
        day: "2-digit",
        month: "short",
        year: "numeric",
        ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
      })
    : "—";

/** Value for <input type="datetime-local"> in Qatar time. */
export const toQatarInput = (v: string | null | undefined) => {
  if (!v) return "";
  const d = new Date(new Date(v).getTime() + 3 * 3600e3);
  return d.toISOString().slice(0, 16);
};

export function isOverdue(v: string | null | undefined) {
  return !!v && new Date(v).getTime() < Date.now();
}
