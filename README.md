# CIS 4626 Final Project: AI Resume & Job Application Planner

A web-based job application planner and resume builder designed with independent, decoupled frontend and backend architectures using TypeScript and Object-Oriented Programming (OOP) design patterns.

---

## Architecture Overview

The system is organized as an npm workspace monorepo where the frontend and backend are completely decoupled and can run or be tested independently.

```
cis_4626_final_project/
├── client/                 # Independent Frontend (Vite + React + TypeScript)
│   ├── src/
│   │   ├── core/           # ApiClient (HTTP Facade), ConfigService (Singleton)
│   │   ├── services/       # HealthService
│   │   ├── App.tsx         # Foundation UI / Status dashboard
│   │   └── main.tsx        # React DOM entry point
│   ├── vite.config.ts      # Vite bundler & development proxy (/api -> :3001)
│   └── package.json
│
├── server/                 # Independent Backend (Node.js + Express + TypeScript)
│   ├── src/
│   │   ├── core/           # ServerApp (Facade), ConfigService (Singleton), IController
│   │   ├── controllers/    # BaseController (Template Method), HealthController
│   │   ├── services/       # BaseService, HealthService
│   │   └── index.ts        # Server bootstrap entry point
│   └── package.json
│
├── package.json            # Root workspace orchestrator
├── run.py                  # Python runner script (installs, tests, starts)
└── tsconfig.base.json      # Shared TypeScript base configuration
```

### OOP Design Patterns Used

#### Backend (Server)
- **Application Facade (`ServerApp`)**: Encapsulates Express setup, middleware configuration (JSON parser, CORS, logging), and server lifecycle (`start`, `stop`).
- **Singleton Pattern (`ConfigService`)**: Centralizes typed environment variable access (`PORT`, `CORS_ORIGIN`, `NODE_ENV`).
- **Interface Segregation (`IController`)**: Defines the standard contract (`path`, `router`) for polymorphic controller registration.
- **Template Method / Layer Supertype (`BaseController`)**: Provides standardized response helpers (`sendSuccess`, `sendError`) and route initialization for all controllers.
- **Controller-Service Architecture (`HealthController` & `HealthService`)**: Decouples HTTP request/response handling from business and system status logic.

#### Frontend (Client)
- **Singleton Pattern (`ConfigService`)**: Centralizes client configuration and API base URL resolution.
- **HTTP Facade & Adapter (`ApiClient`)**: Wraps `fetch` to automatically manage headers, JSON serialization/deserialization, and typed error handling.
- **Service Layer (`HealthService`)**: Injects `ApiClient` to provide high-level, typed methods for querying the server.

---

## Getting Started

### Prerequisites
- **Node.js** (v18 or higher; v20+ recommended)
- **npm** (v9 or higher)
- **Python 3** (for the automated runner script)

### Environment Variables
Copy `.env.example` to `.env` in the root (or in `server/`):
```bash
cp .env.example .env
```

Available variables:
- `PORT`: Port for the Express server (default: `3001`).
- `NODE_ENV`: Environment mode (`development` | `production` | `test`).
- `CORS_ORIGIN`: Allowed frontend origin (default: `http://localhost:5173`).
- `VITE_API_BASE_URL`: Optional custom base URL for the client API (defaults to relative `/api` via Vite dev proxy).

---

## Running the Application

### Option 1: Using the Python Runner (Recommended)
The project includes a convenient, cross-platform Python runner matching course steps:
```bash
python3 run.py
```
This script automatically:
1. Installs all client and server dependencies (`npm install`).
2. Runs all automated unit tests (`npm test`).
3. Starts the backend server and frontend client concurrently (`npm run dev`).

Once started:
- **Frontend**: [http://localhost:5173](http://localhost:5173)
- **Backend API**: [http://localhost:3001/api/health](http://localhost:3001/api/health)

---

### Option 2: Using npm Scripts at the Root

```bash
# Install dependencies for both workspaces
npm install

# Run automated tests
npm test

# Run TypeScript typecheck across all workspaces
npm run typecheck

# Build both client and server for production
npm run build

# Start both servers in development mode
npm run dev
```

---

### Option 3: Running Workspaces Independently

The client and server can be run and tested in complete isolation.

#### Server Only:
```bash
cd server
npm install
npm test
npm run dev
# Server is listening at http://localhost:3001
```

#### Client Only:
```bash
cd client
npm install
npm test
npm run dev
# Client is running at http://localhost:5173
```
