# DocMaster engine

The Python service that really opens, edits, converts and checks documents for `/app/docs`. The website calls it; browsers never do. How the whole feature fits together is in `docs/DOCMASTER.md`.

It keeps no database and no files. Each request brings short-lived signed links to private storage; the work happens in a temporary folder that is deleted at the end.

| Call | Does |
| --- | --- |
| `GET /healthz` | Says whether the service and the AI are configured |
| `POST /v1/analyze` | Reads a file, checks its sums, makes the preview PDF |
| `POST /v1/plan` | Asks the AI for a plan. Nothing is changed |
| `POST /v1/execute` | Runs an approved plan, checks the result, delivers file and preview |
| `POST /v1/compare` | Lists what changed between two versions |

## Settings

| Name | Needed | Meaning |
| --- | --- | --- |
| `DOCMASTER_SECRET` | yes | At least 24 characters. The same value is set on the website |
| `DOCMASTER_STORAGE_HOSTS` | yes | The only hosts files are read from and written to, e.g. `<project>.supabase.co` |
| `DOCMASTER_AI_PROVIDER` | no | `anthropic` (default) or `openai` (also for compatible services) |
| `DOCMASTER_AI_MODEL` | no | Default `claude-opus-5-6`. Required for `openai` |
| `DOCMASTER_AI_BASE_URL` | no | Address of an OpenAI-compatible service |
| `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` | for AI | Without it, everything that needs no AI still works |
| `DOCMASTER_MAX_FILE_MB`, `DOCMASTER_MAX_UNPACKED_MB`, `DOCMASTER_MAX_OCR_PAGES`, `DOCMASTER_OFFICE_TIMEOUT` | no | Limits: 50, 400, 30, 120 s |

## Run and test

```
apt install libreoffice tesseract-ocr tesseract-ocr-ara tesseract-ocr-urd tesseract-ocr-hin fonts-noto-core fonts-hosny-amiri
pip install -r requirements-dev.txt
python -m pytest
uvicorn docmaster.main:app --port 8080
```

## Known limits

- Macros, embedded programs and remote links are removed from working copies and never run. This is not a virus scanner.
- PDF text can be replaced in place for Latin text whose letters exist in the PDF's font. Otherwise the engine says so and suggests Word.
- PDF to Word rebuilds text and tables, not the exact layout.
- Workbooks with pivot tables, images or existing charts can lose them when edited. The analysis warns first.
