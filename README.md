# PathPilot AI — Autonomous 3D Navigation AI Agent

PathPilot AI is an autonomous 3D navigation agent that interprets natural-language flight requests, uses an LLM exclusively for planning and deterministic tool selection, validates entire 3D polyline segments against bounds, altitude limits, obstacle clearance, and maximum travel distance, retries invalid routes or failed tool calls within bounded limits, and ranks up to three distinct valid routes.

---

## Architecture Overview

```mermaid
flowchart TD
    CLI["run.py CLI<br/>(--scene, --request, --out, --session)"] --> Agent["NavigationAgent<br/>(nav_agent/agent.py)"]
    Agent --> Session["Session Manager<br/>(nav_agent/session.py)"]
    Agent --> Planner["NavigationPlanner<br/>(nav_agent/planner.py)"]
    Planner <-->|Tool Calls & Results| LLM["LLM Client<br/>(nav_agent/llm.py)<br/>OpenAI-compatible / Ollama / Stub"]
    Planner -->|Bounded Retries <= 3| Tools["Deterministic Tool Registry<br/>(nav_agent/tools.py)"]

    Tools --> Constraints["update_constraints"]
    Tools --> Feas["check_feasibility<br/>(nav_agent/feasibility.py)"]
    Tools --> Gen["generate_routes<br/>(3D A* + Detours + Shortcut)"]
    Tools --> Val["validate_route<br/>(nav_agent/validator.py)"]
    Tools --> Met["calculate_metrics<br/>(nav_agent/metrics.py)"]
    Tools --> Rank["rank_routes<br/>(nav_agent/ranking.py)"]

    Val --> Geom["Exact 3D Geometry<br/>(nav_agent/geometry.py)"]
    Met --> Geom
    Rank --> Geom

    Agent --> Result["Schema-Validated Result Builder<br/>(nav_agent/result.py)<br/>schema/result.schema.json"]
    Agent --> Logger["JSONL Audit Logger<br/>(nav_agent/logger.py)<br/>logs/*.jsonl"]
```

### Key Design Principles
- **Separation of Reasoning & Geometry:** The LLM never invents coordinates; it selects deterministic tools (`update_constraints`, `check_feasibility`, `generate_routes`, `validate_route`, `calculate_metrics`, `rank_routes`) and explains computed results.
- **Exact Segment Validation:** Line-segment to axis-aligned box distance is solved analytically as a convex piecewise-quadratic function over $t \in [0, 1]$ with $10^{-6}\text{ m}$ tolerance.
- **Distinct Route Diversity:** Candidate routes are filtered via bidirectional sampled Hausdorff distance ($\ge 1.5\text{ m}$ at $0.02\text{ m}$ resolution).
- **Honesty & Bounded Retries:** At most `12` planning attempts per request and `3` retries per failed tool call. Only routes passing deterministic validation appear in `routes`; `infeasible` is reported only when mathematically proven (`START_OR_GOAL_INVALID`, `DISTANCE_LIMIT`, or separating cross-section / conservative 3D voxel disconnection).

---

## Installation

Python **3.10+** is required.

```powershell
# Activate the existing virtual environment (Windows PowerShell)
.\venv\Scripts\Activate.ps1

# Or install dependencies into a fresh virtual environment
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

---

## Environment Setup

Copy `.env.example` to `.env` and configure your LLM provider (never commit `.env` or API keys):

```ini
LLM_PROVIDER=openai_compatible
LLM_BASE_URL=https://api.groq.com/openai/v1
LLM_MODEL=llama-3.3-70b-versatile
LLM_API_KEY=your_api_key_here
```

### Switching Providers (No Code Changes)
- **Groq / OpenAI-compatible:** Set `LLM_PROVIDER=openai_compatible`, `LLM_BASE_URL`, `LLM_MODEL`, and `LLM_API_KEY`.
- **Local Ollama:** Set `LLM_PROVIDER=ollama`, `LLM_BASE_URL=http://localhost:11434/v1`, `LLM_MODEL=llama3.1` (no API key needed).
- **Offline Stub LLM (for deterministic testing / offline verification):** Set `LLM_PROVIDER=stub`.

---

## Running Commands

### Single Request (Case A)
```powershell
python run.py --scene datasets/case_a.json --request "Find three routes and recommend the shortest." --out results/result_A.json
```

### Multi-Turn Session Workflow (Case A -> Case B -> Case B Greatest Clearance)
```powershell
python run.py --scene datasets/case_a.json --request "Find three routes and recommend the shortest." --out results/result_A.json --session session.json
python run.py --scene datasets/case_a.json --request "Use case B obstacles and limit altitude to 4 m." --out results/result_B.json --session session.json
python run.py --scene datasets/case_a.json --request "Now find the route with the greatest clearance among the feasible routes." --out results/result_B_clearance.json --session session.json
```

### Infeasible Scene (Case C)
```powershell
python run.py --scene datasets/case_c.json --request "Find three routes and recommend the shortest." --out results/result_C.json
```

### Run All Public Cases via Script
```powershell
.\scripts\run_all_cases.ps1
```

---

## Testing Commands

All tests run completely offline with stubbed/mocked LLMs and validate outputs against `schema/result.schema.json`:

```powershell
.\venv\Scripts\python.exe -m pytest -v
```

Covered scenarios:
- `tests/test_geometry.py` — exact point/segment-to-AABB distances, metrics, and $1.5\text{ m}$ distinctness checks
- `tests/test_validator.py` — segment-through-obstacle rejection, exact clearance tolerance, bounds, altitude, distance, and waypoint limits
- `tests/test_success_run.py` — Case A 3-route planning, multi-turn `--session` Case B & greatest-clearance replanning, and ranking tie-breakers
- `tests/test_invalid_route.py` — rejection of invalid direct route and retry recovery
- `tests/test_infeasible.py` — proven infeasibility (Case C wall, invalid start/goal, distance limit) and attempt-budget exhaustion (`not_found`)
- `tests/test_malformed_input.py` — corrupt JSON, invalid bounds, missing scene file, and CLI exit code `0` behavior
- `tests/test_tool_failure.py` — transient tool failure recovery within 3 retries and permanent tool failure termination

---

## Assumptions

- The drone is modeled as a dimensionless 3D point moving along straight-line segments between consecutive waypoints (2 to 30 waypoints).
- Obstacles are axis-aligned bounding boxes (`min` to `max` corners) and scene bounds are inclusive with $10^{-6}\text{ m}$ numerical tolerance.
- When `--session` points to an existing session file, previously active constraints and obstacles are preserved and selectively updated by the new request (`Case X` resolves to `case_<x>.json` inside the `--scene` directory).
- Every run writes a JSON-line execution log under `logs/` and exits with code `0` whenever the target output JSON file is successfully written.

---

## Limitations

- Route generation searches over an adaptive 3D coordinate lattice combined with geometric detours and greedy string-pulling shortcutting; extremely narrow non-axis-aligned diagonal gaps smaller than the lattice resolution may require additional attempts or fallback to `not_found`.
- The conservative voxel infeasibility prover avoids false `infeasible` claims by only marking cells blocked when every point inside the cell is strictly within `clearance` of a single obstacle; tightly interleaved diagonal barriers might exhaust the 12-attempt budget and report `not_found` (`budget_exhausted`) rather than `infeasible` (`proven`).
- When using `LLM_PROVIDER=stub` offline, natural-language constraint parsing relies on deterministic pattern matching rather than a full language model.
