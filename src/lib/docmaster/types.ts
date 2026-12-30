/** Shapes shared by the server, the screens and the document engine (services/docmaster). */

export type Step = { op: string; file?: string | null; args: Record<string, unknown>; why?: string; agent?: string; new_figures?: string[] };
export type Plan = {
  steps: Step[];
  questions: string[];
  result: string[];
  /** Which stored versions the ids in the plan stand for. */
  files: { id: string; documentId: string; version: number }[];
};
export type PlanStatus = "proposed" | "running" | "done" | "failed" | "rejected" | "replaced";

export type Change = { kind: "changed" | "added" | "removed"; before: string; after: string; numbers: boolean };
export type Comparison = { added: number; removed: number; changed: number; same: boolean; changes: Change[]; cut: boolean };

export type Quality = {
  result: "good" | "check";
  checks: { check: string; result: "ok" | "warning"; detail: string }[];
  changes: Comparison | null;
  calculations: Record<string, string | string[]>[];
};

export type OutlineItem = { id: string; type: string; text?: string; style?: string; name?: string; title?: string };
export type Analysis = {
  format: string;
  type: string;
  financial: boolean;
  language: string;
  pages: number | null;
  words: number;
  tables: number;
  warnings: string[];
  missing: string[];
  money: { tables_checked: number; problems: string[] };
  scan: { pages: number; confidence: number; uncertain: { text: string; confidence: number; page: number }[] } | null;
  outline: OutlineItem[];
  text: string;
  files?: { id: string; name: string; analysis: Analysis }[];
};

export type VersionInfo = {
  number: number;
  basedOn: number | null;
  ext: string;
  size: number;
  summary: string;
  createdAt: string;
  by: string | null;
};
export type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  plan: Plan | null;
  planStatus: PlanStatus | null;
  version: number | null;
  createdAt: string;
};

/** Everything the workspace shows for one document. */
export type DocState = {
  id: string;
  title: string;
  ext: string;
  mine: boolean;
  visibility: "private" | "team";
  favourite: boolean;
  origin: "uploaded" | "created";
  current: number;
  versions: VersionInfo[];
  /** Details of the version being looked at. */
  view: {
    number: number;
    type: string;
    language: string;
    words: number;
    pages: number | null;
    warnings: string[];
    missing: string[];
    problems: string[];
    scan: Analysis["scan"];
    sections: { id: string; text: string; level: number }[];
    files: { id: string; name: string }[];
    quality: Quality | null;
    exports: string[];
  } | null;
  messages: Message[];
  job: { id: string; kind: "analyze" | "plan" | "execute"; startedAt: string } | null;
  lastError: { code: string; message: string } | null;
  canWrite: boolean;
};

export type Brand = {
  company_name: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  tax_number: string;
  currency: string;
  vat_rate: number | null;
  color: string;
  font: string;
  logo_path: string | null;
};

export type DmPlan = {
  key: string;
  name: string;
  name_ar: string;
  description: string;
  description_ar: string;
  price_cents: number | null;
  currency: string;
  jobs_per_month: number | null;
  ai_tokens_per_month: number | null;
  storage_mb: number | null;
  max_file_mb: number;
  allow_team_sharing: boolean;
  sort: number;
  is_active: boolean;
  is_default: boolean;
};
export type Usage = { plan: DmPlan; jobs: number; ai_tokens: number; storage_bytes: number };
