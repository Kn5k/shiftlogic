# shiftlogic
# ShiftLogic

ShiftLogic is a staff scheduling system designed to make workforce planning more structured, transparent, and constraint-aware.

It connects a Next.js frontend to a Flask backend and generates schedules based on staff availability, certifications, working-hour limits, minimum rest requirements, and shift coverage requirements.

The project is intended to demonstrate a practical approach to automated staff scheduling rather than treating scheduling as a simple calendar assignment problem.

## Core Features

* Create and manage facilities
* Add staff with certifications, weekly hour limits, rest requirements, and unavailable dates
* Create shifts with dates, times, required certifications, and minimum staffing requirements
* Generate schedules through the backend scheduling engine
* Identify unfilled shifts and explain scheduling conflicts
* Import staff and shift data from CSV files
* Export scheduling data and generated schedules
* Search and review staff records
* Support flexible CSV column names through intelligent column mapping
* Provide a clear distinction between successfully assigned and unfilled shifts

## Scheduling Model

ShiftLogic treats scheduling as a constraint problem.

A staff member is not simply assigned to the next available shift. The scheduler must consider whether that person:

* Has the required certification
* Is available on the requested date
* Would exceed their maximum weekly hours
* Has received the required amount of rest since previous work
* Can be assigned without creating conflicts with other shifts

When the constraints make complete coverage impossible, ShiftLogic does not silently produce an invalid schedule. Instead, it records the unfilled requirement and provides reasons explaining why the shift could not be completely staffed.

This makes the output useful not only as a schedule, but also as an explanation of the operational constraints affecting that schedule.

## CSV Import

CSV import is deliberately designed to be more flexible than a rigid template-based system.

Users do not have to name their columns exactly `Staff ID`, `Full Name`, or `Max Hours/Week`.

For example, the importer can map variations such as:

```text
Staff ID
StaffID
Employee ID
Worker ID
Stef ID
```

to the same internal staff identifier.

Likewise, variations such as `Certs`, `Credentials`, or `Skills` can be mapped to the certifications field.

The importer normalizes column names, uses known aliases and synonyms, and presents a mapping interface when a column cannot be confidently identified. This allows external datasets to be integrated without forcing users to manually restructure their spreadsheets first.

The important architectural distinction is that CSV terminology is flexible while the internal API and scheduling model remain stable.

## Architecture

The project is divided into two primary applications:

```text
shiftlogic/
├── backend/
│   └── backend/
│       └── be/
│           ├── app.py
│           ├── routes.py
│           ├── models.py
│           ├── database.py
│           ├── scheduler.py
│           ├── validation.py
│           └── serialization.py
│
└── fr/
    └── shift-logic/
        ├── app/
        ├── components/
        ├── lib/
        └── next.config.mjs
```

### Backend

The backend is implemented with Flask and SQLAlchemy.

It exposes endpoints for:

* Facilities
* Staff
* Shifts
* Schedule generation
* Generated schedules
* Health checks

The backend is responsible for validation, persistence, scheduling, and returning structured scheduling results.

### Frontend

The frontend uses Next.js, React, TypeScript, and Tailwind CSS.

It provides the operational interface for creating records, importing data, generating schedules, inspecting assignments, and exporting results.

The frontend communicates with the Flask API through the configured API URL and Next.js proxy configuration.

## Local Development

Start the Flask backend from the backend environment:

```powershell
cd D:\code\github\shiftlogic\backend\backend\be
..\..\..\.venv\Scripts\Activate.ps1
python app.py
```

The backend should become available at:

```text
http://127.0.0.1:5000
```

The health endpoint can be tested with:

```powershell
curl.exe http://127.0.0.1:5000/health
```

A successful response should indicate that the backend is healthy.

In a second terminal, start the frontend:

```powershell
cd D:\code\github\shiftlogic\fr\shift-logic
npm install
npm run dev
```

The frontend will normally be available at:

```text
http://localhost:3000
```

The frontend API configuration is stored in `.env.local`:

```env
NEXT_PUBLIC_API_URL=http://127.0.0.1:5000
```

Both services must be running for the complete application to function locally.

## Development Philosophy

ShiftLogic is built around a simple principle: a scheduling system should explain its decisions, not merely output them.

Real scheduling involves competing constraints. A useful system therefore needs to distinguish between:

1. What the organization requires.
2. What the available workforce can provide.
3. Which constraints prevent complete coverage.
4. What assignments can be made without violating those constraints.

This makes the project suitable for experimenting with scheduling algorithms, constraint solving, workforce optimization, and operational decision-support interfaces.

## Current Scope

ShiftLogic currently focuses on the core scheduling workflow:

```text
Facility
   ↓
Staff + Certifications + Availability
   ↓
Shifts + Coverage Requirements
   ↓
Constraint-based Scheduling
   ↓
Assignments + Unfilled Requirements
   ↓
Review / Export
```

The system is intentionally structured so that the scheduling engine and user interface can evolve independently. This makes it possible to improve the optimization strategy without redesigning the entire application.

## Future Directions

Potential extensions include:

* More sophisticated optimization objectives
* Staff preferences and requested shifts
* Overtime penalties
* Fairness and workload balancing
* Multiple facilities
* Recurring shift templates
* Role-based access control
* Schedule approval workflows
* Audit history
* Database-backed authentication
* Production deployment with a dedicated WSGI server
* More advanced CSV schema detection
* Schedule comparison and optimization metrics

ShiftLogic is ultimately aimed at turning workforce scheduling from a manual allocation exercise into a constraint-aware operational system.
