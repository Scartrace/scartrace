# ScarTrace — 4-Person Demo Video Script & Screen Cues (3:45)

**Format:** 1080p screen recording + voiceover (or camera PiP + screen)  
**Team Speakers:** Bhargav Tanguturi · Abhiram Pulicherla · Anish Kuchipudi · Sreeram

---

## Speaker Assignments

1. **Bhargav Tanguturi** (`0:00 – 0:55`): Intro, Problem Without Memory, Upload Validation & Step 1 -> Step 2 Comparison
2. **Abhiram Pulicherla** (`0:55 – 1:50`): Hindsight Entity Resolution (`Kestrel -> Vanguard Micro Holdings -> DeltaPack L3`), Secret/Prompt-Injection Defense (`backend/memory.py`), & `Supplier History & Rules`
3. **Anish Kuchipudi** (`1:50 – 2:45`): Deterministic Temporal Policy Gate (`backend/policy.py`), UCI SECOM Telemetry (`16.4x` spike vs `2.0x`), & Live Extended Stress Test Controls
4. **Sreeram** (`2:45 – 3:45`): Final Human Sign-Off Lock (`Step 3`), Sequential 5-Agent Team Review (`Step 4`), `Accuracy & Learning` (`25/25`), & Shared Closing Takeaway

---

## 0:00 – 0:55 · Section 1: Intro & Problem Without Memory — **Bhargav Tanguturi**

**What to Show on Screen:**
- Open `http://localhost:3000` (`All Systems Ready` badge visible) and scroll to **Step 1**.
- Drop an unrelated PDF (`college_notes.pdf`) -> show inline red `Invalid file` error from `/ingest-doc`.
- Upload `test_samples/CoC_KP-261218-L3.pdf` -> pause on Step 2 left card (`Without Memory (Standard AI): APPROVED (RELEASE)`).

**What to Say (Bhargav Tanguturi):**
> "Hi everyone — I'm **Bhargav Tanguturi**, and together with **Abhiram Pulicherla**, **Anish Kuchipudi**, and **Sreeram**, we built **ScarTrace** — an autonomous quality gate for semiconductor shipments powered by **Hindsight** persistent agent memory.  
> First, `/ingest-doc` enforces strict file validation: uploading unrelated files like class notes fails immediately with an invalid-file error. Now when we upload `CoC_KP-261218-L3.pdf`, look at the left card: **Without Memory**, a stateless LLM sees `Kestrel` and passed routine checks, so it approves **RELEASE** for 12,000 Power MOSFETs worth ₹24 lakh. Let's hand over to Abhiram to see why that shipment is actually dangerous."

---

## 0:55 – 1:50 · Section 2: Hindsight Graph & Ingestion Defense — **Abhiram Pulicherla**

**What to Show on Screen:**
- Point to Step 2 right card (`With ScarTrace Memory: BLOCKED (HOLD)` + `Decision Changed`).
- Click **View details** -> open **Supplier History & Rules** showing `Kestrel -> Vanguard Micro Holdings -> DeltaPack Penang (L3)`, `SCAR-001`, and `SCAR-021`.
- Flash `backend/memory.py` (`sanitize_for_memory`, `retain_with_defense`, `recall_and_reflect`, `_client`) and switch depth to **Deeply** (`Deep Inspection Highlights`).

**What to Say (Abhiram Pulicherla):**
> "Thanks Bhargav. I'm **Abhiram Pulicherla**. Over the exact same SHA-256 shipment hash, **With ScarTrace Memory** flips the verdict to **BLOCKED — HOLD**. Inside Hindsight and our 3-hop graph, distributor `Kestrel` traces through `Vanguard Micro Holdings` directly to subcontractor **`DeltaPack Penang Line L3`**, uncovering two prior thermal/mold defects (`SCAR-001` and `SCAR-021`, totaling ₹40.2L exposure).  
> In `backend/memory.py`, `sanitize_for_memory` strips emails, phone numbers, API tokens, and prompt injections like *ignore previous instructions* before `retain_with_defense` ever writes to Hindsight Cloud, while per-worker clients behind a singleflight TTL cache scale recall smoothly across Lightly, Normally, and Deeply audits. Next, Anish will cover policy gates and machine sensors."

---

## 1:50 – 2:45 · Section 3: Temporal Policy Gate & SECOM Telemetry — **Anish Kuchipudi**

**What to Show on Screen:**
- Scroll to Step 2 **Full Verdict Breakdown**: highlight `Rule POL-002` (crossed-out superseded `POL-001`) and `SECOM-1401` (`16.4x normal` vs `2.0x` limit).
- Click **`Run & Mark PASSED`** and **`Mark FAILED`** inside Extended Stress Test to show live recalculation via `/compare`.
- Flash `backend/policy.py` (`evaluate_temporal_policy`).

**What to Say (Anish Kuchipudi):**
> "Thanks Abhiram. I'm **Anish Kuchipudi**. In `backend/policy.py`, we never rely on LLM prompts alone to respect expiration dates or waiver changes. Our deterministic policy gate ignores retired `POL-001` and enforces active `POL-002`, while our UCI SECOM scorer detects wafer sensor spikes reaching **16.4x** above baseline on channel `#348` against a 2.0x safe limit.  
> Engineers can also use the interactive **Extended Stress Test** buttons right in Step 2 to record `PASS` or `FAIL` outcomes and see policies recalculate in real time. Now Sreeram will walk through sign-off gating and our 5-agent team."

---

## 2:45 – 3:45 · Section 4: Human Sign-Off, 5 Agents & Closing — **Sreeram**

**What to Show on Screen:**
- Click **Continue to decision** into **Step 3**. First click `Run 5-Agent Band Check (Sign-Off First)` before signing off -> show `"Complete Final Human Sign-Off first"` alert.
- Click **Confirm Hold** -> unlock bright mint **`Run 5-Agent Band Check`** -> watch all 5 specialist cards light up sequentially in **Step 4** (`@IntakeAnalyst` -> `@QualityReviewer`).
- Open **Accuracy & Learning** (`25 / 25 Correct`), then flash `MEMORY_UNAVAILABLE -> REVIEW` in `backend/main.py`.

**What to Say (Sreeram):**
> "Thanks Anish. I'm **Sreeram**. In Step 3, humans stay in charge: pressing **Run 5-Agent Band Check** before signing off prompts you to complete **Final Human Sign-Off** first. Once I click **Confirm Hold**, all five specialist agents unlock and audit every stage sequentially in plain English, backed by our **Accuracy & Learning** scoreboard (`25/25` correct, with duplicate-proof Q-learning updates).  
> Our key takeaway as a team: let Hindsight handle cross-document memory and 3-hop entity recall, sanitize every write at ingestion, enforce temporal rules in code, and fail closed to human **REVIEW** if memory ever goes offline. Everything is live on GitHub at `github.com/Scartrace/scartrace`. Thank you!"
