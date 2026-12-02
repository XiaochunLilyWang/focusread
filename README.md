# FocusRead

ADHD-friendly academic paper reading tool. Papers are split into focused chunks, each followed by AI comprehension checks. A final reflection conversation consolidates learning.

## Setup

```bash
npm install
```

### Add your own API key

This repository does **not** include an API key. Each user needs their own key from OpenAI or any OpenAI-compatible provider (for example DeepSeek).

1. Copy the template:

   ```bash
   cp .env.example .env.local
   ```

2. Open `.env.local` and paste your key after `OPENAI_API_KEY=`.
3. If you use a provider other than OpenAI, also set `OPENAI_BASE_URL` and `OPENAI_MODEL` (see the comments in `.env.example`).
4. Restart the dev server after changing `.env.local`.

`.env.local` is git-ignored, so your key stays on your machine. Never commit it or paste it into an issue.

The key is only used by the Next.js server routes in `src/app/api/` and is never sent to the browser.

## Run

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## How it works

1. **Upload** — Paste paper text or try the built-in sample paper
2. **Read** — Paper is split into short sections (<1000 words each)
3. **Discuss** — Each section has a goal: explain its 3 key ideas in your own words. For each idea, answer, ask for a **Hint**, or **Save for later**; the next section opens once every idea is explained or saved
4. **Reflect** — After all sections, a guided reflection brings saved questions back
5. **Review** — A reading record summarizes every idea discussed as Q&A cards (downloadable as Markdown)

## Design principles

- **Explain before being told** — The reader puts ideas in their own words before the AI adds anything
- **One goal per section** — Small, clear goals with visible progress, one section at a time
- **Reader in control** — No score to pass; hints and save-for-later are always available
- **No AI summarization** — The AI will not explain content; it only asks and evaluates
- **ADHD-aware** — Short chunks, clear progress, immediate feedback, low distraction UI
- **Encouraging** — Feedback is constructive and positive, not punitive

## Tech stack

- Next.js 15 (App Router)
- Tailwind CSS 4
- OpenAI API (gpt-4o-mini default)
- TypeScript
