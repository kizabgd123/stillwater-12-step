# Stillwater — Phase 1 Upgrade: AI Coordinator, Dual-Gate Level Locking, 12-Step Rhythm Scoring & Support Circle

> **Date:** 2026-12-23  
> **Branch:** `feat/therapist-levels-scoring` (from `main` at `3588225`)  
> **Approach:** Hybrid 2-Phase Architecture (multi-user-ready schema in Phase 1; online group portal/login in Phase 2)  
> **Channels:** Telegram Bot API (long-polling, two-way inline buttons — zero Meta/webhook bureaucracy) + SMTP Email (weekly digests)

---

## 1. Goals
1. Transform the passive Gemini AI chat into an active **AI Recovery Coordinator** that produces structured, persisted analyses (`pulse`, `step_readiness`, `weekly`, `risk`) from step work, check-ins, meetings, outreach, and chat context.
2. Replace honor-system step completion with **dual-gate level locking**:
   - Future steps stay sealed (number, arc, principle, and title only; prompts hidden until unlocked).
   - Gate 1: all step reflection answers completed + practical action checked + optional minimum weekly Rhythm Score + AI readiness check (`ready` vs `needs_work`).
   - Gate 2: real therapist/sponsor confirmation via Telegram inline buttons (`Approve & unlock Step N+1` / `Return for revision` with comment) — with explicit `self_override` fallback clearly audited separately.
3. Introduce a **12-Step Rhythm Score (0–100 weekly index)** backed by an immutable `score_events` ledger across 5 categories:
   - Daily check-in consistency (25)
   - Group meeting attendance (25)
   - Human outreach — therapist, sponsor, peer (20)
   - Step work & practical action (20)
   - Service / helping others (10)
4. Add **Support Circle & Groups (`/circle`)** tracking groups, therapists, sponsors, peers, SOS contacts, meetings, outreach/service logs, and per-contact `share_policy` (`status_only`, `weekly_summary`, `step_reviews`, `risk_alerts`).
5. Add **Telegram & Email outbound/inbound messaging** with a full `outbound_messages` audit log, one-time `/start <code>` Telegram contact linking, and a **2-hour grace countdown** before discrete risk/silence alerts are dispatched (never leaking raw private journal text).
6. Prepare SQLite schema for Phase 2 multi-user portals by introducing `users`, `groups`, `group_memberships`, and `user_id` scoping (`'local-owner'` in Phase 1).

## 2. Privacy & Vault Model (Two Layers)
- **Layer 1 (Encrypted journal text):** Step answers, `actionNote`, `notes`, `gratitude`, `focus`, and `intention` remain client-side AES-256-GCM encrypted when the passphrase vault is enabled.
- **Layer 2 (Server-readable rhythm signals):** `rhythm_signals` stores only non-journal numeric/date metadata (`signal_date`, `mood`, `urge_level`, `had_checkin`, `meeting_count`, `outreach_count`, `service_count`) so background AI trend analysis, isolation detection, scoring, and discrete alerts work even when the vault is locked.
- **Secrets handling:** Gemini API key, Telegram Bot Token, and SMTP password live exclusively in local SQLite (ignored by git), are always masked in API responses and UI, and are excluded from JSON backup exports.

## 3. Verification Strategy
- Static checks: `npm run typecheck`, `npm run lint`, `npm run build`.
- Unit tests (`npm run test:unit`): scoring ledger math, dual-gate state machine & HTTP `409` blocking, two-layer vault privacy checks, `share_policy` filtering, grace countdown cancel/send, Telegram callback & `/start <code>` parsing, SMTP protocol formatting against a local TCP listener.
- **Real no-mock local E2E**: run against an isolated temp SQLite database using the real Gemini API and real Telegram Bot API (`TELEGRAM_BOT_TOKEN` + `TELEGRAM_ALLOWED_USER_ID` loaded from local env without printing or committing secrets) to verify live `getMe`, live AI structured analysis, live step review Telegram delivery with inline buttons, live discrete alert flow, and cleanup of all temporary artifacts before committing safely to `feat/therapist-levels-scoring`.

## 4. Phase 2 Roadmap (Future)
- User authentication & invite links for group members, sponsors, and therapists.
- Therapist dashboard aggregating opted-in clients.
- Shared anonymized group rhythm board (opt-in nicknames + weekly scores only).
- Hosted database option (Turso/LibSQL or Postgres), Telegram HTTPS webhook mode, and signed Email approval links.
