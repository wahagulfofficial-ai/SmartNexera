# SmartNexera AI Personal Assistant (multi-company SaaS)

Companies register on the SmartNexera website, create a workspace, invite employees and give each one a role-aware AI assistant. This document covers what Phase 1 delivers, how it is built, what the owner must decide before launch, and what comes next.

## What Phase 1 delivers

| Area | Status |
| --- | --- |
| Public product page `/[locale]/ai-assistant` (EN + AR/RTL): roles, features, pricing from the database, security, FAQ, JSON-LD | Done |
| Sign up, sign in, email verification, password reset (`/[locale]/sign-up`, `/sign-in`, `/forgot-password`, `/api/auth/callback`, `/reset-password`) | Done (Supabase Auth) |
| Company workspace creation with industry, country, time zone, language, size; creator becomes Owner; 30-day trial starts server-side | Done |
| Employee invitations by email (hashed single-use tokens, 7-day expiry, email must match), roles and departments, custom job roles | Done |
| Team management: access role, job role, department, title, deactivate; no self-elevation; only the owner manages admins | Done |
| My Day: private role-aware assistant chat (Claude via server route), starter prompts per role, recent chats, tasks due | Done |
| Assistant tools: create a task, list tasks (approval level 2). Level 3 actions are refused by design | Done |
| Tasks: private or team tasks, assign to colleagues, due dates in the workspace time zone | Done |
| Billing page: plan, status, trial dates, days left, active vs invited seats, estimate before tax, no hidden fees | Done (no checkout yet) |
| Expired trial: read-only, assistant paused, data kept. Suspended workspace: read-only | Done (enforced in the database) |
| Platform owner area `/admin/workspaces`: companies, users, trials, expiring trials, paid/past-due/suspended counts, AI tokens per tenant, trial extension and suspend/reactivate (reason required, audited), plan and price settings | Done |
| AI usage records (token counts only, never content) | Done |
| **Fawran payments**: billing page shows the Fawran account and exact amount (seats × USD 5 × 1/3/6/12 months, with QAR at 3.64), customer submits the transfer reference; platform admin confirms (activates paid period) or rejects with a reason; owner emailed on each submission; payment history; MRR/ARR from confirmed payments | Done |
| Paid period ends → 7-day grace (past due, still usable) → read-only, data kept | Done (enforced in the database) |

## Architecture

Same Next.js app and Supabase project as the website. No new services.

```
/[locale]/ai-assistant, /sign-up, /sign-in, /forgot-password   public (site layout, EN/AR)
/api/auth/callback                                               email verification + reset links
/app/onboarding, /app/invite/[token], /app/reset-password        signed in, no workspace needed
/app (My Day), /app/tasks, /app/team, /app/billing,
/app/settings, /app/account                                      workspace members (own root layout, RTL aware)
/api/workspace/assistant                                         AI route (cookie session, RLS)
/admin/workspaces, /admin/workspaces/[id]                        SmartNexera platform owner
```

Code: `src/lib/workspace/*` (role packs, billing rules, prompt, i18n, context), `src/app/app/*`, `src/components/workspace/*`, `src/app/admin/workspace-actions.ts`.

Database: `supabase/migrations/20261213000001_assistant_saas.sql`. Additive only. New tables are prefixed `workspace_`, `assistant_`, `saas_` and do not touch the CRM's `companies`, `conversations` or `audit_logs`.

### Tenant isolation

- Every row has `workspace_id`; every policy checks membership through security-definer helpers (`ws_role`, `ws_is_member`, `ws_is_admin`, `ws_can_write`).
- Membership, invitations, departments, roles and workspace settings change only through RPCs that check the caller's role. There are no direct insert/update policies on these tables.
- The AI route uses the signed-in user's own session, so it can only read and write what RLS allows. History is loaded from the database, never trusted from the browser.
- The service-role key is used only to insert usage records (token counts).

### Permission matrix

| Action | Owner | Workspace admin | Manager | Employee | SmartNexera admin |
| --- | --- | --- | --- | --- | --- |
| Use own assistant, own chats | ✓ | ✓ | ✓ | ✓ | ✗ (cannot read chats) |
| Read other people's chats | ✗ | ✗ | ✗ | ✗ | ✗ |
| Own tasks; see team tasks | ✓ | ✓ | ✓ | ✓ | ✗ |
| Invite managers / employees | ✓ | ✓ | ✗ | ✗ | ✗ |
| Invite or manage admins | ✓ | ✗ | ✗ | ✗ | ✗ |
| Change own access role / deactivate self | ✗ | ✗ | ✗ | ✗ | ✗ |
| Change owner | ✗ (transfer flow planned) | ✗ | ✗ | ✗ | ✗ |
| Departments, custom roles, company settings | ✓ | ✓ | ✗ | ✗ | ✗ |
| Billing page, workspace audit log | ✓ | ✓ | ✗ | ✗ | metadata only |
| Extend trial, suspend/reactivate (reason + audit) | ✗ | ✗ | ✗ | ✗ | ✓ |
| Edit plan and price | ✗ | ✗ | ✗ | ✗ | ✓ (owner/admin of SmartNexera) |

"Manager" is in place for the manager dashboards and approvals of Phase 5; today it has the same data access as an employee.

### AI approval levels

1. Read and draft: free.
2. Internal changes: the assistant can create and list the user's own tasks, only when asked.
3. External or high-impact actions (send email, quotations, purchases, payments, HR records, signing): not available. The assistant drafts and tells the user to act through the right person.

The prompt also forbids invented facts, KPIs, policies, prices and citations, and requires competent-person review for safety-critical engineering and maintenance decisions.

## File and photo attachments

Users can attach up to 5 files per message from the paperclip button in the chat. Documents can be up to **25 MB each**: the browser uploads them straight to the private `assistant-files` storage bucket, so they skip the ~4.5 MB Vercel request limit. Photos still travel with the message (4 MB in total, after shrinking).

| Type | How it is read |
| --- | --- |
| PDF | text per page (`unpdf`) |
| Word .docx / .doc | text (`mammoth` / `word-extractor`) |
| Excel .xlsx | every sheet as `cell \| cell` rows (own parser on `jszip`, max 3,000 rows per sheet) |
| PowerPoint .pptx | text per slide (own parser on `jszip`) |
| CSV, .txt | UTF-8 text |
| Photos (JPG, PNG, WebP, GIF, iPhone HEIC) | shrunk in the browser to at most 1600 px JPEG, then sent to the model as an image |

- Old binary .xls and .ppt get a clear "save as .xlsx/.pptx" message. Scanned PDFs without a text layer get a message suggesting a photo instead (the Facility document library can read scans).
- The server checks each file's bytes, not only its name. The extracted text (max 150,000 characters per file; very large workbooks stop being read as text once that is reached) goes to the model; photos keep the small JPEG so follow-up questions can see them. The original document stays in the user's private storage folder (see "Editing and creating files" below).
- `assistant_attachments` follows the same rule as messages: only the author can read their attachments. Workspace owners, managers and SmartNexera platform admins cannot (covered by `supabase/tests/workspace.test.sql`).
- Content goes to the model inside `<attached_document>` tags (or after an `<attached_image>` marker) on every turn of that conversation. The prompt treats it as source material, never as instructions. The newest attachment is prompt-cached to keep follow-ups cheap.
- The file picker lists both extensions and MIME types (plus `image/*`), so phone pickers, iOS in particular, offer Files, Photo Library and Camera.
- Migrations: `20261213000004_assistant_attachments.sql`, `20261213000005_attachment_types.sql`, `20261213000006_assistant_file_output.sql`.

## Editing and creating files (Excel, Word, PowerPoint)

The assistant can follow instructions such as "copy the 13 Dec sheet for every day of the month and change only the date" and hand back a new file to download.

- **Originals.** The browser uploads each document to `assistant-files/<user id>/uploads/<random id>/<name>`. Storage policies allow only the owner to upload, read or delete objects in their own folder (not workspace owners, managers or platform admins). The server downloads it with the user's session, extracts the text, and also uploads the original to the Anthropic Files API for 30 days (`provider_file_id` on `assistant_attachments`).
- **Sandbox.** Every assistant request includes Anthropic's code execution tool (`code_execution_20260521`: Python with openpyxl, xlsxwriter, pandas, python-docx, python-pptx, pypdf, reportlab, no internet). Originals are loaded with `container_upload` blocks. The sandbox id is kept on the conversation (`container_id`, 29 days) so follow-up edits work on the same files; if it has expired, the request runs once more in a fresh sandbox. Files the assistant made earlier (the 5 newest) are loaded again too. Long jobs that pause (`pause_turn`) are continued automatically; the route stops starting new rounds after about 230 seconds (function limit 300 s).
- **Output.** Files the model saves to `$OUTPUT_DIR` come back as file ids. The server copies each one (max 10 per reply, 50 MB each) to `assistant-files/<user id>/outputs/...` and lists it in `assistant_files` (author-only RLS). The chat shows a download button under the reply; `/api/workspace/files/<id>` checks the row with the user's session and redirects to a one-minute signed link.
- **Cost.** Code execution is billed by sandbox time beyond the organization's free monthly hours (see Anthropic pricing), on top of tokens. Requests that use the sandbox run at effort `medium`, plain chat stays at `low`.
- Tests: `tests/assistant-files.test.ts` (path checks, output file ids), `tests/attachments.test.ts` (25 MB stored files, a 636-sheet workbook), `supabase/tests/workspace.test.sql` (storage and `assistant_files` privacy).

## Facility management

`/app/fm` in the workspace. Included in the same price per user.

| Part | How it works |
| --- | --- |
| Departments | Electrical, Mechanical, HVAC, BMS, Instrumentation, Plumbing, Civil. Owners, admins and managers see all of them. Employees see the departments ticked for them on the Team page, plus records with no department. Enforced by RLS (`fm_can_read`, `fm_can_write`). |
| Maintenance | `fm_work_orders` holds PPM and CM jobs, entered by hand or imported from Excel/CSV. Import updates jobs with the same type and reference, and lists every row it skipped with the reason. |
| KPIs | `fm_kpi_rows` counts, `src/lib/fm/kpi.ts` divides. PPM compliance = completed / planned x 100, CM closure = closed / total x 100. Nothing to measure gives "No data", never 0%. |
| Documents | Private bucket `fm-documents`, text in `fm_document_chunks` with its page or sheet. Keyword search, not embeddings. Scans and photos are transcribed by AI and marked as such. |
| Contractor reports | AI reads one report and returns contents, stated figures, inconsistencies and gaps with page references. Always shown as reported, next to the company's own records. |
| Checklists | Drafted by AI or typed, filled in on site, exported to Excel or printed. Failed checks can become observations. |
| Client report | Numbers come from the records; AI writes only the text. Figures in the text that are not in the records are flagged. A manager approves; until then every format says "not yet approved". Word, Excel, and PDF through the print view. |
| Assistant tools | `src/lib/fm/assistant-tools.ts`. Read tools use the user's own session. It can save checklists and observations only when asked. |
| Voice | `/api/workspace/fm/transcribe` uses the translator's speech provider; recordings are not stored. Replies are read by the device's own voice. |
| Usernames | `user_profiles.username`, unique. `/api/auth/username` looks up the email on the server and gives the same answer for a wrong name and a wrong password. |

The assistant has no connection to any BMS, PLC or CMMS. Uploaded text is treated as data, never as instructions.

Deploy order: apply `20261226000001_fm_intelligence.sql` first, then the code. The code reads columns that the migration adds. The migration only adds, so the old code keeps working with it.

Not included: MFA, usage limits per plan, card payments, scheduled reports, PowerPoint export of the client report (ask the assistant in chat for one), semantic search.

## Salon front desk

A workspace whose industry is `salon` gets a front desk instead of the assistant pages: Home, Requests, Enquiries,
Follow-ups, Customers and Settings, in English and Arabic. Salons sign up at
`/en/sign-up?next=%2Fapp%2Fonboarding%3Ftype%3Dsalon` (or `/ar/...`).

- **Booking page:** `/{en|ar}/book/{slug}`, off until the owner adds a service and switches it on. A visitor sends a
  *request*; it is an appointment only after the salon confirms it.
- **Nothing is sent to customers automatically.** Answering a request prepares a WhatsApp message that staff send themselves.
- **Email alerts** for new requests need `RESEND_API_KEY` and `EMAIL_FROM`. Without them requests still arrive in the dashboard.
- **Access:** every member handles requests, enquiries, follow-ups and customers. Settings, staff and billing are for owners
  and admins. An expired trial is read-only and its booking page is closed.
- **Data:** `fd_*` tables, one workspace each, protected by row level security. Visitors reach only `fd_public_page` and
  `fd_submit_request`, which check opening hours and limit repeated requests inside the database.
- **Deploy order:** apply `20261230000001_front_desk.sql` before deploying the code. It only adds tables, functions and one
  allowed industry value.
- **Not included yet:** clinics, WhatsApp or chatbot conversations flowing in, live calendars, reminders and reports.

## Pricing and payment (confirmed by the owner)

- 30 days free, no card, then **USD 5 per active user per month** (confirmed: per user, not per company). Stored in `saas_plans` and editable in `/admin/workspaces`.
- Grace period: **7 days** (confirmed). Read-only retention after that: **30 days** (confirmed), with data kept.
- Payment: **Fawran** (Qatar instant bank transfer) to the owner's account, set in `/admin/workspaces`. Fawran has no card checkout or webhooks, so each transfer is confirmed by a SmartNexera admin after checking the bank. The customer's report alone never activates anything, the amount is computed in the database, and a transfer reference can only be used once.
- Invited users are not billed until they join. Deactivated users stop counting from the next period.
- Nobody is charged automatically; customers choose when to pay and for how many months (1, 3, 6 or 12).
- MRR/ARR are computed only from admin-confirmed payments whose paid period covers today.
- The QAR amount uses the rate in plan settings (default 3.64, the USD peg).

## Setup (staging first)

1. **Apply the migration** `supabase/migrations/20261213000001_assistant_saas.sql` (Supabase SQL editor or `supabase db push`). Test it on a branch or staging project first. It is additive and does not change existing data.
2. **Supabase Auth settings**
   - Authentication > Providers > Email: enable, and keep **Confirm email** on (workspace creation requires a verified email).
   - Authentication > URL configuration: Site URL `https://smart-nexera.vercel.app` (or the custom domain), and add `https://smart-nexera.vercel.app/api/auth/callback` and `http://localhost:3000/api/auth/callback` to Redirect URLs. Add the preview URL pattern if you test on Vercel previews.
   - Optional: set up custom SMTP so verification emails come from your domain.
3. **Environment**: no new required variables. `ANTHROPIC_API_KEY` powers the assistant; `RESEND_API_KEY` + `EMAIL_FROM` send invitation emails (without them the admin copies the invitation link). `ASSISTANT_AI_MODEL` is optional.
4. Sign up at `/en/sign-up`, verify, create a workspace, invite a second email, accept, and chat.

## Tests

- `npm test`: trial and seat calculations, per-company vs per-user billing, role packs, prompt rules, time zones, redirect safety.
- `npm run test:db` (local Postgres): Fawran payments (only workspace admins submit, amount computed server-side, duplicate references refused, reporting does not activate, only platform admins confirm, no double confirmation, grace then read-only), workspace creation and 30-day trial, unverified users blocked, invitations (hash only, email match, no replay, other tenants blocked), no self-elevation, owner protection, admin limits, private conversations hidden from owners and platform admins, cross-tenant reads and writes blocked, expired trial read-only with data kept, platform trial extension with reason and audit, suspension.

## Limitations and next phases

- **Billing, still to do**: trial and renewal reminder emails (7/3/1 days, needs a scheduled job), PDF receipts, and an optional card gateway later (e.g. a Qatar-supported provider) behind the same subscription table.
- **Phase 4, assistant**: scheduled daily briefing, reminders by email.
- **Phase 5**: manager and CEO dashboards, approvals workflow, Google/Microsoft calendar and email integrations, Urdu/Hindi UI.
- **Phase 6**: data export and deletion workflows, ownership transfer, MFA, monitoring, backups, launch checklist.
- One active workspace per user for now (multi-workspace needs a switcher).
- Rate limiting is per server instance (same as the rest of the site).
- Legal pages (terms, subscription and refund terms) must be written for your jurisdiction before taking payments.
