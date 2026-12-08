# CIS 4626 Final Project: Interactive AI Resume Builder & Job Application Planner

An interactive, human-in-the-loop web application for tailoring resumes to specific job postings and tracking pending job applications. Built with decoupled React + TypeScript (client) and Node.js + Express + TypeScript (server) workspaces using Object-Oriented Programming (OOP) patterns and multi-provider LangChain failover.

---

## Introduction & Problem Statement

- Automated applicant tracking filters push candidates to tailor resumes for each job posting to get noticed by recruiters.
- General-purpose AI tools can rewrite resumes, but most do not offer an interactive workspace that keeps the human in the loop, avoids fabricating unverified skills, and builds reusable experience over time.
- This project addresses that gap with a split-pane resume editor and AI chatbot that surfaces missing requirements as explicit `[GAP]` placeholders and requires user confirmation for every AI edit.

---

## Project Proposal & Core Features

- **Master Resume & LocalStorage Persistence:** Users maintain a configurable Master Resume (manually edited or imported from PDF) stored locally in browser `localStorage` with zero external database required.
- **Job Posting Ingestion & `[GAP]` Analysis:** Users upload a PDF or screenshot (or paste text) of a job posting into the right-hand chat pane. The server extracts text (`pdfjs-dist`) or passes vision attachments, compares requirements against the Master Resume, and emits structured `gap_report` and `suggestion` events over Server-Sent Events (SSE).
- **Human-in-the-Loop Split-Pane Editor:** The tailored resume sits on the left and the chatbot sits on the right. Every AI edit appears as an inline confirmable diff card (**Accept**, **Edit & Accept**, **Reject**, and optional **Also save to Master Resume** sync) so each application enriches the Master Resume for the next one.
- **Snapshotting, Undo & Data Privacy Controls:** Pre-change snapshots are captured before AI edits, human edits, and model gap/suggestion updates—accessible via the topbar **Undo** button or `Ctrl+Z` / `Cmd+Z`—alongside a **Wipe Session Data** control and an always-visible topbar active-model indicator.
- **Application Tracker & Token Tracking:** Checking off an application moves it into a tracked pipeline table (`drafting`, `applied`, `screening`, `interview`, `offer`, `rejected`) showing elapsed time since applying. Both server and client track token spend per model (`provider_usage` metadata with character-estimation fallback).
- **Evaluation Harness:** A topbar profile/persona selector switches cleanly into server-defined User Persona presets (stashing the user's real `localStorage` profile), triggers an automatic server-initiated resume review, and logs all turns and UI interactions as plain `.json` files under `server/logs/<serverStartDate>/<sessionId>/<personaId>/log.json`.

---

## Architecture Overview & Data Flow

```
cis_4626_final_project/
├── client/                              # Frontend (Vite + React + TypeScript)
│   ├── src/
│   │   ├── core/                        # ApiClient (HTTP Facade), ConfigService (Singleton)
│   │   ├── services/
│   │   │   ├── ChatService.ts           # SSE stream consumer & model diagnostics client
│   │   │   ├── EvaluationService.ts     # Persona preset fetcher & UI interaction logger
│   │   │   ├── HealthService.ts         # Backend health diagnostics client
│   │   │   ├── resume/                  # ResumeImportService, ResumePatchApplier, ResumeSnapshotManager
│   │   │   └── storage/                 # StorageRepository, MasterResumeStore, JobApplicationStore, TokenUsageStore
│   │   ├── hooks/useChatStream.ts       # Streaming chat state, tool-event sync, token counters
│   │   ├── components/
│   │   │   ├── chat/                    # ChatWindow, ChatHeader, ModelStatusPanel, ProviderFailoverBanner
│   │   │   ├── evaluation/              # ProfileAccountSelector (top-right persona switcher)
│   │   │   ├── master/                  # MasterResumeView
│   │   │   ├── resume/                  # ResumeReviewWorkspace, ResumeDocumentPane, ResumeSuggestionDiffCard
│   │   │   └── tracker/                 # ApplicationTrackerTable
│   │   └── App.tsx                      # Root shell, topbar model badge, Undo, Wipe Data, tab routing
│   └── tests/                           # Vitest client & React UI component unit tests
│
├── server/                              # Backend (Node.js + Express + TypeScript)
│   ├── src/
│   │   ├── config/llmPriorityChain.ts   # Ordered <provider>:<model> failover chain
│   │   ├── core/                        # ServerApp (Facade), ConfigService (Singleton), IController
│   │   ├── controllers/                 # BaseController, HealthController, ChatController,
│   │   │                                # ResumeImportController, EvaluationController
│   │   ├── prompts/                     # PromptTemplateRenderer & prompt templates matching spec/
│   │   ├── services/
│   │   │   ├── BaseService.ts           # Shared service base class
│   │   │   ├── ChatService.ts           # Attachment ingestion, prompt rendering, eval turn logging
│   │   │   ├── JobIngestionService.ts   # PDF text extraction (pdfjs-dist) & image validation
│   │   │   ├── LlmService.ts            # Failover orchestrator across LangChain & Mock fallback
│   │   │   ├── ResumeImportService.ts   # LLM + heuristic PDF-to-ResumeDocument importer
│   │   │   ├── evaluation/              # EvaluationPersonaPresets, EvaluationLogService, EvaluationService
│   │   │   └── llm/                     # LangChainStreamRunner, ProviderChainRegistry,
│   │   │                                # ResumeToolRegistry, TokenUsageTracker, LlmDiagnostics, MockLlmRunner
│   │   └── index.ts                     # Express bootstrap entry point
│   └── tests/                           # Vitest unit & Supertest controller integration tests
│
├── spec/                                # Living project specifications & report sections
├── package.json                         # Root npm workspace orchestrator
├── eslint.config.mjs                    # Code-standards enforcement (no ternaries, brace/chain rules)
├── run.py                               # Automated install -> typecheck -> lint -> test -> dev runner
└── .env.example                         # Environment variable template
```

### Request & Failover Data Flow
1. **UI -> API:** The client sends chat history, optional PDF/screenshot attachments, `resumeContext`, and `evaluationMeta` to `POST /api/chat/stream` (or `POST /api/evaluation/personas/:id/review` for persona auto-review).
2. **Ingestion & Prompt Rendering:** `JobIngestionService` decodes uploaded PDFs via `pdfjs-dist`; `ResumeToolRegistry` renders the workspace prompt via `PromptTemplateRenderer`.
3. **Priority-Chain Failover (`LlmService`):** `ProviderChainRegistry` validates credentials and tries configured models in priority order: **Google Gemini → Anthropic Claude → OpenAI → Ollama (Local) → Local Mock Provider** (`mock:mock-resume-agent-v1`).
4. **Tool Calling & Streaming:** `LangChainStreamRunner` binds `emit_gap_summary`, `insert_gap_placeholder`, and `propose_resume_edit`, streams text tokens, emits `status`, `failover`, `meta`, `token`, `gap_report`, `suggestion`, `usage`, and `done` SSE frames, and logs the full turn trace to `server/logs/`.

---

## Local Setup & Running the Application

### Prerequisites
- **Node.js** v18+ (v20+ recommended)
- **npm** v9+
- **Python 3** (for `run.py`)

### 1. Configure Environment Variables
Copy `.env.example` to `.env` at the repository root (never commit `.env` or API keys):
```bash
cp .env.example .env
```

Supported variables:
- `PORT`: Express server port (default: `3001`).
- `NODE_ENV`: `development` | `production` | `test`.
- `CORS_ORIGIN`: Allowed client origin (default: `http://localhost:5173`).
- `GEMINI_API_KEY` (or `GOOGLE_API_KEY`): Google Gemini API key.
- `ANTHROPIC_API_KEY`: Anthropic Claude API key.
- `OPENAI_API_KEY`: OpenAI API key.
- `OLLAMA_BASE_URL`: Local Ollama server URL (e.g., `http://localhost:11434`).
- `MOCK_TEMP_DIR`: Runtime directory for local mock sessions (default: `temp/mock_runtime`).
- `EVAL_LOG_DIR`: Root folder for plain `.json` evaluation logs (default: `logs`, resolving to `server/logs/`).
- `LLM_REQUEST_TIMEOUT_MS`: Per-model stream timeout in ms (default: `20000`).
- `LLM_WAIT_NOTICE_INTERVAL_MS`: Interval for SSE wait notices in ms (default: `3000`).
- `LLM_MAX_RETRIES`: LangChain per-model retry count before failover (default: `0`).
- `VITE_API_BASE_URL`: Optional client API base URL override (defaults to Vite `/api` proxy).

*(If no external API keys are configured, the server automatically skips unconfigured models and runs end-to-end using the built-in `Local Mock Provider`.)*

### 2. Option A — Automated Runner (Recommended)
```bash
python3 run.py
```
`run.py` automatically runs `npm install`, `npm run typecheck`, `npm run lint`, `npm test`, and then launches both dev servers concurrently:
- **Frontend:** [http://localhost:5173](http://localhost:5173)
- **Backend Health:** [http://localhost:3001/api/health](http://localhost:3001/api/health)

### 3. Option B — Root npm Scripts
```bash
npm install
npm run typecheck
npm run lint
npm test
npm run build
npm run dev
```

### 4. Option C — Run Client or Server Independently
```bash
# Server only (port 3001)
cd server && npm install && npm test && npm run dev

# Client only (port 5173)
cd client && npm install && npm test && npm run dev
```
