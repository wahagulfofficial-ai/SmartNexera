# SmartNexera Integrations Plan

Every integration has: an adapter, a settings card in Admin > Integrations showing Connected / Disconnected / Error with the last check time, a "Test connection" button, and documented env vars. The platform keeps working when any provider is disconnected. No integration is described as working until it has passed a live test with real credentials.

| # | Integration | Method | Cost | Owner needs to provide | Status today |
| --- | --- | --- | --- | --- | --- |
| 1 | Claude API | Official SDK `@anthropic-ai/sdk` (already installed), server-side only | Pay per token (Haiku 5.5 $0.10/$0.50, Opus 5.5 $4/$20 per M tokens) | API key, spend limit in Anthropic Console | Code present, **key not set in Vercel** |
| 2 | Supabase | Existing clients | Free plan (2 active projects max) or Pro ~USD 25/mo | New project for SmartNexera | **No project yet** |
| 3 | Resend (email sending) | Existing `notify.ts` | Free tier | API key, verified domain for sending to any inbox | Code present, **key not set** |
| 4 | Gmail / Google Workspace | Gmail API with OAuth (send as owner, read replies via push or polling) | Free | Google Cloud project, OAuth consent, owner signs in | Not started |
| 5 | Google Calendar | Calendar API free/busy + event creation | Free | Same Google project, owner signs in | Not started |
| 6 | WhatsApp Business Platform (Cloud API) | Official Cloud API, signed webhooks, templates, 24h window | Inbound + service replies in window free; templates charged per message by country | Meta Business account (verified), a phone number not used in the WhatsApp app, approved templates | Click-to-chat links only |
| 7 | Facebook Page / Instagram | Meta Graph API (Pages messaging, IG messaging, content publishing) | Free | Meta app, app review for messaging/publishing permissions | Not started |
| 8 | LinkedIn | Manual workflow: AI draft → owner copies and sends on LinkedIn → marks sent. API only if LinkedIn grants permissions | Free | Nothing for manual | Not started |
| 9 | Lead discovery | CSV import, manual entry, inbound; optional Google Places API (Text Search) for business name, website, phone, category | Places: pay per request after free allowance | Optional Google Maps Platform key with a quota cap | Not started |
| 10 | Prospect website research | Server-side fetch of public pages, robots.txt honoured, rate-limited, cached | Only AI tokens | Nothing | Not started |
| 11 | PDF quotations | Generated server-side (e.g. `@react-pdf/renderer`), stored in private Supabase Storage | Free | Logo, company details, terms | Not started |
| 12 | Scheduling | Supabase Cron → `/api/jobs/run` | Free | Nothing | Not started |

## Not allowed (by design)
- Unofficial WhatsApp automation (WhatsApp Web bots, personal numbers).
- LinkedIn scraping or automated connection requests / browser automation.
- Scraping behind logins, bypassing robots.txt, CAPTCHAs or rate limits.
- Bulk unsolicited messages; any send to an opted-out contact.

## Order of work (spec §17, Phase 5)
Website chat → Email (Resend, then Gmail) → WhatsApp Cloud API → Meta (Facebook/Instagram) → LinkedIn manual workflow.

## Lead time warning
Meta business verification, WhatsApp template approval and Meta app review can take days to weeks. Start them early (during Phase 2/3) so they are ready by Phase 5.
