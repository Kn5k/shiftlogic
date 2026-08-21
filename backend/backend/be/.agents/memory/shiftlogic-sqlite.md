---
name: ShiftLogic SQLite configuration
description: Why the ShiftLogic foundation intentionally stays on SQLite in this workspace.
---

The ShiftLogic foundation accepts a configured `DATABASE_URL` only when it is a SQLite URL; otherwise it uses the local SQLite database required by the MVP foundation.

**Why:** The workspace can expose a PostgreSQL `DATABASE_URL` for unrelated services, but this product explicitly requires SQLite and does not include a PostgreSQL driver.

**How to apply:** Keep later ShiftLogic phases on SQLite unless the product requirements explicitly change the database technology.