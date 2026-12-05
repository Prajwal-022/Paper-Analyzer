# BCS515B Study Coach

A focused, calm study workspace for **VTU 5th Semester Artificial Intelligence (`BCS515B`, 2022 Scheme)** students.

## Features (All 5 Phases Complete)
- **Layout & Auth**: Clean ChatGPT/Claude-style layout with collapsible sidebar, mobile drawer, Light/Dark mode, and Supabase Google OAuth with strict Row Level Security.
- **PYQ Analyzer (`/pyq-analyzer`)**:
  - Direct browser-to-Supabase Storage PDF upload (1–10 PDFs, up to 20 MB each).
  - SHA-256 caching so already-processed files reuse stored results.
  - Sequential extraction queue using `gemini-3.8-flash` (PDF attached, strict JSON schema, verbatim wording, `[unreadable]` fallback, 3× backoff retry on 429/503, quota-pause & resume).
  - Deterministic code validation (BCS515B check, Q1–Q10 completeness, 20-mark sum check, `ceil(q_no / 2)` module mapping & topic-mismatch flagging, `AI-classified` badge for `other` papers).
  - Client-side `pdf.js` text-layer verification & scanned PDF detection.
  - Side-by-side **Review** screen (PDF canvas viewer + editable table + amber flag highlights).
  - Duplicate paper detection, `gemini-embedding-2` (768-dim) pair shortlisting, ONE `gemini-3.8-flash` grouping call (`SAME` / `RELATED` / `DIFFERENT`), deterministic ranking (excluding model papers from exam repeat counts), and PDF export (combined, selected modules, or 1 PDF per module).
- **Admin Console (`/admin`) & Pre-analyzed Papers (`/pre-analyzed`)**:
  - Admin-only publishing from the PYQ pipeline or direct upload of ready-made analysis PDFs (labeled `"uploaded by admin"`).
  - Students browse published analyses instantly with zero AI calls, filter by module, and download PDFs.
- **Notes & Videos (`/notes-videos`)**:
  - Admin uploads module notes PDFs with required **source** and **credit**, plus curated YouTube links tagged by module, topic, and optionally a repeated PYQ.
- **Ask AI (`/`)**:
  - Syllabus-grounded RAG chatbot retrieving top-4 heading chunks (`gemini-embedding-2` 768-dim + `pgvector`) from uploaded notes, citing Module & Page, supporting `"Explain simply"` and `"Exam answer"` (4/6/8/10 marks), displaying ONLY admin-cropped & approved diagrams, and falling back to Groq (`openai/gpt-oss-120b`, labeled as backup) on Gemini 429/503.
- **Study Coach Onboarding (`/onboarding`) & Target Planner (`/target-planner`)**:
  - 10-question conversational onboarding (skippable & editable later) building a deterministic day-by-day plan (weak & frequent topics first, revision days at the end, missed-task re-planner).
  - Exact VTU SGPA/CGPA/Percentage solver with CIE eligibility checks (`CIE >= 20`, `SEE >= 18`), SEE marks needed per subject, best-possible fallback when unreachable, and a 5-module BCS515B AI roadmap (never skipping any module).
- **Reminders (`/reminders`)**:
  - Today's checklist, exam countdown, browser notifications with permission, and `.ics` calendar exports for study sessions, exam date, and the full study plan.

---

## Local Setup

### 1. Prerequisites
- Node.js 20+
- A [Supabase](https://supabase.com/) project
- A [Google AI Studio (Gemini API)](https://aistudio.google.com/) API key
- A [Groq](https://console.groq.com/) API key (for Ask AI 429/503 backup)
- A Google Cloud OAuth 2.0 Client ID & Secret (for Supabase Google Sign-In)

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Supabase Database & Storage
Run the 4 SQL migrations in order in your Supabase project's **SQL Editor**:
1. `supabase/migrations/001_initial_schema.sql`
2. `supabase/migrations/002_phase2_admin_notes_videos.sql`
3. `supabase/migrations/003_phase3_ask_ai.sql`
4. `supabase/migrations/004_phase4_onboarding_planner.sql`

Then enable **Google OAuth** in Supabase:
- **Authentication → Providers → Google**: enable and paste your Google Client ID & Secret.
- Add `https://<your-project-ref>.supabase.co/auth/v1/callback` as an Authorized Redirect URI in Google Cloud Console.
- **Authentication → URL Configuration**: add `http://localhost:3000/**` (and your production Vercel domain `https://your-app.vercel.app/**`) to Redirect URLs.

### 4. Configure Environment Variables
Copy `.env.example` to `.env.local` and fill in your keys:
```bash
cp .env.example .env.local
```
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-side only)
- `ADMIN_EMAILS` (comma-separated admin Google emails)
- `GEMINI_API_KEY`
- `GEMINI_EXTRACTION_MODEL=gemini-3.8-flash`
- `GEMINI_CHAT_MODEL=gemini-3.1-flash-lite`
- `GEMINI_EMBEDDING_MODEL=gemini-embedding-2`
- `GEMINI_EMBEDDING_DIMENSIONS=768`
- `GROQ_API_KEY`
- `GROQ_BACKUP_MODEL=openai/gpt-oss-120b`
- `DAILY_PYQ_PAPER_LIMIT=10`
- `DAILY_PYQ_ANALYSIS_LIMIT=10`
- `DAILY_CHAT_LIMIT=30`

### 5. Run Tests & Development Server
```bash
npm test
npm run dev
```
Open `http://localhost:3000`.

---

## Deploying to Vercel (Hobby Plan)
1. Push your repository to GitHub/GitLab/Bitbucket (`.env.local` is gitignored).
2. Import the project in [Vercel](https://vercel.com/new) (Framework Preset: **Next.js**).
3. Add all environment variables from `.env.example` in **Project Settings → Environment Variables**.
4. Deploy. Once live, copy your `https://<your-app>.vercel.app` domain into:
   - Supabase **Authentication → URL Configuration → Site URL** and **Redirect URLs** (`https://<your-app>.vercel.app/**`).
5. Large PDFs (PYQs, admin analysis PDFs, and module notes) upload directly from the browser to Supabase Storage, bypassing Vercel's serverless body size limit.
