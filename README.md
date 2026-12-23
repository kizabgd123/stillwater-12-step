# Stillwater — Privacy-First 12-Step Recovery Companion

A calm, distraction-free, local-first web application modeled on the classic 12-Step addiction recovery methodology, enhanced with an optional **Google Gemini AI companion**, **separate text-to-audio (TTS) synthesis**, and **optional microphone voice input**.

Stillwater runs entirely on your local machine using **Next.js (App Router, TypeScript)** and Node.js 24's built-in **`node:sqlite`** database—zero accounts, zero analytics, zero third-party font CDNs, and zero native database addons.

> **Non-Clinical Disclaimer:** Stillwater is a self-help reflection tool inspired by the 12-Step recovery model. It is **not** medical advice, diagnosis, psychotherapy, or emergency care, and it does not replace a doctor, licensed therapist, sponsor, or peer fellowship. If you are in immediate distress, contact local emergency services, call or text **988** (US Suicide & Crisis Lifeline), or reach SAMHSA at **1-800-662-4357** (free, confidential, 24/7).

---

## Table of Contents

- [Key Features](#key-features)
- [Architecture](#architecture)
- [Tech Stack](#tech-stack)
- [Getting Started](#getting-started)
- [Gemini AI & Text-to-Audio Setup](#gemini-ai--text-to-audio-setup)
- [Database Schema](#database-schema)
- [API Reference](#api-reference)
- [Privacy & Security Model](#privacy--security-model)
- [Project Structure](#project-structure)
- [Verification & Testing](#verification--testing)
- [License](#license)

---

## Key Features

### 1. Guided Onboarding (`/`)
- Two-stage calm setup starting with a mandatory **non-clinical self-help disclaimer** acknowledgment.
- Immediate placeholders for **Gemini API key**, **conversation model**, and **text-to-audio (TTS) model** on the first screen, with full interactive setup in Stage 2.
- Optional display name/alias, optional recovery start date (used only for the day count on Progress), **Traditional 12-Step** vs. **Inclusive / Secular** wording preview & toggle, and optional **AES-256-GCM passphrase vault**.

### 2. 12-Step Roadmap Dashboard (`/`)
- Active step focus card, progress ring (`X / 12`), and quick links to **Daily Check-in** and **AI Companion**.
- Vertical **12-Milestone Spine** grouped into three recovery arcs:
  - **Foundation** (Steps 1–3): *Honesty, Hope, Trust*
  - **Inventory & Renewal** (Steps 4–9): *Courage, Integrity, Willingness, Humility, Compassion, Accountability*
  - **Daily Practice** (Steps 10–12): *Steadiness, Presence, Service*
- **Guided Sequential Unlock**: Step 1 starts unlocked; Step `N` becomes editable and completable only after Step `N-1` is completed (enforced both in the UI and server-side with HTTP `409`). Future steps remain readable in **read-only preview**.

### 3. Focused Single-Step Workspace (`/steps/[stepNumber]`)
- Single-column writing sheet featuring the step quote, summary, inline **Traditional / Inclusive** framing switch, 3–4 auto-saved reflection prompts, a practical action checkbox and reflection note, and open journal space.
- Completion toggle reveals a gentle milestone banner and direct handoff to the next step (or **Progress Overview** after Step 12).
- Direct **"Talk about Step N"** shortcut into the AI Companion with step context attached.

### 4. Daily Check-in (`/check-in`)
- Under-60-second check-in logging **Mood** (`1–5`: Heavy, Restless, Tender, Steady, Grounded), **Craving/Urge intensity** (`0–5`), **Gratitude**, **Today's focus**, and optional **Support intention**.
- Persistent recent history with delete controls and full vault-encryption compatibility.

### 5. Progress Overview (`/progress`)
- Total steps completed (`X / 12`), check-ins logged, days since optional start date (or practical actions completed), recovery arc progress bars, and a chronological 12-milestone ledger.

### 6. Gemini AI Companion & Separate Text-to-Audio (`/companion`)
- **Persistent Context-Aware Chat**: Uses the selected Gemini conversation model and persists turns in local SQLite (`ai_messages`). Automatically grounds replies in your completed steps, unlocked reflections, and recent check-ins (honoring Traditional vs. Inclusive framing and non-clinical guardrails). When the optional passphrase vault is locked, only step completion counts are shared until you unlock.
- **Dynamic Model Discovery**: Click **Load models** to query `GET /v1beta/models` using your key and automatically separate **Conversation** models from **Text-to-Audio (TTS)** models, with custom model ID override inputs for both.
- **Separate Text-to-Audio (TTS) Synthesis**: Calls your chosen TTS model and voice (`Kore`, `Vindemiatrix`, `Sulafat`, `Achernar`, `Aoede`, `Callirrhoe`, `Iapetus`, `Schedar`, `Charon`, `Zephyr`, `Puck`, `Despina`) via `POST /api/ai/tts`. Raw `audio/L16` PCM responses are automatically wrapped into standard playable `audio/wav` (`RIFF/WAVE`) buffers on the server. Includes per-message **Listen / Stop** controls, client-side blob caching, and an optional **Auto-play** toggle.
- **Optional Microphone Input**: Tap **Speak** to record audio via `MediaRecorder` and transcribe it into the message box via `POST /api/ai/transcribe` using the selected conversation model.

### 7. Privacy, AI & Settings (`/settings`)
- Update preferred name, start date, default wording framing, and theme (**Morning Paper** light / **Calm Dusk** dark).
- Manage your Gemini API key (paste or upload `.txt`, `.env`, `.json`), refresh models, preview TTS voices, change models/voices, or remove the key.
- Enable, lock, unlock, rotate, or disable the optional client-side **AES-256-GCM** passphrase vault (`PBKDF2` SHA-256, 210,000 iterations).
- Export/import JSON backups (plaintext API key is excluded from exports) and two-step confirmed full local data erase.

---

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser (Local Client)"]
    UI["Next.js React UI\nOnboarding · Roadmap · Steps\nCheck-in · Progress · Companion · Settings"]
    Crypto["Web Crypto API\nAES-256-GCM + PBKDF2"]
    Audio["Audio Playback & MediaRecorder\nWAV Blob Cache · Mic Input"]
  end

  subgraph Server["Next.js App Router Server (Localhost)"]
    API["16 Zod-Validated Route Handlers\n/api/*"]
    DB["SQLite (node:sqlite DatabaseSync)\n./data/stillwater.db (WAL)"]
    GeminiClient["Gemini REST Client\nModel Discovery · Chat · TTS · Transcribe"]
  end

  Google["Google Gemini API\ngenerativelanguage.googleapis.com"]

  UI <--> Crypto
  UI <--> Audio
  UI <--> API
  API <--> DB
  API <--> GeminiClient
  GeminiClient -. "Only when user invokes AI" .-> Google
```

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js `16.5.3` (App Router, Turbopack), React `19.3.1`, TypeScript `6.0.3` |
| Database | Node.js 24 built-in `node:sqlite` (`DatabaseSync`, WAL mode, zero native compilation) |
| Validation | `zod` `4.6.7` |
| Client Encryption | Browser Web Crypto API (`PBKDF2` SHA-256, 210,000 iterations + `AES-256-GCM`) |
| AI & Audio | Google Gemini REST API (`v1beta`) — separate Chat and TTS model selection + PCM→WAV wrapper |
| Typography & Icons | Self-hosted `@fontsource/newsreader`, `@fontsource/atkinson-hyperlegible`, `lucide-react` |
| Styling | Semantic CSS with CSS custom properties (Morning Paper & Calm Dusk themes) |
| Testing | `tsx --test` (`node:test`), ESLint `9.39.5`, `tsc --noEmit`, Playwright `1.66.1` |

---

## Getting Started

### Prerequisites
- **Node.js 24+** (required for the built-in `node:sqlite` module)
- **npm**

### Install & Run (Development)

```bash
git clone https://github.com/kizabgd123/stillwater-12-step.git
cd stillwater-12-step
npm install
npm run dev
```

Open `http://localhost:3000` in your browser. The SQLite database is created and seeded automatically on first access at `./data/stillwater.db` (ignored by git).

### Production Build & Start

```bash
npm run build
npm run start
```

### Environment Variables (Optional)

| Variable | Default | Purpose |
| --- | --- | --- |
| `STILLWATER_DB_PATH` | `./data/stillwater.db` | Override local SQLite database file path (used by tests to stay isolated). |
| `GEMINI_API_BASE_URL` | `https://generativelanguage.googleapis.com` | Override Gemini API base URL (used by E2E tests to target the local mock server). |

---

## Gemini AI & Text-to-Audio Setup

You can configure Gemini during **Onboarding Stage 2** or anytime in **Privacy & AI Settings** (`/settings`), or directly on `/companion` if no key is saved yet.

### Supported API Key Upload Formats
Stillwater accepts either direct pasting or uploading a local file (`.txt`, `.env`, or `.json`):

- **Plain text (`.txt`)**: single line containing the API key (`AIza...`)
- **Dotenv (`.env`)**: `GEMINI_API_KEY=...`, `GOOGLE_API_KEY=...`, `GOOGLE_GENAI_API_KEY=...`, or `API_KEY=...` (supports optional `export` and quotes)
- **JSON (`.json`)**: object with `apiKey`, `api_key`, `geminiApiKey`, `GEMINI_API_KEY`, `GOOGLE_API_KEY`, or `key`

### Model Selection Notes
- Click **Load models** to fetch models enabled on your Gemini API key via `GET /v1beta/models`.
- Models supporting `generateContent` are split automatically into:
  - **Conversation model** (default: `gemini-2.5-flash`) — handles chat replies and optional microphone audio transcription.
  - **Text-to-audio model (TTS)** (default: `gemini-2.5-flash-preview-tts`) — generates spoken replies using your chosen voice (`Kore` by default).
- You can also type any custom model ID directly beneath each dropdown if a newer model is enabled on your account.

---

## Database Schema

All data lives in a single SQLite file (WAL mode, foreign keys enabled) initialized idempotently by `src/lib/db.ts`:

| Table | Purpose |
| --- | --- |
| `steps` | Seeded catalog of all 12 steps (arc, principle, Traditional & Inclusive wording, summaries, reflection prompts JSON, practical actions, milestone labels). |
| `profile` | Single-row user preferences (display name, optional start date, wording framing, theme, onboarding flag, disclaimer timestamp). |
| `vault_config` | Single-row optional AES-256-GCM vault metadata (`enabled`, `salt`, `iterations`, `verifier_iv`, `verifier_ciphertext`). Never stores the passphrase. |
| `step_progress` | Per-step completion flag/timestamp, practical action completion, and reflection envelope (plaintext JSON or encrypted AES-GCM ciphertext). |
| `daily_checkins` | Check-in entries indexed by `checkin_date DESC, created_at DESC` with JSON or encrypted envelopes. |
| `ai_config` | Single-row Gemini configuration (`api_key`, `chat_model`, `tts_model`, `tts_voice`, `auto_play_audio`, cached discovered model lists, `models_fetched_at`). |
| `ai_messages` | Persistent Companion chat transcript (`id`, `role`, `content`, optional `step_context`, `created_at`). |

---

## API Reference

All 16 Next.js Route Handlers live under `src/app/api/` and validate inputs strictly with `zod`:

### Core Recovery Routes
| Method & Path | Description |
| --- | --- |
| `GET /api/state` | Returns profile, vault config, masked AI config, all 12 steps, progress, and recent check-ins (`no-store`). |
| `POST /api/onboarding` | Completes onboarding (requires `disclaimerAccepted: true`) and optionally saves vault & Gemini config atomically. |
| `PATCH /api/profile` | Updates display name, start date, wording framing, or theme. |
| `PATCH /api/steps/[stepNumber]` | Saves step reflections, practical action state, or completion toggle. Returns HTTP `409` if prior step is incomplete. |
| `POST /api/checkins` | Creates a daily check-in entry. |
| `DELETE /api/checkins/[id]` | Deletes a daily check-in entry. |
| `POST /api/vault` | Atomically rotates vault metadata and re-wrapped step/check-in envelopes. |
| `GET /api/export` | Downloads a JSON backup (`stillwater-backup-YYYY-MM-DD.json`). **Excludes the Gemini API key.** |
| `POST /api/import` | Restores profile, vault metadata, step progress, and check-ins transactionally from a validated backup JSON. |
| `DELETE /api/reset` | Clears all user progress, check-ins, AI key/models, chat history, and returns to onboarding. |

### Gemini AI & Audio Routes
| Method & Path | Description |
| --- | --- |
| `GET /api/ai/config` | Returns masked public AI configuration (`hasApiKey`, `apiKeyMasked`, selected models/voice). Never exposes raw API key. |
| `PUT /api/ai/config` | Saves API key, chat model, TTS model, voice, auto-play setting, and discovered model lists to SQLite. |
| `DELETE /api/ai/config` | Removes the stored Gemini API key and clears cached discovered model lists. |
| `POST /api/ai/models` | Queries `GET /v1beta/models` (with supplied or stored key) and returns separated `chatModels` and `ttsModels`. |
| `POST /api/ai/chat` | Builds grounded recovery context, calls selected Gemini chat model, and persists both user and model turns. |
| `POST /api/ai/tts` | Calls selected Gemini TTS model with `responseModalities: ["AUDIO"]` and returns playable audio (`audio/wav` for PCM streams). |
| `POST /api/ai/transcribe` | Transcribes recorded microphone audio using the selected Gemini chat model. |
| `GET /api/ai/messages` | Lists persisted Companion conversation turns. |
| `DELETE /api/ai/messages` | Clears Companion conversation history. |

---

## Privacy & Security Model

- **Local-only storage & zero tracking**: All app assets and fonts (`Newsreader`, `Atkinson Hyperlegible`) are bundled locally. No analytics, telemetry, cookies, or third-party scripts exist.
- **Strict HTTP headers** (`next.config.ts`):
  - `Content-Security-Policy`: `default-src 'self'`, `connect-src 'self'`, `media-src 'self' blob: data:`, `frame-ancestors 'none'`
  - `Referrer-Policy: no-referrer`
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Permissions-Policy: camera=(), microphone=(self), geolocation=()`
- **Gemini API Key handling**: Stored directly in your local SQLite file (`./data/stillwater.db`, excluded from git). Masked (`••••xxxx`) on all UI views and public API responses, omitted from JSON exports, and sent exclusively from the local Next.js server via the `x-goog-api-key` header.
- **Optional Passphrase Vault**: Encrypts step reflections and check-ins client-side with `AES-256-GCM` before sending them to the local server. The passphrase and derived key stay solely in browser memory. If locked, the AI Companion only shares step completion counts until unlocked.
- **AI context transparency**: When you send a message in `/companion`, unlocked step reflections and up to 14 recent check-ins are sent to your configured Gemini endpoint so replies can reference your journey meaningfully.

---

## Project Structure

```text
src/
├── app/
│   ├── api/
│   │   ├── ai/
│   │   │   ├── chat/route.ts
│   │   │   ├── config/route.ts
│   │   │   ├── messages/route.ts
│   │   │   ├── models/route.ts
│   │   │   ├── transcribe/route.ts
│   │   │   └── tts/route.ts
│   │   ├── checkins/
│   │   │   ├── [id]/route.ts
│   │   │   └── route.ts
│   │   ├── export/route.ts
│   │   ├── import/route.ts
│   │   ├── onboarding/route.ts
│   │   ├── profile/route.ts
│   │   ├── reset/route.ts
│   │   ├── state/route.ts
│   │   ├── steps/[stepNumber]/route.ts
│   │   └── vault/route.ts
│   ├── check-in/page.tsx
│   ├── companion/page.tsx
│   ├── progress/page.tsx
│   ├── settings/page.tsx
│   ├── steps/[stepNumber]/page.tsx
│   ├── globals.css
│   ├── icon.svg
│   ├── layout.tsx
│   └── page.tsx
├── components/
│   ├── AppShell.tsx
│   ├── CheckinView.tsx
│   ├── CompanionView.tsx
│   ├── GeminiConfigFields.tsx
│   ├── OnboardingFlow.tsx
│   ├── ProgressView.tsx
│   ├── RecoveryProvider.tsx
│   ├── RoadmapDashboard.tsx
│   ├── SettingsView.tsx
│   ├── StepWorkspace.tsx
│   └── UnlockCard.tsx
└── lib/
    ├── crypto.ts
    ├── db.ts
    ├── gemini-utils.ts
    ├── gemini.ts
    ├── progression.ts
    ├── seed-steps.ts
    ├── types.ts
    └── validation.ts
tests/
├── e2e/
│   ├── mock-gemini-server.mjs
│   └── recovery.spec.ts
└── unit/
    ├── domain.test.ts
    └── gemini.test.ts
docs/
└── SPEC.md
```

---

## Verification & Testing

Run the full verification suite locally:

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # eslint .
npm run test:unit   # tsx --test tests/unit/*.test.ts
npm run build       # next build
npm run test:e2e    # playwright test (uses isolated temp DB + local mock Gemini server)
```

### What the Tests Cover
- **Unit tests (`tests/unit/`)**:
  - Web Crypto vault setup, wrong-passphrase rejection, and AES-GCM roundtrip.
  - SQLite 12-step seeding, sequential `StepLockedError` enforcement, reload persistence through Step 12, check-in create/delete, backup export/reset/import, and atomic vault rotation.
  - Gemini API key parsing (`.txt`, `.env`, `.json`) & masking, `pcmToWav` RIFF/WAVE header wrapping, masked public config reads, grounded context construction, locked-vault fallback, and chat history persistence.
- **Playwright E2E (`tests/e2e/recovery.spec.ts`)**:
  - Runs against an isolated temp SQLite database and a local loopback mock Gemini server (`tests/e2e/mock-gemini-server.mjs`) via `GEMINI_API_BASE_URL`—no live API key needed.
  - Covers onboarding disclaimer gate + AI placeholders, `.env` API key upload, separate Chat & TTS model discovery/selection, masked `/api/ai/config`, Step 2 HTTP `409` lock enforcement, completing Steps 1–12 with reload persistence, Daily Check-in, grounded Companion reply, `POST /api/ai/tts` returning valid `RIFF/WAVE` audio, AES-256-GCM encryption + lock/unlock, **0 console errors, 0 page errors, and 0 third-party network requests**.

---

## License

ISC (see `package.json`).
