# Krikbuzz Live

A real-time cricket match centre featuring sub-second WebSocket ball streaming, over-by-over fan predictions with live leaderboards, AI-generated ball commentary, rate-limited & AI-moderated fan chat, and strictly grounded "Ask the Match" Q&A.

---

## Live Deployment & Runtime Notes

- **Backend**: Node.js + Express + native `ws` WebSocket server (`http://localhost:5000`, WebSocket at `/ws`).
- **Frontend**: React + Vite + Tailwind CSS (`http://localhost:5173` in dev with `/api` and `/ws` proxied to `:5000`; `npm run build --prefix client` builds static production assets to `client/dist/`).
- **Database**: MongoDB via Mongoose (`MONGODB_URI`).
- **AI Features**: Google Gemini REST API (`GEMINI_API_KEY`, `GEMINI_MODEL`). When `GEMINI_API_KEY` is omitted or rate-limited in local/offline environments, deterministic fallbacks keep commentary, moderation, and grounded Q&A operational.
- **Deployment Checklist**: Provision MongoDB (e.g., MongoDB Atlas), set production secrets (`JWT_SECRET`, `MONGODB_URI`, `CORS_ORIGIN`, `GEMINI_API_KEY`) in host environment variables, deploy `/server` on a WebSocket-capable Node host (Render/Fly.io/Railway), and serve `client/dist` via CDN/static host or Express static middleware.

---

## Local Setup Instructions

### Prerequisites
- Node.js `v20+` (verified on `v22.14.0`)
- Running MongoDB instance (`mongodb://127.0.0.1:27017` by default)

### 1. Configure Environment Variables
Copy `.env.example` to `.env` in the repository root and replace placeholder secrets:

```powershell
cp .env.example .env
```

All required variables are documented in [`.env.example`](.env.example) (`PORT`, `MONGODB_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CORS_ORIGIN`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`, `FAN_EMAIL`, `FAN_PASSWORD`, `FAN_NAME`, `SIMULATOR_INTERVAL_MS`, `GEMINI_API_KEY`, `GEMINI_MODEL`). Never commit `.env` or real API keys.

### 2. Install Dependencies

```powershell
npm install --prefix server
npm install --prefix client
```

### 3. Seed Demo Accounts & Match

```powershell
npm run seed --prefix server
```

This creates the `admin` account, demo `fan` account, and the always-live `demo` match (`India vs Australia — T20 Live`).

### 4. Run Backend & Frontend

```powershell
# Terminal 1 — Express API, WebSocket hub, and auto-looping ball simulator
npm start --prefix server

# Terminal 2 — Mobile-first React + Vite client
npm run dev --prefix client
```

Open **http://localhost:5173/** in your browser.

---

## Test Logins

The seed script (`npm run seed --prefix server`) reads credentials from `.env` (see [`.env.example`](.env.example) for variable names):

| Role | Email | Password Source | Permissions |
| --- | --- | --- | --- |
| **Admin** | `admin@krikbuzz.local` (`ADMIN_EMAIL`) | `ADMIN_PASSWORD` in `.env` | Full access + `POST /api/matches/:id/simulate` (`step`/`start`/`stop`) |
| **Fan** | `fan@krikbuzz.local` (`FAN_EMAIL`) | `FAN_PASSWORD` in `.env` | Predictions, Leaderboard, Fan Chat (`403` on simulate controls) |

You can also register new `fan` accounts directly from the UI (**Sign In / Sign Up** modal) or `POST /api/auth/signup`.

---

## Running Tests & Load Verification

```powershell
# Unit + API Contract tests (Node built-in test runner)
npm test --prefix server

# 50-client concurrent WebSocket replay + latency load test (requires backend running)
node scripts/ws-load-test.js
```

---

## Feature Status

| Milestone | Feature | Status | Notes |
| --- | --- | --- | --- |
| **M1** | Backend Foundation, Auth (`bcrypt` + JWT), RBAC & Schemas | ✅ Complete | `fan` & `admin` roles enforced server-side |
| **M2** | Always-Live `demo` Ball Simulator & Exact Scoreboard | ✅ Complete | Auto-loops innings/cycles every 2.75s with atomic `seq` |
| **M3** | Native `ws` Hub with `?since=<seq>` Replay & Deduplication | ✅ Complete | Zero-gap, zero-dupe handoff + exponential backoff client |
| **M4** | Over Predictions (`0-5`, `6-10`, `11+`), Locking & Leaderboard | ✅ Complete | Unique DB index, started-over `409` lock, 10/3/0 auto-scoring |
| **M5** | Mobile-First React + Vite + Tailwind UI | ✅ Complete | Live scoreboard, newest-first ball feed, Predict & Leaders tabs |
| **M6a** | Non-Blocking Async AI Commentary | ✅ Complete | Emits ball first, streams `"type": "commentary"` async update |
| **M6b** | Grounded "Ask the Match" Q&A | ✅ Complete | Exact DB-computed facts, strict refusal & numeric guardrail |
| **M6c** | Live Fan Chat with Rate Limit (`5/10s`) & AI Moderation | ✅ Complete | `429` sliding-window limit, `422` moderation block, WS broadcast |
| **M7** | Frontend Chat/Ask Integration & Accessibility Polish | ✅ Complete | `aria-live="polite"`, keyboard focus rings, tab roles, loading/error states |
| **G1** | Automated Unit, Contract & 50-Client WS Load Tests | ✅ Complete | `server/tests/*.test.js` + `scripts/ws-load-test.js` |
| **G2** | Architecture & Submission Documentation + Security Audit | ✅ Complete | `README.md`, `ARCHITECTURE.md`, clean git/secret audit |

---

## AI Usage Log

- **Development Assistance**: Used an AI coding assistant iteratively across Days 1–4 to scaffold Express/Mongoose modules, React/Tailwind components, automated `node:test` suites, and documentation, with every endpoint, schema index, WebSocket handoff, and build verified via live test runs.
- **Runtime AI Integration (Google Gemini API)**:
  - **Commentary (`server/src/services/commentary.js`)**: Asynchronous single-sentence delivery commentary generated from structured ball JSON only, paired with deterministic templates when the API is unavailable.
  - **Moderation (`server/src/services/moderation.js`)**: JSON-structured toxicity/profanity classification before persisting or broadcasting fan chat messages, backed by baseline local pattern checks.
  - **Grounded Q&A (`server/src/services/askMatch.js`)**: Strictly answers from MongoDB-computed match facts (`matchFacts.js`), enforcing out-of-scope refusals and a numeric verification guardrail (`passesNumericGuardrail`).
