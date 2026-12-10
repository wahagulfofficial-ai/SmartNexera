"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Loader2, Upload } from "lucide-react";
import { csvToObjects } from "@/lib/crm/csv";
import { importLeadsAction, type ImportResult, type ImportRow } from "@/app/admin/crm-actions";
import { CONSENT_STATUSES } from "@/lib/crm/stages";
import { Card, Field, inputClass } from "@/components/admin/ui";

const KNOWN = [
  "business_name", "company", "company_name", "name", "contact_name", "full_name", "job_title", "email", "phone", "whatsapp", "mobile",
  "website", "url", "country", "city", "industry", "category", "service", "notes", "source",
];
const MAX_ROWS = 1000;
const CHUNK = 100;

export function Importer({ sources }: { sources: { key: string; label: string }[] }) {
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [fileName, setFileName] = useState("");
  const [sourceKey, setSourceKey] = useState("csv_import");
  const [consent, setConsent] = useState("unknown");
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const columns = rows.length ? Object.keys(rows[0]) : [];
  const recognised = columns.filter((c) => KNOWN.includes(c));

  async function onFile(file: File | undefined) {
    setResult(null);
    setError(null);
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return setError("The file is larger than 5 MB.");
    const parsed = csvToObjects(await file.text());
    if (parsed.length > MAX_ROWS) setError(`Only the first ${MAX_ROWS} rows will be imported. Split larger files.`);
    setRows(parsed.slice(0, MAX_ROWS));
    setFileName(file.name);
  }

  function run() {
    setError(null);
    startTransition(async () => {
      const total: ImportResult = { created: 0, merged: 0, duplicates: 0, failed: [] };
      for (let i = 0; i < rows.length; i += CHUNK) {
        try {
          const r = await importLeadsAction(rows.slice(i, i + CHUNK), { sourceKey, consent, skipDuplicates });
          total.created += r.created;
          total.merged += r.merged;
          total.duplicates += r.duplicates;
          total.failed.push(...r.failed.map((f) => ({ ...f, row: f.row + i })));
        } catch (e) {
          setError(`Import stopped at row ${i + 2}: ${(e as Error).message}`);
          break;
        }
        setProgress(Math.min(rows.length, i + CHUNK));
      }
      setResult(total);
    });
  }

  return (
    <div className="space-y-5">
      <Card>
        <p className="mb-3 text-sm text-slate-300">
          Upload a CSV with a header row. Recognised columns: <code className="text-xs text-cyan">business_name, name, job_title, email, phone, website, country, city, industry, service, notes, source</code>.
          Only import business contact details you are allowed to use. Never invent missing details.
        </p>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-white/15 px-4 py-2 text-sm hover:bg-white/5">
          <Upload className="h-4 w-4" /> Choose CSV file
          <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        {fileName && <span className="ms-3 text-sm text-slate-400">{fileName} · {rows.length} rows</span>}
      </Card>

      {error && <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">{error}</p>}

      {rows.length > 0 && !result && (
        <>
          <Card>
            <p className="mb-2 text-sm">
              Recognised columns: {recognised.length ? recognised.join(", ") : <span className="text-red-300">none. Check the header row.</span>}
            </p>
            {columns.length > recognised.length && (
              <p className="mb-3 text-xs text-slate-500">Ignored: {columns.filter((c) => !KNOWN.includes(c)).join(", ")}</p>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-400"><tr>{recognised.map((c) => <th key={c} className="px-2 py-1.5">{c}</th>)}</tr></thead>
                <tbody className="divide-y divide-white/5">
                  {rows.slice(0, 10).map((r, i) => (
                    <tr key={i}>{recognised.map((c) => <td key={c} className="max-w-48 truncate px-2 py-1.5 text-slate-300">{r[c]}</td>)}</tr>
                  ))}
                </tbody>
              </table>
              {rows.length > 10 && <p className="mt-2 text-xs text-slate-500">…and {rows.length - 10} more rows</p>}
            </div>
          </Card>
          <Card>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field label="Lead source">
                <select value={sourceKey} onChange={(e) => setSourceKey(e.target.value)} className={inputClass}>
                  {sources.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                </select>
              </Field>
              <Field label="Contact permission for these leads" hint="Use 'Unknown' unless you have a basis for every row">
                <select value={consent} onChange={(e) => setConsent(e.target.value)} className={inputClass}>
                  {CONSENT_STATUSES.filter((c) => c.key !== "opted_out").map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                </select>
              </Field>
              <label className="flex items-center gap-2 self-end pb-2 text-sm">
                <input type="checkbox" checked={skipDuplicates} onChange={(e) => setSkipDuplicates(e.target.checked)} />
                Skip rows that match an existing open lead
              </label>
            </div>
            <button
              type="button"
              disabled={pending || !recognised.length}
              onClick={run}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold hover:bg-brand-600 disabled:opacity-60"
            >
              {pending && <Loader2 className="h-4 w-4 animate-spin" />}
              {pending ? `Importing… ${progress}/${rows.length}` : `Import ${rows.length} rows`}
            </button>
          </Card>
        </>
      )}

      {result && (
        <Card>
          <h2 className="mb-2 font-semibold">Import finished</h2>
          <ul className="text-sm text-slate-300">
            <li>Created: <strong>{result.created}</strong></li>
            <li>Skipped as duplicates: <strong>{result.duplicates}</strong></li>
            {result.merged > 0 && <li>Added to existing leads: <strong>{result.merged}</strong></li>}
            <li>Failed: <strong>{result.failed.length}</strong></li>
          </ul>
          {result.failed.length > 0 && (
            <ul className="mt-3 max-h-60 overflow-y-auto text-xs text-red-300">
              {result.failed.map((f) => <li key={f.row}>Row {f.row}: {f.error}</li>)}
            </ul>
          )}
          <Link href={`/admin/leads?source=${sourceKey}`} className="mt-4 inline-block text-sm text-cyan hover:underline">View imported leads</Link>
        </Card>
      )}
    </div>
  );
}
