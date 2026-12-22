# PathPilot AI — Autonomous 3D Navigation AI Agent & Web Studio

PathPilot AI is a full-stack autonomous 3D drone navigation platform combining a deterministic Python navigation backend (`nav_agent`), a FastAPI REST integration layer (`backend_api`), and an interactive React + Three.js 3D web studio (`frontend`).

---

## Architecture

```mermaid
flowchart TD
    UI["React + Vite + Tailwind + R3F<br/>(frontend/)"] -->|Axios REST /api/*| API["FastAPI Gateway<br/>(backend_api/main.py)"]
    CLI["run.py CLI"] --> Agent["NavigationAgent<br/>(nav_agent/agent.py)"]
    API -->|Delegates directly| Agent

    Agent --> Session["Session Manager<br/>(nav_agent/session.py)"]
    Agent --> Planner["NavigationPlanner<br/>(nav_agent/planner.py)"]
    Planner <-->|Tool Calling| LLM["LLM Client<br/>(OpenAI-compatible / Ollama / Stub)"]
    Planner -->|Bounded Retries <= 3| Tools["Deterministic Tools<br/>(nav_agent/tools.py)"]

    Tools --> Feas["Feasibility Prover<br/>(nav_agent/feasibility.py)"]
    Tools --> Val["Segment Validator<br/>(nav_agent/validator.py)"]
    Tools --> Met["Metrics<br/>(nav_agent/metrics.py)"]
    Tools --> Rank["Ranking Engine<br/>(nav_agent/ranking.py)"]
    Val & Met & Rank --> Geom["Exact 3D Geometry<br/>(nav_agent/geometry.py)"]

    Agent --> Result["Schema Validator<br/>(schema/result.schema.json)"]
    Agent --> Logger["JSONL Audit Logger<br/>(logs/*.jsonl)"]
```

### Layers
1. **Navigation Backend (`nav_agent/`, `run.py`):** Unchanged deterministic 3D navigation engine (adaptive 3D lattice A*, bottleneck-clearance Dijkstra, analytical segment-to-AABB clearance, bidirectional `1.5 m` distinctness, mathematical infeasibility proofs, bounded retries, and JSONL logging).
2. **Backend API (`backend_api/`):** Thin FastAPI wrapper exposing REST endpoints without altering any routing or validation logic:
   - `GET /api/health` — Backend service health status.
   - `GET /api/scenes` — Lists available dataset filenames (`["case_a.json", "case_b.json", "case_c.json"]`).
   - `GET /api/scenes/{scene_name}` — Returns full scene geometry (`bounds`, `obstacles`, `start`, `goal`, constraints) for 3D viewport rendering.
   - `POST /api/navigate` — Accepts `{"scene": "case_a.json", "request": "..."}` (plus optional `session_id` / uploaded `scene_data`) and returns the exact JSON output produced by `NavigationAgent`.
   - `GET /api/session/{session_id}` & `POST /api/session/reset` — Synchronizes or resets multi-turn session state.
3. **Frontend (`frontend/`):** Modern TypeScript SaaS web application built with React, Vite, Tailwind CSS, React Three Fiber (`@react-three/fiber` + `@react-three/drei`), Three.js, Framer Motion, React Icons, Axios, and React Markdown:
   - **Landing Page:** Dark glassmorphism hero with 3D animated quadrotor drone, floating particles, 3D grid, glowing route trajectories, scroll indicator, and capability cards.
   - **3D Navigation Studio:** Two-column responsive workspace with scene dropdown + custom JSON upload, prompt presets, multi-turn session memory, interactive React Three Fiber 3D viewport (Start, Goal, Obstacles, Altitude Cap Plane, Routes R1/R2/R3/Rejected in Green/Blue/Orange/Red, animated moving drone, camera presets), live Navigation Process Viewer, animated Metric Cards, ChatGPT-style AI Decision Markdown panel, Execution Pipeline Timeline, Execution History, Dark/Light mode toggle, Copy JSON, and Download Result JSON.

---

## Screenshots

| Landing Page (3D Animated Hero) | 3D Navigation Studio (Viewport + Controls) |
| --- | --- |
| ![Landing Page Placeholder](docs/screenshots/landing-placeholder.png) | ![Dashboard Viewport Placeholder](docs/screenshots/dashboard-placeholder.png) |

| AI Decision & Execution Timeline | Multi-Route 3D Inspection & History |
| --- | --- |
| ![AI Decision Placeholder](docs/screenshots/ai-decision-placeholder.png) | ![Routes Table Placeholder](docs/screenshots/routes-placeholder.png) |

---

## Installation

### 1. Backend & FastAPI Setup (Python 3.10+)
```powershell
# Activate existing virtual environment (Windows PowerShell)
.\venv\Scripts\Activate.ps1

# Install core + FastAPI dependencies
pip install -r requirements.txt
pip install -r backend_api/requirements.txt
```

### 2. Environment Configuration
Copy `.env.example` to `.env` and configure your LLM provider (or omit API key to run the offline deterministic stub in `backend_api`):
```ini
LLM_PROVIDER=openai_compatible
LLM_BASE_URL=https://api.groq.com/openai/v1
LLM_MODEL=llama-3.3-70b-versatile
LLM_API_KEY=your_api_key_here
```

### 3. Frontend Setup (Node.js 18+)
```powershell
cd frontend
npm install
cd ..
```

---

## Run Commands

### Run FastAPI Backend Server
```powershell
.\venv\Scripts\python.exe -m uvicorn backend_api.main:app --reload --port 8000
```
API docs available at `http://127.0.0.1:8000/docs`.

### Run React + Vite Frontend
```powershell
cd frontend
npm run dev
```
Open `http://localhost:5173` in your browser. Vite automatically proxies `/api/*` requests to `http://127.0.0.1:8000`.

### Run Production Frontend Build
```powershell
cd frontend
npm run build
```

### Run CLI Directly (Unchanged Backend)
```powershell
python run.py --scene datasets/case_a.json --request "Find three routes and recommend the shortest." --out results/result_A.json
```

---

## Testing Commands

### Backend Offline Test Suite
```powershell
.\venv\Scripts\python.exe -m pytest -v
```

### FastAPI Smoke Check
```powershell
.\venv\Scripts\python.exe -c "from fastapi.testclient import TestClient; from backend_api.main import app; c = TestClient(app); print(c.get('/api/scenes').json())"
```

---

## Assumptions & Limitations

- The navigation core models the drone as a dimensionless 3D point across straight-line segments (2 to 30 waypoints) with axis-aligned obstacle boxes and $10^{-6}\text{ m}$ numerical tolerance.
- In `backend_api`, if `LLM_PROVIDER` and `LLM_API_KEY` are not configured in `.env`, the API server automatically falls back to the offline rule-based tool-calling stub (`OfflineRuleBasedStubLLM`) so the web studio works immediately out of the box without exposing or requiring API keys.
- Browser-side execution history is stored in `localStorage`, while multi-turn constraint state is persisted server-side per `session_id` via `nav_agent/session.py`.
