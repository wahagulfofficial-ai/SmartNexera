# SmartNexera

**Your Business. Smarter with AI.**

Production website for SmartNexera: websites, AI chatbots, AI digital employees, AI agents and business automation. Built with Next.js 16 (App Router) + TypeScript, Tailwind CSS 4, Lucide icons, Supabase (database, auth, storage) and the Claude API for the on-site assistant. Deploys to Vercel.

## Features

- **Pages (English + Arabic RTL):** Home, About, Services, 8 service pages (Website Development, AI Chatbots, AI Digital Employees, Restaurant AI Agent, AI Receptionist, AI Helpdesk, Social Media AI, Business Automation), AI Agents catalogue (20 agents with search), Industry Solutions, Pricing, Contact, Privacy Policy.
- **SmartNexera AI Assistant:** floating chatbot backed by `/api/chat` (server-side only, API key never exposed). Recommends services, explains configured prices only, collects leads through a `save_lead` tool, redirects to WhatsApp, replies in English or Arabic (Urdu-ready). Conversations are logged to Supabase.
- **WhatsApp everywhere:** floating button, header, hero, cards, contact page, with prefilled messages per topic (general, website, chatbot, digital employee, restaurant, custom AI, …). The number is configurable in the admin dashboard.
- **Lead generation:** validated forms (client + server with Zod), honeypot + minimum fill time spam protection, per-IP rate limiting, lead source + page + referrer + UTM tracking, saved to Supabase.
- **Lead emails:** every inquiry from the forms or the chatbot is also emailed (via Resend) to the inbox set in Admin > Settings. The address is stored privately and never shown on the site. A failed email never loses the lead.
- **Admin dashboard (`/admin`):** Supabase email/password login restricted to admins; leads with search, filters, statuses (New, Contacted, Interested, Quotation Sent, Converted, Lost), notes and CSV export; AI agents, services, pricing and testimonials CRUD (with image uploads); chatbot conversations; website settings (WhatsApp number, logo, contact email, address, socials, hero text).
- **Pricing:** configurable per plan. No prices are invented: empty price shows **Contact for Pricing**.
- **Testimonials:** only published, admin-entered testimonials are shown; otherwise a clearly worded “coming soon” note.
- **SEO & security:** per-page metadata, hreflang alternates, canonical URLs, sitemap.xml, robots.txt, Open Graph/Twitter images, JSON-LD (Organization, Service, FAQPage, ItemList), security headers, RLS on every table, service-role key used only in server routes.

The site works before Supabase is connected: public pages fall back to the built-in default content in `src/lib/data/`.

- **AI Personal Assistant SaaS:** companies sign up at `/[locale]/ai-assistant`, create a workspace with a 30-day trial, invite employees and give each one a private role-aware AI assistant at `/app`. Platform owner area at `/admin/workspaces`. See [docs/AI_ASSISTANT_SAAS.md](docs/AI_ASSISTANT_SAAS.md).
- **AI SEO Manager (`/seo`):** multi-website SEO and passive security platform. Organizations add websites, each fully isolated (data, credentials, roles). Polite crawler that respects robots.txt, technical/on-page/content/local/international audits, passive security checks, PageSpeed, Google Search Console and GA4 over OAuth (tokens encrypted per website), an AI SEO Manager chat with 9 specialists, approvals for every high-risk change, daily/weekly/monthly automation via Vercel Cron, PDF and Excel reports, 6 roles. Missing integrations show **NOT CONNECTED**; nothing is invented. See [docs/SEO_MANAGER.md](docs/SEO_MANAGER.md).

## Project structure

```
src/
  app/
    (site)/[locale]/      public website (en, ar)
    admin/                admin login + dashboard, server actions, CSV export
    api/chat/             AI assistant endpoint
    api/leads/            lead form endpoint
    sitemap.ts robots.ts global-not-found.tsx icon.svg
  components/             layout, sections, chat, forms, admin, ui
  lib/
    data/                 default services, 20 agents, pricing (EN/AR)
    i18n/                 locale config + dictionaries (add ur.ts for Urdu)
    supabase/             public, server (cookie), browser, service-role clients
    chat/system-prompt.ts assistant instructions built from live content
    content.ts            data loaders with safe fallbacks
    whatsapp.ts           wa.me link builder + prefilled messages
  proxy.ts                locale redirect + admin session guard
supabase/migrations/      schema + RLS, seed data
scripts/generate-seed.ts  regenerates the seed SQL from src/lib/data
```

## Setup

### 1. Install and run

```bash
npm install
cp .env.example .env.local   # fill in the values
npm run dev
```

### 2. Supabase

1. Create a Supabase project.
2. Run all SQL files in `supabase/migrations/` in order (SQL editor, or `supabase db push` with the Supabase CLI). This creates the tables, Row Level Security policies, the `public-assets` storage bucket and the default content.
3. Create your admin user in **Authentication → Users → Add user** (email + password).
4. Make that user an admin in the SQL editor:
   ```sql
   insert into public.admin_users (user_id)
   select id from auth.users where email = 'you@example.com';
   ```
5. Sign in at `/admin/login`.

### 3. Environment variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | public | Canonical site URL for SEO |
| `NEXT_PUBLIC_SUPABASE_URL` | public | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | public | Supabase anon key (RLS protected) |
| `SUPABASE_SERVICE_ROLE_KEY` | **server only** | Inserts leads and chat logs from API routes |
| `ANTHROPIC_API_KEY` | **server only** | AI assistant |
| `RESEND_API_KEY` | **server only** | Emails each new lead (form + chatbot) |
| `LEAD_NOTIFICATION_EMAIL` | server | Inbox for lead emails (Admin > Settings overrides it) |
| `EMAIL_FROM` | server, optional | Sender; needs a domain verified in Resend to deliver to any inbox |
| `AI_MODEL` | server, optional | Defaults to `claude-opus-5-5` |
| `NEXT_PUBLIC_WHATSAPP_NUMBER` | public, optional | Fallback WhatsApp number (default `97450063073`) |

Never commit `.env.local` or expose the service-role / AI keys to the browser.

### 4. Deploy to Vercel

1. Import the GitHub repository in Vercel (framework preset: Next.js).
2. Add the environment variables above for Production (and Preview if wanted).
3. Deploy. Add your custom domain and update `NEXT_PUBLIC_SITE_URL`.

## Adding Urdu

1. Add `"ur"` to `locales` in `src/lib/i18n/config.ts` (RTL direction is already defined).
2. Create `src/lib/i18n/dictionaries/ur.ts` typed as `Dictionary` and register it in `get-dictionary.ts`.
3. Add `ur` content to services, agents and pricing (in the admin dashboard, or in `src/lib/data/`). Missing translations fall back to English.

## Scripts

- `npm run dev` / `npm run build` / `npm start`
- `npm run lint`
- `node scripts/generate-seed.ts` regenerates `supabase/migrations/*_seed.sql` from `src/lib/data`.

## Notes

- Rate limiting is in-memory per server instance (good against bursts). For strict global limits, back `src/lib/rate-limit.ts` with Upstash Redis or Vercel KV.
- Prices, integrations and testimonials are never invented. Configure them in the admin dashboard.

### Lead email notifications

1. Create a free account at [resend.com](https://resend.com) and an API key.
2. Set `RESEND_API_KEY` and `LEAD_NOTIFICATION_EMAIL` in Vercel (or set the inbox in Admin > Settings).
3. Without a verified domain, Resend only delivers to the address the Resend account was created with, so sign up with the inbox you want to receive leads at. After adding your domain in Resend, set `EMAIL_FROM` (e.g. `SmartNexera <leads@yourdomain.com>`) to deliver to any inbox.
