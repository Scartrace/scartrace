# ScarTrace — 3-Person Demo Video Script & Screen Cues (3:30)

**Format:** 1080p screen recording + voiceover (or camera PiP + screen) · No mention of hackathons  
**Setup before hitting Record:**
1. Run backend on port `8000` (`uvicorn backend.main:app --port 8000`) and frontend on port `3000` (`http://localhost:3000`).
2. Keep VS Code / editor tabs open to: `backend/memory.py`, `backend/policy.py`, `backend/main.py`, and `test_samples/`.
3. Keep `college_notes.pdf` (or any non-shipment PDF), `test_samples/CoC_MS-261218-02.pdf`, and `test_samples/CoC_SM-261218-09.pdf` ready in your file picker.

---

## Speaker Assignments

- **Speaker 1 (Frontend & Ingestion):** Intro, Problem Without Memory, Upload Validation, Step 1 → Step 2 Comparison
- **Speaker 2 (Hindsight Memory & Graph):** `retain` / `recall` / `reflect`, Secret & Injection Defense, Depth Modes, `Supplier History & Rules` 3-Hop Graph, Extended Stress Test Toggle
- **Speaker 3 (Policy Gate, Telemetry & 5-Agent Band):** Temporal Policy Overrides (`backend/policy.py`), Final Human Sign-Off Gate (`Step 3`), Sequential 5-Agent Check (`Step 4`), `Accuracy & Learning` Tab, Closing Takeaway

---

## 0:00 – 0:30 · Section 1: Quick Intro (~30 sec) — **Speaker 1**

**What to Show on Screen:**
- Start on the ScarTrace hero screen at `http://localhost:3000` showing **`All Systems Ready`** in the top-right pill.
- Slowly scroll down to **`Step 1`** (`Check Shipment`).

**What to Say (Speaker 1):**
> "Hi everyone — I'm [Name 1], and along with [Name 2] and [Name 3], we built **ScarTrace** — an autonomous quality intelligence gate for semiconductor shipments powered by **Hindsight** persistent agent memory.  
> Every day, factories receive supplier Certificates of Conformance and wafer sensor CSVs. If you pass those documents to a regular stateless LLM, it only reads the single file in front of it. ScarTrace connects every incoming shipment to corporate ownership aliases, past defect history, active testing rules, and machine sensor baselines before parts enter inventory."

---

## 0:30 – 1:05 · Section 2: The Problem Without Memory (~35 sec) — **Speaker 1**

**What to Show on Screen:**
1. First, drag/upload an unrelated PDF (`college_notes.pdf`) into Step 1. Pause 2 seconds on the red **`Invalid file`** error banner while Steps 2–4 stay hidden.
2. Next, upload **`test_samples/CoC_MS-261218-02.pdf`**.
3. Wait for the dotted wave handoff, then pause on **Step 1** (showing only `Supplier: Meridian Semi`, `Part & Quantity: 8,500× MOSFET`, `Lot Value: ₹15.3L`) and the **left card** of **Step 2**: **`Without Memory (Standard AI)` → `APPROVED (RELEASE)`**.

**What to Say (Speaker 1):**
> "First, notice our strict input gate: if someone accidentally drops an unrelated file like class notes or a non-shipment CSV, `/ingest-doc` rejects it immediately with an invalid-file error instead of guessing.  
> Now let's upload a real shipment report: `CoC_MS-261218-02.pdf` from Meridian Semi. On the left card — **Without Memory** — a standard stateless AI sees that visual, electrical, dimensional, and solderability checks all passed, so it says **APPROVED — RELEASE**.  
> That's the blind spot: vendor paperwork never tells you where the parts were actually made or what failed there three months ago. I'll hand it over to [Name 2] to show how Hindsight catches it."

---

## 1:05 – 2:00 · Section 3: Hindsight Memory, Graph & Live Stress Test (~55 sec) — **Speaker 2**

**What to Show on Screen:**
1. Hover over the **right card** of **Step 2** (`With ScarTrace Memory` → **`BLOCKED (HOLD)`** and **`Decision Changed`** badge).
2. Click **`View details`** next to `Supply chain trace: Meridian Semi → Aurelia Semiconductor Group → NovaChip Suzhou (Line L2)` — this opens the **`Supplier History & Rules`** tab showing the 3-hop graph (`SCAR-002`, `SCAR-022`, `POL-004`).
3. Switch cleanly to editor (`backend/memory.py`) highlighting **`HindsightMemoryEngine._client`**, **`retain_with_defense`**, and **`recall_and_reflect`**.
4. Switch back to **`Check Shipment`** (`Step 1`), click **`Deeply`** to re-run with full Hindsight synthesis (`Deep Inspection Highlights`), then scroll to **Step 2 → `Extended Stress Test & Safety Rules`** and click **`Run & Mark PASSED`**, followed by **`Mark FAILED`**.

**What to Say (Speaker 2):**
> "Thanks [Name 1]. Look at the right card: with **Hindsight** enabled on the exact same SHA-256 shipment payload, the verdict flips from RELEASE to **BLOCKED — HOLD**.  
> When I click **View details**, you can see why: our 3-hop graph in Hindsight resolved distributor `Meridian Semi` through `Aurelia Semiconductor Group` straight to subcontractor **`NovaChip Suzhou Line L2`**, which has two past thermal failures (`SCAR-002` and `SCAR-022`) and an active safety rule (`POL-004`).  
> Inside `backend/memory.py`, `retain_with_defense` scrubs PII, tokens, and prompt-injection phrases before storing anything in Hindsight Cloud, while `recall_and_reflect` scales Hindsight's recall budget and token limits dynamically when an engineer switches between **Lightly**, **Normally**, and **Deeply**. We also create fresh short-lived Hindsight clients per worker thread behind a singleflight cache so concurrent uploads never collide.  
> Back in Step 2, instead of leaving the 72-hour thermal test as static text, engineers can interactively record **`Run & Mark PASSED`** — which clears the missing-test policy hold while preserving sensor and SCAR warnings — or **`Mark FAILED`**, which enforces an immediate safety block. [Name 3] will walk through the policy gate and 5-agent verification."

---

## 2:00 – 2:55 · Section 4: Policy Gate, Human Sign-Off & 5-Agent Band (~55 sec) — **Speaker 3**

**What to Show on Screen:**
1. Briefly flash `backend/policy.py` (`evaluate_temporal_policy`) showing `superseded` / `expired` vs `active` checks.
2. Scroll to **Step 2 → `Full Verdict Breakdown`**, pointing out **`SECOM-0015`** (`11.4×` spike vs `2.0×` safe limit), then click **`Continue to decision →`** into **Step 3**.
3. First click **`Run 5-Agent Band Check (Sign-Off First)`** *before* signing off -> pause briefly on the yellow alert **`Complete Final Human Sign-Off first`**.
4. Click **`Confirm Hold`** -> button unlocks bright mint **`Run 5-Agent Band Check`** -> click it!
5. Watch **Step 4** (`#agentPanel`) open directly: show each of the 5 specialist cards lighting up bright sequentially (`Document Reader`, `Sensor Checker`, `History Investigator`, `Rule Keeper`, `Final Reviewer`) ending with the **`5-Specialist Team Decision`** card (`BLOCKED (HOLD)`) in plain English.
6. Optionally click **`Accuracy & Learning`** tab at the top to show `25 / 25` calibration score and Q-learning strategy rankings.

**What to Say (Speaker 3):**
> "Thanks [Name 2]. In `backend/policy.py`, we never rely purely on an LLM prompt to respect rule expiration dates. Our deterministic temporal gate ignores superseded waivers like `POL-003` and enforces active rules like `POL-004` alongside real UCI SECOM factory sensor spikes — here hitting **11.4x** above normal against a 2.0x limit.  
> In Step 3, humans stay in charge: if I try clicking **Run 5-Agent Band Check** before recording a sign-off, ScarTrace blocks it and asks me to complete **Final Human Sign-Off** first.  
> Once I click **Confirm Hold**, the 5-agent team unlocks and runs sequentially — `@IntakeAnalyst`, `@TelemetryAuditor`, `@MemoryInvestigator`, `@PolicyGatekeeper`, and `@QualityReviewer` — each printing a plain-English explanation of its findings before issuing the final team decision. And over in **Accuracy & Learning**, engineers can track `25/25` benchmark accuracy and upvote or downvote follow-up inspection strategies over time."

---

## 2:55 – 3:25 · Section 5: Closing Key Takeaway (~30 sec) — **All / Speaker 3 (or split 1 line each)**

**What to Show on Screen:**
- Split view of **`backend/main.py`** (lines highlighting `MEMORY_UNAVAILABLE -> REVIEW`) and the completed Step 4 UI + `git` / terminal showing `15 passed` in `pytest -v`.

**What to Say:**
- **Speaker 3:**
  > "Our biggest lesson building ScarTrace: persistent memory only works safely when you wrap it with deterministic engineering guardrails."
- **Speaker 2:**
  > "Use Hindsight for cross-document entity resolution and long-term recall, scrub every ingestion payload so poisoned notes never stick, and fail closed to human **REVIEW** if memory is ever unreachable — never silently fail open to RELEASE."
- **Speaker 1:**
  > "All 15 backend integration tests and our live E2E pipeline are open source on GitHub at `github.com/Scartrace/scartrace`. Thanks for watching!"
