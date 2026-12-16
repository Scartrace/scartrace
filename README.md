# ScarTrace — Autonomous Multi-Agent Supply-Chain Quality & Memory Intelligence

**Built for HackWithHyderabad 4.0**

ScarTrace prevents silent quality escapes by pairing **Hindsight Cloud multi-hop persistent memory** (`retain`, `recall`, `reflect`, Knowledge Pages, Memory Defense) with **real UCI SECOM wafer telemetry drift scoring**, a **deterministic SQLite temporal policy gate**, **contextual bandit Q-learning**, **Groq dual-model evaluation** (`openai/gpt-oss-120b` → `qwen/qwen3-32b`), and a **5-agent Band AI Desktop collaborative mesh**.

---

## Core Architecture

```
Incoming Lot / CoC PDF-CSV
   ├──▶ Memory OFF (Stateless AI, zero Hindsight calls) ──▶ Routine PASS → RELEASE
   └──▶ Memory ON (ScarTrace 5-Agent Band Mesh)
           1. @IntakeAnalyst      → SHA-256 hash + Memory Defense PII/token redaction
           2. @TelemetryAuditor   → UCI SECOM 1,567-row Z-score drift check
           3. @MemoryInvestigator → Hindsight 3-hop graph (Alias → Holding → Site/Line → SCARs)
           4. @PolicyGatekeeper   → Deterministic SQLite temporal policy gate (supersedes/expiry)
           5. @QualityReviewer    → Final gated verdict (HOLD/REVIEW/RELEASE) + Q-learning rank
                                    (Final release authority always remains with a human reviewer)
```

### Key Safeguards
- **Strict Separation of Public & Synthetic Data**: Real UCI SECOM (`1,567` wafer rows, `590` sensors) and NASA PCoE IGBT aging profiles live in `data/public/` with original IDs and source URLs. Synthetic 3-hop supplier graphs, SCARs, temporal policies, shipments, and outcomes (`120` records + `5` sample CoC PDFs) live in `data/synthetic/`.
- **No Fake Memory**: If Hindsight Cloud or Groq times out or is unconfigured, ScarTrace explicitly surfaces `MEMORY_UNAVAILABLE` / degraded badges and escalates to safe `REVIEW` (never silent `RELEASE`).
- **Band AI "Delete Test" Compliance**: All 5 agents (`@IntakeAnalyst`, `@TelemetryAuditor`, `@MemoryInvestigator`, `@PolicyGatekeeper`, `@QualityReviewer`) are separately registered identities on `app.band.ai` communicating via explicit `@mentions` inside the shared Band room. Stopping/removing Band Desktop reports `BAND_UNAVAILABLE`.
- **Idempotent Q-Learning**: `Q_new = Q_old + 0.25 × (R - Q_old)` updates atomically in SQLite (`BEGIN IMMEDIATE`), rejects duplicate `event_id`s (`409 Conflict`), suppresses optional strategies below `-0.25`, and flushes outcomes to Hindsight via a durable SQLite outbox.

---

## Quick Start

### 1. Configure Environment
```bash
cp .env.example .env
# Add your HINDSIGHT_API_KEY and GROQ_API_KEY in .env
```

### 2. Backend Setup & Seeding
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt

# Seed Hindsight Cloud bank (scartrace-prod) + Knowledge Pages
PYTHONPATH=. python backend/seed_loader.py

# Run 25-case Counterfactual Calibration & Pytest Suite
PYTHONPATH=. python backend/flip_check.py
PYTHONPATH=. pytest -v

# Start FastAPI backend on :8000
PYTHONPATH=. uvicorn backend.main:app --reload --port 8000
```

### 3. Frontend Console (Next.js 14)
```bash
cd frontend
npm install
npm run dev
# Open http://localhost:3000
```

---

## API Endpoints
- `GET /health` — Backend, Hindsight Cloud, Groq, Band Desktop 5-agent mesh, SECOM, and SQLite status
- `GET /shipments` — 25 calibrated shipments + SECOM & NASA IGBT public telemetry summaries
- `POST /compare` — Identical SHA-256 input counterfactual Memory OFF vs. Memory ON evaluation
- `POST /ingest-doc` — Live Certificate-of-Conformance (PDF/CSV) extraction + Memory Defense redaction
- `GET /graph/{supplier}` — Normalized 3-hop ownership & SCAR graph
- `GET /policies` & `POST /policies` — Temporal policy registry & live directive creation (`SQLite + Hindsight retain`)
- `GET /strategies` & `POST /feedback` — Contextual bandit Q-scores & atomic simulated/verified outcome updates
- `GET /knowledge-pages` — Hindsight living Knowledge Pages (`/suppliers/deltapack-l3`, `/policies/m48-a`, `/playbooks/corrective-actions`, `/learning/ledger`)
- `GET /benchmark` — Live 25-case counterfactual precision/recall/flip-rate report
- `GET /band/status` & `POST /band/run` — 5-agent Band AI room status & live `@mention` handoff execution
- `POST /decisions/{decision_id}/human-review` — Human reviewer final sign-off

---

## Dataset Attribution
- **UCI SECOM Semiconductor Manufacturing Dataset**: https://archive.ics.uci.edu/dataset/179/secom (1,567 rows, 590 sensors)
- **NASA PCoE IGBT Accelerated Aging Dataset**: https://data.nasa.gov/dataset/insulated-gate-bipolar-transistor-igbt-accelerated-aging
- All supplier names (`DeltaPack Technologies`, `Kestrel`, `NovaChip`, `SiliconMint Precision`, etc.), SCARs, policies, and shipments in `data/synthetic/` are purely fictional hackathon demonstration fixtures.
