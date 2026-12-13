# KarNetra — Municipal Property Tax GIS + AI Platform

KarNetra helps Urban Local Bodies (Nagar Nigam / Nagar Palika) detect **unassessed** and **under-assessed** properties from satellite/drone building footprints and match them against property tax registers—surfacing conservative annual revenue leakage (₹) and giving field inspectors an offline-first PWA to verify flags on the ground.

## Implemented Architecture
- **Backend (`backend/`)**: Python + FastAPI + SQLAlchemy + Shapely + RapidFuzz + OpenPyXL + ReportLab.
  - **PostgreSQL + PostGIS schema**: `infra/schema.sql` & `infra/docker-compose.yml` (core 8 tables: `ulb`, `ward`, `property`, `building`, `match`, `finding`, `visit`, `user`, plus `access_log` for DPDP Act 2023).
  - **Zero-setup local mode**: Automatically initializes SQLite + Shapely spatial engine with realistic seeded Malwa Nagar Palika Parishad pilot data (Ward 14 & Ward 07).
  - **Pipeline**: GeoJSON/raster building ingestion, shadow/3D height floor estimator, residential/commercial/mixed classifier, CSV/Excel register cleaner, Spatial Join + Hindi/English fuzzy matching (`Gali No. 4` <-> `Street 4`, multi-flat & compound support), config-driven conservative tax gap calculator, Excel & PDF Commissioner exports.
- **Frontend (`frontend/`)**: React + TypeScript + Vite + Tailwind CSS + MapLibre GL + Offline-first PWA (Service Worker + IndexedDB outbox queue).
  - Exact theme spec: Ink Navy `#12263A`, Background `#F1F5F3`, Teal `#2F8F83` (matched), Amber `#E8A317` (under-assessed), Crimson `#C8283D` (not in register), `Bricolage Grotesque` + `IBM Plex Sans`, Light/Dark/System theme, Hindi/English toggle, 44px touch targets.
- **GTM & Legal Docs (`docs/`)**:
  - `docs/ULB_Pitch_Deck.md`
  - `docs/ULB_1Page_Pilot_Proposal.md`
  - `docs/MoU_and_Data_Sharing_Agreement_DPDP2023.md`
  - `docs/30_Day_Execution_Checklist.md`

## Quick Start (Local)
1. **Backend**:
   ```powershell
   cd backend
   .\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
   ```
2. **Frontend**:
   ```powershell
   cd frontend
   npm run dev
   ```
3. Open `http://localhost:5173` and use quick demo login (`commissioner`, `superintendent`, or `inspector` / password `karnetra123`).
