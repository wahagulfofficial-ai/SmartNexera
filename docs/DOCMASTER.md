# DocMaster AI

Documents inside the customer workspace: create, edit, convert, compare and check business documents by saying what you need.

| Part | Where |
| --- | --- |
| Screens | `/app/docs` (customers), `/admin/docmaster` (platform administrators) |
| Website server | `src/app/api/workspace/docs`, `src/lib/docmaster` |
| Document engine | `services/docmaster` (Python, FastAPI). See its README |
| Database and storage | `supabase/migrations/20261231000001_docmaster.sql` |

It uses the site's own sign-in, workspaces and roles. An organisation is a workspace. Nothing that existed was replaced.

## How a request runs

1. The browser puts the file straight into private storage with a one-time link.
2. The engine checks the file (real type, macros, scripts, unsafe archives), reads it, and makes a page view.
3. The person says what they want. The AI answers with a plan. It never touches the file.
4. The server checks the plan. Figures that are in no document, message or company detail are marked, and the person must confirm them.
5. After approval, ordinary code carries out the steps on a copy. All arithmetic is done by code, never by the AI.
6. The finished file is opened again and checked: does it open, do the amounts add up, what changed.
7. The result is a new version. Undo, redo and restore only choose which version is in use. The original stays.

If any step fails, nothing is saved and the person sees why.

## Agents

The orchestrator is `pipeline.py`. Only the planner and the language agent call the AI. The rest is code.

| Agent in the brief | Here |
| --- | --- |
| Analyzer | `analyze.py` |
| Word, PDF and OCR | `word.py`, `pdf.py`, `ocr.py` |
| Invoice and quotation | `finance.py`, `create.py` |
| Excel and data | `excel.py` |
| Catalogue, presentation | `create.py`, `slides.py` |
| Language | `agents.py`, `LanguageAgent` |
| Quality control | `quality.py`, `compare.py` |
| Delivery | `convert.py`, `pipeline.py` |

## Who can see what

- A document is private to its owner until they share it with the team. Workspace admins do not see private documents either.
- Only the owner can bin, delete or share a document. Colleagues can read, edit and rename shared ones.
- The browser can't write the tables or the files. The server does, after checking the person.
- Platform administrators see counts and error codes, never titles or text.
- Download links work for one minute.

## Setup

1. **Database.** Apply `20261231000001_docmaster.sql`. It only adds things.
2. **Engine.** A second Vercel project for this repository with root directory `services/docmaster`. It builds the `Dockerfile` there. Settings:
   - `DOCMASTER_SECRET`: a long random text, 24 characters or more
   - `DOCMASTER_STORAGE_HOSTS`: the Supabase host, for example `abc.supabase.co`
   - `ANTHROPIC_API_KEY`, or `DOCMASTER_AI_PROVIDER=openai` with `OPENAI_API_KEY`, `DOCMASTER_AI_MODEL` and, for a compatible service, `DOCMASTER_AI_BASE_URL`
3. **Website.** `DOCMASTER_URL` (the engine's address) and the same `DOCMASTER_SECRET`. `SUPABASE_SERVICE_ROLE_KEY` is already used by the site.
4. Open `/admin/docmaster`: health should be green. Set prices and limits there.

Without step 2 and 3 the pages say that the engine is not connected. Without an AI key, templates, format changes, comparing and downloads work, and the chat says that the AI is not set up.

The default model, `claude-opus-5-6`, needs 30 days of data retention at Anthropic. An administrator can pick another model on the admin page.

## Limits

- 50 MB a file at most, less by plan. Five pieces of work at a time for each workspace. Each stops after five minutes.
- 30 scanned pages are read per file (`DOCMASTER_MAX_OCR_PAGES`).
- Plans, prices, limits and templates are set in `/admin/docmaster`. Every change is in the audit log.

## Not included

- **A real virus scanner.** Files are checked for macros, scripts and unsafe archives, and the screens say so. A scanner needs a separate service.
- **Card payments.** An administrator assigns the plan.
- **Changing Arabic text inside a PDF.** Convert it to Word first.
- **An exact copy when a PDF becomes Word.** The text and tables come across, the layout is close.
- Charts and pivot tables that Excel made can be lost when that workbook is edited. The person is warned.
- Old `.doc`, `.xls` and `.ppt` files come back as `.docx`, `.xlsx` and `.pptx`.

## Tests

```bash
npx vitest run tests/docmaster.test.ts   # texts, formats, all 30 templates
npm run test:db                          # separation, limits, versions (local Postgres)
cd services/docmaster && pytest          # editors, security, planner, every template through the engine
cd services/docmaster && python -m docmaster.selftest   # is this machine complete? The image build runs it
```

The planner tests use a stand-in for the AI. The snapshot `services/docmaster/tests/fixtures/templates.json` is written by the website test and run by the engine test; after changing a template run `npx vitest run tests/docmaster.test.ts -u`.
