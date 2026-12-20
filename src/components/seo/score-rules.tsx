import { SCORE_BASE } from "@/lib/seo/analyze";

/** The documented scoring rules, shown wherever a health score appears. */
export function ScoreRules() {
  return (
    <details className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm">
      <summary className="cursor-pointer font-semibold">How the SEO health score works</summary>
      <div className="mt-2 space-y-1 text-slate-300">
        <p>The score is SmartNexera&apos;s own checklist score from the latest audit. It is <strong>not</strong> Google&apos;s ranking score and does not predict rankings.</p>
        <p>Each issue type deducts <em>base × (0.5 + 0.5 × share of crawled pages affected)</em>; site-wide issues (for example a missing sitemap) count as fully affected. Bases: Critical {SCORE_BASE.critical}, High {SCORE_BASE.high}, Medium {SCORE_BASE.medium}, Low {SCORE_BASE.low}. Score = 100 − deductions, minimum 0. Category scores use the same rule.</p>
        <p>Status: <span className="text-emerald-300">90–100 Excellent</span> · <span className="text-cyan">75–89 Good</span> · <span className="text-amber-200">50–74 Needs Improvement</span> · <span className="text-red-300">0–49 Critical</span>.</p>
        <p>Priority of each issue: <strong>Critical</strong> (blocks indexing or security), <strong>High</strong> (clear ranking or visitor impact), <strong>Medium</strong> (worth fixing soon), <strong>Low</strong> (good practice).</p>
        <p className="text-xs text-slate-500">Security score: 100 minus 25 per critical, 12 per high, 6 per medium and 2 per low open finding.</p>
      </div>
    </details>
  );
}
