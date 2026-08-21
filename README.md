# ShiftLogic

> **Constraint-satisfaction shift scheduler and healthcare staffing optimizer.**  
> Includes a Python / Flask solver backend and a Next.js / React interactive operations dashboard.

---

## Architecture Overview

- **Backend** (`backend/backend/be/`):
  - **Framework**: Python 3.13 / Flask 3.1
  - **Solver Engine**: Standalone constraint solver (`scheduler.py`) enforcing:
    - Certification requirements matching
    - Shift overlaps & double-booking prevention
    - Maximum weekly hours limit
    - Minimum rest period between shifts
    - Explicit unavailability dates
  - **Database**: SQLite with SQLAlchemy 2.0 ORM (`shiftlogic.db`)
  - **API Port**: `http://127.0.0.1:5000`

- **Frontend** (`fr/shift-logic/`):
  - **Framework**: Next.js 16 (Turbopack) & React 19
  - **UI / Styling**: Tailwind CSS, Lucide icons
  - **Proxy / Rewrite**: Automatically proxies `/shiftlogic-api/*` to `http://127.0.0.1:5000/*`
  - **Dashboard Port**: `http://localhost:3000`

---

## Quick Start (How to Run Locally)

### Option 1: One Command (Recommended)

From the project root (`shiftlogic/`):

```bash
python run_dev.py
```

*Or on Windows, double-click `run-all.bat` / run `.\run-all.ps1`.*

*Or using npm:*
```bash
npm run dev
```

This launches:
1. **Backend Flask Server** on `http://127.0.0.1:5000`
2. **Frontend Next.js App** on `http://localhost:3000`

Once started, open [http://localhost:3000](http://localhost:3000) in your browser!

---

### Option 2: Running Frontend & Backend in Separate Terminals

#### Terminal 1 — Backend (Flask)
```bash
cd backend/backend/be
python app.py
```
> Server will start at `http://127.0.0.1:5000`

#### Terminal 2 — Frontend (Next.js)
```bash
cd fr/shift-logic
npm run dev
```
> Frontend will start at `http://localhost:3000`

---

## Features & Usage

1. **Live Backend Connectivity Indicator**:
   - The UI automatically checks `http://127.0.0.1:5000/health` and shows a real-time status badge.
2. **One-Click Demo Dataset**:
   - Click **"Quick Start with Demo Dataset"** or **"Load Demo Data"** to automatically populate 11 certified staff members, 21 shift demands across a week, and execute the scheduler solver.
3. **Facility Switcher**:
   - Switch between multiple facilities or create new facilities with persistent isolation.
4. **CSV Import & Export**:
   - Download sample CSV templates directly from the UI.
   - Import your own staff roster and shift requirements in standard CSV format (supporting `,`, `;`, or `|` delimiters).
   - Export generated schedules with filled/unfilled status and conflict explanations.
5. **Interactive Views**:
   - **Overview**: High-level KPIs, fast actions, schedule timeline, and solver results.
   - **Schedule Solver**: Detailed breakdown of assigned clinicians per shift with conflict diagnostic reasons.
   - **Staff Roster**: Searchable list of clinicians, certifications, weekly max hours, and rest constraints.
   - **Shift Demands**: Filterable list of shift timings and certification requirements.

---

## Running Automated Tests

To run the complete backend test suite:

```bash
cd backend/backend/be
python -m pytest test_app.py -v
```

All 14 unit, integration, constraint, and tenant isolation tests will run and validate against the independent schedule verifier.
