# Stillwater — 12-Step Recovery Companion (Spec)

## Overview
**Stillwater** is a calm, distraction-free, privacy-first web application modeled on the classic 12-Step addiction recovery methodology. It guides one person sequentially through Steps 1–12 with clear summaries, reflection prompts, one practical action per step, daily check-ins, and quiet milestone tracking.

> **Non-Clinical Disclaimer:** Stillwater is a self-help reflection tool inspired by the 12-Step fellowship model. It is not medical advice, psychotherapy, crisis intervention, or a substitute for licensed professional care, peer fellowship, or a sponsor.

## Core User Journey
1. **Onboarding (`/`)**: Two calm screens:
   - Welcome & explicit non-clinical disclaimer acknowledgment.
   - Optional personalization (preferred name/alias, optional start date, Traditional vs. Inclusive/Secular wording toggle, optional passphrase encryption).
2. **12-Step Roadmap Dashboard (`/`)**:
   - Displays the current active step invitation, subtle progress ring (`X / 12`), and quick access to today's Daily Check-in.
   - Renders the **12-Milestone Spine** grouped into three arcs: *Foundation* (Steps 1–3), *Inventory & Renewal* (Steps 4–9), and *Daily Practice* (Steps 10–12).
   - **Guided Sequential Unlock**: Step 1 starts unlocked. Step `N` unlocks for editing and completion after Step `N-1` is completed. Future steps remain readable in read-only preview so nothing feels hidden.
3. **Focused Single-Step Workspace (`/steps/[stepNumber]`)**:
   - Single-column writing sheet: Step title & guiding principle → Framing toggle (Traditional / Inclusive) → Step summary → 3–4 guided reflection prompts (auto-saved) → Practical action checkbox & note → Completion toggle.
   - Marking a step complete reveals a gentle milestone banner and links directly to the next step (or Progress Overview after Step 12).
4. **Daily Check-in (`/check-in`)**:
   - Under-60-second reflection: Mood (`1–5`), Craving/Urge (`0–5`), gratitude, today's focus, and optional support intention.
   - Displays recent check-in history.
5. **Progress Overview (`/progress`)**:
   - Completed steps count (`X / 12`), days since optional start date, total check-ins logged, Arc milestones, and a chronological milestone ledger.
6. **Privacy, AI & Settings (`/settings`)**:
   - Edit display name, start date, wording framing, and Calm Paper / Calm Dusk theme.
   - Configure Gemini API key (paste or upload `.txt`/`.env`/`.json`), discover models dynamically, and choose separate **Chat** and **Text-to-Audio (TTS)** models + voice + auto-play toggle. API key is stored in local SQLite (`ai_config`) and always masked in the UI (`••••xxxx`).
   - Optional client-side **AES-256-GCM passphrase vault** (PBKDF2 SHA-256, key held only in browser memory; ciphertext stored in local SQLite).
   - JSON export/import backup (never includes plaintext API key) and confirmed full local data erase.
7. **AI Recovery Companion (`/companion`)**:
   - Persistent conversational thread (`ai_messages` table in SQLite) grounded automatically in completed steps, unlocked reflections, and recent daily check-ins (with non-clinical empathetic guardrails).
   - Separate Gemini TTS synthesis endpoint (`POST /api/ai/tts`, wrapping raw PCM `audio/L16` into playable `audio/wav`) with per-message **Listen / Stop** controls and optional auto-play.
   - Optional microphone voice recording transcribed via the selected Gemini Chat model (`POST /api/ai/transcribe`).

## Tech Stack (Minimal & Reliable)
- **Framework**: Next.js (App Router, TypeScript) — single cohesive app serving UI + Route Handlers.
- **Database**: Local SQLite via Node.js 24 built-in `node:sqlite` (`DatabaseSync`), stored at `./data/stillwater.db` (overridable via `STILLWATER_DB_PATH`). Zero native addon builds.
- **Encryption**: Browser-native Web Crypto API (`PBKDF2` + `AES-256-GCM`). Server never receives the passphrase.
- **Validation**: `zod` for strict API payload validation.
- **Styling & Typography**: Pure semantic CSS with CSS custom properties + self-hosted `@fontsource/newsreader` and `@fontsource/atkinson-hyperlegible` (zero runtime third-party font/CDN requests).
- **Icons**: `lucide-react`.
- **Testing**: `node --test` unit tests, ESLint, `tsc --noEmit`, `next build`, and Playwright end-to-end verification.

## Privacy Guarantees
- Zero third-party analytics, trackers, or external font/API requests.
- Strict Content-Security-Policy (`default-src 'self'`).
- Reflections and sensitive check-in fields (including mood & urge levels) are encrypted end-to-end client-side when passphrase lock is enabled.
- All data remains strictly on the local machine with full export and erase controls.
