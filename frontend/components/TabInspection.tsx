"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  FileUp,
  SearchCheck,
  ShieldAlert,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  UserCheck,
} from "lucide-react";
import type { ComparisonResponse, HealthStatus, InspectionDepth, Shipment } from "@/lib/types";
import { api } from "@/lib/api";
import SecomDriftChart from "@/components/SecomDriftChart";
import { AgentMeshStage, DottedWaveBanner } from "@/components/AmbientBackdrop";

interface Props {
  shipments: Shipment[];
  selectedReportId: string;
  onSelectReportId: (id: string) => void;
  inspectionDepth: InspectionDepth;
  onChangeDepth: (depth: InspectionDepth) => Promise<void> | void;
  comparison: ComparisonResponse | null;
  loading: boolean;
  onRunCompare: (
    reportId: string,
    triggerBand?: boolean,
    depthOverride?: InspectionDepth,
    extendedScreenOverride?: string
  ) => Promise<void>;
  onComparisonUpdate: (res: ComparisonResponse) => void;
  health: HealthStatus | null;
  onOpenSupplierTab: (supplier: string) => void;
}

function SimpleVerdictBadge({ verdict }: { verdict: string }) {
  const v = verdict.toUpperCase();
  if (v === "RELEASE") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#aef6cf]/35 bg-[#aef6cf]/10 px-3.5 py-1 text-xs font-semibold text-[#aef6cf]">
        <CheckCircle2 className="h-3.5 w-3.5" /> APPROVED (RELEASE)
      </span>
    );
  }
  if (v === "HOLD") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/35 bg-rose-500/10 px-3.5 py-1 text-xs font-semibold text-rose-300">
        <ShieldAlert className="h-3.5 w-3.5" /> BLOCKED (HOLD)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-3.5 py-1 text-xs font-semibold text-amber-300">
      <AlertTriangle className="h-3.5 w-3.5" /> NEEDS REVIEW
    </span>
  );
}

const DEPTH_OPTIONS: Array<{ id: InspectionDepth; label: string; hint: string }> = [
  { id: "light", label: "Lightly", hint: "Fast check & rules" },
  { id: "normal", label: "Normally", hint: "Memory + sensors" },
  { id: "deep", label: "Deeply", hint: "Full forensic audit" },
];

const AGENT_SEQUENCE = [
  { role: "Document Reader", code: "@IntakeAnalyst", waitDesc: "Reading incoming file, lot ID & test checklist..." },
  { role: "Sensor Checker", code: "@TelemetryAuditor", waitDesc: "Comparing machine sensors against safe limits..." },
  { role: "History Investigator", code: "@MemoryInvestigator", waitDesc: "Tracing factory ownership & past defects..." },
  { role: "Rule Keeper", code: "@PolicyGatekeeper", waitDesc: "Checking active vs expired safety directives..." },
  { role: "Final Reviewer", code: "@QualityReviewer", waitDesc: "Writing plain-English team decision..." },
];

export default function TabInspection({
  shipments,
  selectedReportId,
  onSelectReportId,
  inspectionDepth,
  onChangeDepth,
  comparison,
  loading,
  onRunCompare,
  onComparisonUpdate,
  health,
  onOpenSupplierTab,
}: Props) {
  const [showSimpleDetails, setShowSimpleDetails] = useState(false);
  const [showDeveloperJson, setShowDeveloperJson] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [humanSignoff, setHumanSignoff] = useState<string | null>(null);
  const [chosenDecision, setChosenDecision] = useState<"RELEASE" | "HOLD" | "REVIEW" | null>(null);
  const [signoffGateWarning, setSignoffGateWarning] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [bandRunning, setBandRunning] = useState(false);
  const [activeAgentIdx, setActiveAgentIdx] = useState(5);

  // Progressive step visibility & wave handoff state: starts strictly on Step 1 until upload/sample
  const [visibleStage, setVisibleStage] = useState<1 | 2 | 3 | 4>(1);
  const [revealNonce, setRevealNonce] = useState(0);
  const [handoff, setHandoff] = useState<{
    active: boolean;
    targetStage: 2 | 3;
    label: string;
  } | null>(null);
  const transitionIdRef = useRef(0);
  const handoffElRef = useRef<HTMLDivElement | null>(null);

  const activeShipment = comparison?.shipment || null;

  const scrollIntoCenterOrStart = (id: string, block: ScrollLogicalPosition) => {
    window.requestAnimationFrame(() => {
      const el = document.getElementById(id);
      if (el) {
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block });
      }
    });
  };

  /** Play the dotted wave handoff during loading/transition before revealing Step 2 or Step 3. */
  const transitionWithWave = async (
    targetStage: 2 | 3,
    label: string,
    asyncWork?: () => Promise<boolean | void>
  ) => {
    const tid = ++transitionIdRef.current;
    const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const minWaveMs = reduced ? 0 : 1000;

    setHandoff({ active: true, targetStage, label });
    window.requestAnimationFrame(() => {
      handoffElRef.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
    });

    let ok = true;
    try {
      const [workResult] = await Promise.all([
        asyncWork ? asyncWork() : Promise.resolve(true),
        new Promise<void>((resolve) => window.setTimeout(resolve, minWaveMs)),
      ]);
      if (workResult === false) ok = false;
    } finally {
      if (transitionIdRef.current === tid) {
        setHandoff(null);
        if (ok) {
          setVisibleStage((prev) => (targetStage === 2 ? 2 : (Math.max(prev, targetStage) as 1 | 2 | 3 | 4)));
          setRevealNonce((n) => n + 1);
          const targetId = targetStage === 2 ? "stage2" : targetStage === 3 ? "stage3" : "agentPanel";
          scrollIntoCenterOrStart(targetId, "start");
        }
      }
    }
  };

  useEffect(() => {
    return () => {
      transitionIdRef.current += 1;
    };
  }, []);

  const handleFile = async (file: File) => {
    setUploading(true);
    setError(null);
    setHumanSignoff(null);
    setChosenDecision(null);
    setSignoffGateWarning(false);
    setVisibleStage(1);
    await transitionWithWave(2, `Scanning ${file.name} • matching historical evidence`, async () => {
      try {
        const res = await api.ingestDoc(file, false, inspectionDepth);
        setUploadedFileName(file.name);
        onComparisonUpdate(res);
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not read that file");
        return false;
      } finally {
        setUploading(false);
      }
    });
  };

  const handleSampleRun = async (reportId: string, label: string) => {
    setUploadedFileName(null);
    onSelectReportId(reportId);
    setHumanSignoff(null);
    setChosenDecision(null);
    setSignoffGateWarning(false);
    setVisibleStage(1);
    await transitionWithWave(2, label, async () => {
      await onRunCompare(reportId, false);
      return true;
    });
  };

  const handleDepthChange = async (depth: InspectionDepth) => {
    if (!comparison) {
      await onChangeDepth(depth);
      return;
    }
    const label =
      depth === "deep"
        ? "Running deep forensic audit • checking history & sensors"
        : depth === "light"
        ? "Running quick screen • verifying active safety rules"
        : "Connecting shipment signals to supplier memory";
    await transitionWithWave(2, label, async () => {
      await onChangeDepth(depth);
      return true;
    });
  };

  const handleBandRun = async () => {
    if (!activeShipment) return;
    if (!chosenDecision) {
      setSignoffGateWarning(true);
      if (visibleStage < 3) {
        await transitionWithWave(3, "Preparing final human sign-off");
      } else {
        scrollIntoCenterOrStart("stage3", "center");
      }
      return;
    }
    setSignoffGateWarning(false);
    const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const stepMs = reduced ? 0 : 650;

    setError(null);
    setVisibleStage(4);
    setBandRunning(true);
    setActiveAgentIdx(0);
    setRevealNonce((n) => n + 1);
    scrollIntoCenterOrStart("agentPanel", "start");

    const apiPromise = api.runBandMesh(
      activeShipment.report_id,
      inspectionDepth,
      activeShipment.extended_screen_status
    );
    const sequencePromise = (async () => {
      for (let i = 0; i < 5; i++) {
        setActiveAgentIdx(i);
        if (stepMs > 0) {
          await new Promise<void>((resolve) => window.setTimeout(resolve, stepMs));
        }
      }
    })();

    try {
      const [res] = await Promise.all([apiPromise, sequencePromise]);
      onComparisonUpdate(res);
      setActiveAgentIdx(5);
    } catch (err) {
      await sequencePromise;
      setError(err instanceof Error ? err.message : "Team review check failed");
      setActiveAgentIdx(5);
    } finally {
      setBandRunning(false);
    }
  };

  const handleExtendedScreenUpdate = async (nextStatus: "NOT_PERFORMED" | "PASS" | "FAIL") => {
    if (!comparison) return;
    setError(null);
    setHumanSignoff(null);
    setChosenDecision(null);
    setSignoffGateWarning(false);
    const label =
      nextStatus === "PASS"
        ? "Recording extended stress test PASS • recalculating verdict"
        : nextStatus === "FAIL"
        ? "Recording extended stress test FAIL • updating safety gate"
        : "Resetting extended stress test status • recalculating verdict";
    await transitionWithWave(2, label, async () => {
      await onRunCompare(comparison.shipment.report_id, false, inspectionDepth, nextStatus);
      return true;
    });
  };

  const handleHumanDecision = async (verdict: "RELEASE" | "HOLD" | "REVIEW") => {
    if (!comparison) return;
    setChosenDecision(verdict);
    setSignoffGateWarning(false);
    try {
      const res = await api.submitHumanReview(comparison.on_result.decision_id, verdict, "Quality Lead");
      setHumanSignoff(`Saved final call: ${res.human_verdict}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save decision");
    }
  };

  const handleFeedback = async (reward: 1 | -1) => {
    if (!comparison) return;
    const topStrategy = comparison.on_result.strategies[0]?.strategy_id || "provenance_audit";
    try {
      const res = await api.submitFeedback({
        decision_id: comparison.on_result.decision_id,
        event_id: `EVT-SIMPLE-${Date.now()}`,
        strategy_id: topStrategy,
        reward,
        rationale: reward === 1 ? "Confirmed helpful check" : "Marked unhelpful",
        simulated: true,
      });
      setFeedbackMsg(
        `Saved helpfulness vote (${res.q_before.toFixed(2)} → ${res.q_after.toFixed(2)})`
      );
      await onRunCompare(comparison.shipment.report_id, false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save feedback");
    }
  };

  const scItems = comparison?.on_result.evidence.filter((e) => e.kind === "SCAR") || [];
  const activePol = comparison?.on_result.active_policy;
  const supPol = comparison?.on_result.superseded_policy;
  const deepFindings = comparison?.on_result.deep_findings;
  const hasBandVerdict =
    comparison?.band_trace && comparison.band_trace.band_status !== "PREVIEW_ONLY";

  // Workflow stage tracking matching `.flow`
  const flowStep = handoff?.active
    ? handoff.targetStage
    : bandRunning || (visibleStage >= 4 && hasBandVerdict)
    ? 4
    : visibleStage >= 3 || chosenDecision
    ? 3
    : comparison
    ? 2
    : 1;

  const isRisky = comparison?.on_result.gate_verdict !== "RELEASE";
  const resolvedLine =
    comparison?.on_result.hop_path[2]?.split(": ")[1] ||
    comparison?.on_result.hop_path[1]?.split(": ")[1] ||
    comparison?.shipment.supplier ||
    "Factory line";

  return (
    <div className="space-y-7">
      {/* 1. EXACT INTRO HERO SECTION matching `scartrace _ games.html` over live 3D #scene */}
      <section className="scar-intro portfolio-reactive flex min-h-[260px] flex-col justify-between gap-6 p-6 sm:min-h-[340px] sm:flex-row sm:items-end sm:p-11">
        <div className="relative z-10 max-w-[590px]">
          <div className="inline-flex items-center gap-2 font-mono text-[11px] tracking-[0.13em] text-[#b9bac0]">
            <span className="h-[7px] w-[7px] rounded-full bg-white shadow-[0_0_12px_white]" />
            SUPPLY CHAIN / QUALITY INTELLIGENCE
          </div>
          <h1 className="mt-5 text-4xl font-semibold leading-[1.02] tracking-[-0.06em] text-white sm:text-6xl">
            Every shipment.
            <br />
            <em className="not-italic text-[#b5b5b5]">Informed by memory.</em>
          </h1>
          <p className="mt-4 max-w-[490px] text-[15px] leading-relaxed text-[#c4c4c4]">
            Inspect semiconductor shipments, uncover historical risks and coordinate five specialist agents before making a quality decision.
          </p>
          <a
            href="#stage1"
            className="mt-5 inline-flex items-center gap-8 rounded-full bg-[#f3f3f3] px-5 py-3 text-xs font-semibold text-[#101014] transition hover:bg-[#aef6cf]"
          >
            Start inspection <span>↘</span>
          </a>
        </div>

        <div
          aria-hidden="true"
          className="relative z-10 hidden flex-col items-end justify-between gap-12 self-stretch text-right font-mono text-[11px] tracking-[0.14em] text-zinc-300 drop-shadow-[0_2px_8px_#000] md:flex"
        >
          <span>SC / 01</span>
          <span className="leading-relaxed">
            INSPECT
            <br />
            RECALL
            <br />
            DECIDE
          </span>
        </div>
      </section>

      {/* 2. GUIDED WORKFLOW HEADER + UNDERLINE FLOW BAR (production-ready, zero prototype bar) */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tracking-[0.13em] text-[#b9bac0]">
          <span>INSPECTION WORKSPACE</span>
          <span>01 — 04 / GUIDED WORKFLOW</span>
        </div>

        <div aria-label="Inspection progress" className="grid grid-cols-4 gap-0">
          {(
            [
              { n: 1, label: "01 · Input", id: "stage1" },
              { n: 2, label: "02 · History", id: "stage2" },
              { n: 3, label: "03 · Decision", id: "stage3" },
              { n: 4, label: "04 · Agents", id: "agentPanel" },
            ] as const
          ).map((s) => {
            const isCurrent = flowStep === s.n;
            const isComplete = flowStep > s.n;
            return (
              <button
                key={s.n}
                type="button"
                onClick={() => {
                  if (s.n === 1) {
                    scrollIntoCenterOrStart("stage1", "start");
                  } else if (s.n <= visibleStage && !handoff?.active) {
                    if (s.n === 4 && !hasBandVerdict && !bandRunning) {
                      void handleBandRun();
                    } else {
                      scrollIntoCenterOrStart(s.id, "start");
                    }
                  } else if (comparison && s.n === 3) {
                    void transitionWithWave(3, "Preparing inspection decision · loading human sign-off");
                  } else if (comparison && s.n === 4) {
                    void handleBandRun();
                  }
                }}
                className={`border-b-2 px-1 pb-3.5 pt-2 text-left text-[11px] transition-colors sm:text-xs ${
                  isCurrent
                    ? "border-[#aef6cf] font-bold text-[#aef6cf]"
                    : isComplete
                    ? "border-[#5fe6a0] text-zinc-200"
                    : "border-white/20 text-[#a9a9ad] hover:text-white"
                }`}
              >
                {s.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. STEP 1 (#stage1): Automated Upload + Depth Mode (Zero Manual Dropdown) */}
      <section
        id="stage1"
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void handleFile(f);
        }}
        className={`scar-card portfolio-reactive scroll-mt-24 p-6 sm:p-8 ${
          dragOver ? "border-[#aef6cf] ring-1 ring-[#aef6cf]/30" : ""
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.17em] text-[#c2c5c9]">Step 1</div>
            <h2 className="mt-2 text-2xl font-medium tracking-[-0.045em] text-white">
              Upload Shipment Document (Auto-Detected)
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              Drop any PDF or CSV—ScarTrace automatically reads the lot, supplier, parts, and tests without manual selection.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleSampleRun("RPT-001", "Tracing comparable shipments and memory evidence")}
              className="rounded-[9px] border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs text-zinc-200 transition hover:border-white/40 hover:bg-white/[0.08]"
            >
              Sample: Risky Lot
            </button>
            <button
              type="button"
              onClick={() => void handleSampleRun("RPT-025", "Verifying clean shipment baseline and safety rules")}
              className="rounded-[9px] border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs text-zinc-200 transition hover:border-white/40 hover:bg-white/[0.08]"
            >
              Sample: Safe Lot
            </button>
          </div>
        </div>

        {/* Upload Zone */}
        <label className="mt-5 flex cursor-pointer flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed border-white/25 bg-[#060807]/85 px-6 py-7 text-center transition hover:border-[#aef6cf]/60 hover:bg-white/[0.02]">
          <div className="flex items-center gap-2 rounded-[12px] bg-[#f3f3f3] px-5 py-3 text-xs font-semibold text-[#0b0d0c] transition hover:bg-[#aef6cf]">
            <FileUp className="h-4 w-4" />
            {uploading ? "Reading & Auto-Detecting..." : "Upload PDF / CSV File"}
          </div>
          <span className="text-xs text-zinc-400">
            or drag &amp; drop a file here · Lot, supplier, quantity &amp; sensor data are detected automatically
          </span>
          <input
            type="file"
            accept=".pdf,.csv,.txt"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFile(f);
              e.target.value = "";
            }}
          />
        </label>

        {/* Inspection Depth Selector: Lightly / Normally / Deeply */}
        <div className="mt-4 flex flex-col gap-3 rounded-xl border border-white/10 bg-[#060807]/80 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-xs text-zinc-300">
            <SearchCheck className="h-4 w-4 shrink-0 text-[#aef6cf]" />
            <span>How thoroughly should ScarTrace inspect?</span>
          </div>
          <div className="grid w-full grid-cols-3 gap-1.5 rounded-xl border border-white/10 bg-[#0d100f] p-1 sm:w-auto">
            {DEPTH_OPTIONS.map((opt) => {
              const active = inspectionDepth === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={loading || uploading}
                  onClick={() => void handleDepthChange(opt.id)}
                  className={`rounded-lg px-2.5 py-1.5 text-left transition sm:px-3.5 ${
                    active ? "bg-[#efefef] text-[#0b0d0c]" : "text-zinc-400 hover:text-white"
                  }`}
                >
                  <div className="text-[11px] font-semibold sm:text-xs">{opt.label}</div>
                  <div className={`text-[9px] leading-tight sm:text-[10px] ${active ? "text-zinc-700" : "text-zinc-500"}`}>{opt.hint}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Auto-Detected Shipment Summary */}
        {activeShipment && (
          <div className="mt-5 border-t border-white/10 pt-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-[#aef6cf]">
                {uploadedFileName
                  ? `Auto-detected from ${uploadedFileName}`
                  : `Active Sample: ${activeShipment.lot_id}`}
              </span>
              <span className="font-mono text-[11px] text-zinc-400">Lot {activeShipment.lot_id}</span>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <span className="text-[11px] text-zinc-500">Supplier</span>
                <div className="font-semibold text-white">{activeShipment.supplier}</div>
              </div>
              <div>
                <span className="text-[11px] text-zinc-500">Part &amp; Quantity</span>
                <div className="font-semibold text-white">
                  {activeShipment.qty.toLocaleString()}× {activeShipment.part_family}
                </div>
              </div>
              <div>
                <span className="text-[11px] text-zinc-500">Lot Value</span>
                <div className="font-semibold text-white">
                  ₹{(activeShipment.total_inr / 100000).toFixed(1)}L
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {error && (
        <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* 4. DOTTED WAVE HANDOFF (#handoff) BETWEEN STEPS */}
      {((handoff?.active && handoff.targetStage === 2) || ((loading || uploading) && !handoff)) && (
        <div ref={handoffElRef}>
          <DottedWaveBanner
            label={
              handoff?.label ||
              (uploading
                ? "Scanning document · matching historical evidence"
                : inspectionDepth === "deep"
                ? "Running deep audit · connecting factory signals & memory"
                : "Connecting shipment signals to supplier memory")
            }
          />
        </div>
      )}

      {/* 5. STEP 2 (#stage2): Comparison + Signature `.historyline` 3-Node Timeline */}
      {comparison && !loading && (!handoff?.active || handoff.targetStage > 2) && visibleStage >= 2 && (
        <section
          key={`stage2-${revealNonce}`}
          id="stage2"
          className="motion-split scroll-mt-24 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-[0.17em] text-[#c2c5c9]">Step 2</div>
              <h2 className="mt-1.5 text-2xl font-medium tracking-[-0.045em] text-white">
                Does History Change the Decision?
              </h2>
            </div>
            <span className="rounded-full border border-[#aef6cf]/25 bg-black/60 px-3.5 py-1 text-[11px] text-zinc-200">
              Mode:{" "}
              <strong className="text-[#aef6cf]">
                {DEPTH_OPTIONS.find((d) => d.id === (comparison.inspection_depth || inspectionDepth))?.label || "Normally"}
              </strong>
            </span>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="scar-card portfolio-reactive motion-target min-h-[220px] p-6 sm:p-7">
              <div className="text-xs text-[#c2c2c6]">Without Memory (Standard AI)</div>
              <div className="mt-3">
                <SimpleVerdictBadge verdict={comparison.off_result.verdict} />
              </div>
              <p className="mt-4 text-sm leading-relaxed text-zinc-300">{comparison.off_result.reason}</p>
            </div>

            <div className="scar-card scar-card-mint portfolio-reactive motion-target min-h-[220px] p-6 sm:p-7">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#c2c2c6]">With ScarTrace Memory</span>
                {comparison.flipped && (
                  <span className="text-xs font-medium text-[#aef6cf]">Decision Changed</span>
                )}
              </div>
              <div className="mt-3">
                <SimpleVerdictBadge verdict={comparison.on_result.gate_verdict} />
              </div>

              {comparison.on_result.memory_status !== "OK" && (
                <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  History memory temporarily unreachable — held for human safety check.
                </div>
              )}

              <p className="mt-4 text-sm leading-relaxed text-zinc-100">{comparison.on_result.reason}</p>

              <hr className="my-4 border-white/10" />

              <div className="space-y-2 text-xs text-zinc-300">
                {comparison.on_result.hop_path.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-zinc-500">Supply chain trace: </span>
                      <span>
                        {comparison.on_result.hop_path
                          .slice(0, 3)
                          .map((h) => h.split(": ")[1] || h)
                          .join(" → ")}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenSupplierTab(comparison.shipment.supplier)}
                      className="rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1 text-[11px] text-zinc-200 hover:border-white/40"
                    >
                      View details
                    </button>
                  </div>
                )}

                {scItems.length > 0 && (
                  <div>
                    <span className="text-zinc-500">Past failures found: </span>
                    <span className="text-rose-300">{scItems.map((s) => s.id).join(", ")}</span>
                  </div>
                )}

                {activePol && (
                  <div>
                    <span className="text-zinc-500">Required safety test: </span>
                    <span className="text-amber-300">
                      {activePol.required_test.replaceAll("_", " ")} (Rule {activePol.id})
                    </span>
                    {supPol && <span className="ml-2 text-zinc-500 line-through">old {supPol.id}</span>}
                  </div>
                )}

                <div>
                  <span className="text-zinc-500">Factory sensor check: </span>
                  <span
                    className={
                      comparison.secom_context.drift_level === "HIGH"
                        ? "text-[#fda4af]"
                        : comparison.secom_context.drift_level === "MODERATE"
                        ? "text-amber-300"
                        : "text-[#aef6cf]"
                    }
                  >
                    {comparison.secom_context.drift_level === "HIGH"
                      ? "Unusual sensor readings detected"
                      : comparison.secom_context.drift_level === "MODERATE"
                      ? "Slightly elevated readings"
                      : "All sensor readings normal"}
                  </span>
                </div>

                {comparison.on_result.redactions.length > 0 && (
                  <div className="flex items-center gap-1.5 text-[#aef6cf]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Auto-hid {comparison.on_result.redactions.length} sensitive item(s) before storing in memory
                  </div>
                )}
              </div>

              {deepFindings && (
                <div className="mt-4 rounded-xl border border-[#aef6cf]/20 bg-black/50 p-4 text-xs">
                  <div className="font-semibold text-[#aef6cf]">Deep Inspection Highlights</div>
                  <div className="mt-2 grid grid-cols-2 gap-3 text-zinc-300 sm:grid-cols-4">
                    <div>
                      <div className="text-[10px] text-zinc-500">Past Cases Checked</div>
                      <div className="font-semibold text-white">{deepFindings.recalled_memory_count}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-zinc-500">Past Defect Cost</div>
                      <div className="font-semibold text-rose-300">
                        ₹{(deepFindings.total_historical_exposure_inr / 100000).toFixed(1)}L
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-zinc-500">Sensor Warnings</div>
                      <div className="font-semibold text-white">{deepFindings.anomalous_sensor_count}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-zinc-500">Aging Tests Compared</div>
                      <div className="font-semibold text-white">{deepFindings.igbt_reference_profiles}</div>
                    </div>
                  </div>
                  {deepFindings.hindsight_synthesis && (
                    <div className="mt-2.5 border-t border-white/[0.08] pt-2 text-zinc-300">
                      <span className="text-zinc-500">Memory summary: </span>
                      {deepFindings.hindsight_synthesis}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* DETAILED HOLD / REVIEW REASON & ACTION PLAN */}
          <div
            id="verdictDiagnostics"
            className={`scar-card portfolio-reactive p-5 sm:p-6 ${
              comparison.on_result.gate_verdict === "HOLD"
                ? "border-rose-500/35"
                : comparison.on_result.gate_verdict === "REVIEW"
                ? "border-amber-500/35"
                : "border-[#aef6cf]/30"
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-[0.17em] text-zinc-400">
                  Full Verdict Breakdown &amp; Required Actions
                </div>
                <h3 className="mt-1 text-base font-semibold text-white">
                  {comparison.on_result.gate_verdict === "HOLD"
                    ? "Why This Shipment Is Blocked From Inventory (Detailed Reasons)"
                    : comparison.on_result.gate_verdict === "REVIEW"
                    ? "Why This Shipment Needs Engineering Review (Detailed Reasons)"
                    : "Why This Shipment Is Safe to Release"}
                </h3>
              </div>
              <SimpleVerdictBadge verdict={comparison.on_result.gate_verdict} />
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
              {/* 1. Extended Stress Test & Safety Rule Requirements */}
              <div className="rounded-xl border border-white/10 bg-black/45 p-4 text-xs">
                <div className="font-semibold text-amber-300">
                  Extended Stress Test &amp; Safety Rules
                </div>
                {activePol ? (
                  <p className="mt-1.5 text-zinc-200">
                    <strong>Rule {activePol.id}</strong> ({activePol.title}) applies to{" "}
                    <strong>{activePol.site} ({activePol.line})</strong>, approved by {activePol.approved_by}.
                  </p>
                ) : (
                  <p className="mt-1.5 text-zinc-300">
                    Record or update extended burn-in / stress screening results for Lot{" "}
                    <strong className="text-white">{comparison.shipment.lot_id}</strong> below.
                  </p>
                )}
                <p className="mt-1.5 text-zinc-300">
                  Target test:{" "}
                  <strong className="text-white">
                    {(comparison.on_result.missing_required_tests[0] || activePol?.required_test || "extended thermal stress screen").replaceAll("_", " ")}
                  </strong>{" "}
                  — current status:{" "}
                  <strong
                    className={
                      comparison.shipment.extended_screen_status === "PASS"
                        ? "text-[#aef6cf]"
                        : comparison.shipment.extended_screen_status === "FAIL"
                        ? "text-rose-300"
                        : "text-amber-300"
                    }
                  >
                    {comparison.shipment.extended_screen_status.replaceAll("_", " ")}
                  </strong>
                  .
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {(
                    [
                      { status: "NOT_PERFORMED", label: "Not Performed" },
                      { status: "PASS", label: "Run & Mark PASSED" },
                      { status: "FAIL", label: "Mark FAILED" },
                    ] as const
                  ).map((item) => {
                    const isCur = comparison.shipment.extended_screen_status.toUpperCase() === item.status;
                    return (
                      <button
                        key={item.status}
                        type="button"
                        disabled={loading}
                        onClick={() => void handleExtendedScreenUpdate(item.status)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                          isCur
                            ? item.status === "PASS"
                              ? "border-[#aef6cf] bg-[#aef6cf]/20 text-[#aef6cf]"
                              : item.status === "FAIL"
                              ? "border-rose-400 bg-rose-500/20 text-rose-200"
                              : "border-amber-400 bg-amber-500/15 text-amber-200"
                            : "border-white/15 bg-white/[0.04] text-zinc-300 hover:border-white/40 hover:text-white"
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
                {supPol && (
                  <p className="mt-2 text-[11px] text-zinc-400">
                    Note: Prior waiver/rule <span className="line-through">{supPol.id}</span> is expired/replaced and cannot waive this check.
                  </p>
                )}
              </div>

              {/* 2. Past Failure History (SCARs) with Dates, Failed Tests, and Cost */}
              <div className="rounded-xl border border-white/10 bg-black/45 p-4 text-xs">
                <div className="font-semibold text-rose-300">
                  {scItems.length > 0
                    ? `Past Factory Defect History (${scItems.length} SCAR Record${scItems.length > 1 ? "s" : ""})`
                    : "Factory Defect & History Check"}
                </div>
                {scItems.length > 0 ? (
                  <ul className="mt-2 space-y-2 text-zinc-300">
                    {scItems.map((sc) => (
                      <li key={sc.id} className="rounded-lg border border-rose-500/20 bg-rose-500/[0.05] px-3 py-2">
                        <div className="font-semibold text-rose-200">{sc.title}</div>
                        <div className="mt-0.5 text-zinc-300">{sc.detail}</div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1.5 text-[#aef6cf]">
                    No prior defect reports found along {resolvedLine}.
                  </p>
                )}
              </div>

              {/* 3. Factory Sensor Readings Detail */}
              <div className="rounded-xl border border-white/10 bg-black/45 p-4 text-xs">
                <div className="font-semibold text-zinc-100">Factory Sensor Telemetry Details</div>
                <p className="mt-1.5 text-zinc-300">
                  Sensor profile <strong>{comparison.secom_context.secom_ref_id}</strong> recorded an average variation of{" "}
                  <strong>{comparison.secom_context.rms_zscore.toFixed(1)}× normal</strong> and a peak spike of{" "}
                  <strong className={comparison.secom_context.max_abs_zscore >= 2 ? "text-rose-300" : "text-[#aef6cf]"}>
                    {comparison.secom_context.max_abs_zscore.toFixed(1)}× normal
                  </strong>{" "}
                  (safe limit: 2.0×).
                </p>
                {comparison.secom_context.anomalous_sensors.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {comparison.secom_context.anomalous_sensors.slice(0, 4).map((s) => (
                      <span
                        key={s.sensor_id}
                        className="rounded-md border border-rose-500/25 bg-rose-500/10 px-2 py-0.5 text-[11px] text-rose-200"
                      >
                        Sensor #{s.sensor_id.replace(/^S/i, "")}: {Math.abs(s.z_score).toFixed(1)}× normal
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* 4. Actionable Resolution Steps */}
              <div className="rounded-xl border border-white/10 bg-black/45 p-4 text-xs">
                <div className="font-semibold text-[#aef6cf]">What Your Team Should Do Next</div>
                <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-zinc-200">
                  {comparison.on_result.gate_verdict === "RELEASE" ? (
                    <>
                      <li>Shipment passed paperwork, safety rules, supplier history, and factory sensor checks.</li>
                      <li>Proceed to Step 3 to record final approval if required by receiving SOP.</li>
                    </>
                  ) : (
                    <>
                      <li>
                        <strong>Hold Lot {comparison.shipment.lot_id}</strong> ({comparison.shipment.qty.toLocaleString()}× {comparison.shipment.part}) in receiving quarantine—do not move to production.
                      </li>
                      {comparison.on_result.missing_required_tests.length > 0 && (
                        <li>
                          Request or run a verified{" "}
                          <strong>{comparison.on_result.missing_required_tests[0].replaceAll("_", " ")}</strong> report from{" "}
                          {resolvedLine}.
                        </li>
                      )}
                      {scItems.length > 0 && (
                        <li>
                          Cross-check date codes against prior failure report(s) ({scItems.map((s) => s.id).join(", ")}).
                        </li>
                      )}
                      {comparison.secom_context.drift_level !== "NOMINAL" && (
                        <li>
                          Audit the elevated production sensor spikes above 2.0× and complete engineering sign-off in Step 3.
                        </li>
                      )}
                    </>
                  )}
                </ol>
              </div>
            </div>
          </div>

          {/* EXACT `.historyline` 3-Node Evidence Card from `scartrace _ games.html` */}
          <div className="scar-card portfolio-reactive p-6">
            <div className="text-[10px] font-semibold uppercase tracking-[0.17em] text-[#c2c5c9]">
              Historical Evidence · Plain Summary
            </div>
            <div className="mt-4 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
              <div className="flex-1 rounded-[10px] border border-white/15 bg-black/35 p-3.5">
                <small className="block text-[11px] text-zinc-400">Previous comparable shipment</small>
                <b className="mt-1.5 block text-[13px] text-white">
                  {scItems.length > 0
                    ? `${scItems.length} past defect report(s) at ${resolvedLine}`
                    : "All previous shipments passed"}
                </b>
              </div>
              <span className="hidden h-[1px] w-9 bg-[#aef6cf] shadow-[0_0_8px_#aef6cf] sm:block" />
              <div className="flex-1 rounded-[10px] border border-white/15 bg-black/35 p-3.5">
                <small className="block text-[11px] text-zinc-400">Current inspection</small>
                <b className="mt-1.5 block text-[13px] text-white">
                  {comparison.secom_context.drift_level === "HIGH"
                    ? "Unusual factory sensor readings"
                    : "Normal factory sensor readings"}
                </b>
              </div>
              <span className="hidden h-[1px] w-9 bg-[#aef6cf] shadow-[0_0_8px_#aef6cf] sm:block" />
              <div className="flex-1 rounded-[10px] border border-white/15 bg-black/35 p-3.5">
                <small className="block text-[11px] text-zinc-400">Memory recommendation</small>
                <b className={`mt-1.5 block text-[13px] ${isRisky ? "text-[#fda4af]" : "text-[#aef6cf]"}`}>
                  {comparison.on_result.gate_verdict === "HOLD"
                    ? "Hold before entering stock"
                    : comparison.on_result.gate_verdict === "REVIEW"
                    ? "Hold for engineering review"
                    : "Safe to approve release"}
                </b>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4 text-xs">
              <span className="text-zinc-400">Verified history, factory graph &amp; sensor signals ready.</span>
              <button
                type="button"
                onClick={() => void transitionWithWave(3, "Preparing inspection decision · loading human sign-off")}
                className="rounded-[9px] border border-white/20 bg-white/[0.06] px-4 py-2 font-medium text-white transition hover:border-[#aef6cf]/60 hover:bg-[#aef6cf]/10 hover:text-[#aef6cf]"
              >
                Continue to decision →
              </button>
            </div>
          </div>
        </section>
      )}

      {/* WAVE HANDOFF FOR STEP 2 -> STEP 3 */}
      {handoff?.active && handoff.targetStage === 3 && (
        <div ref={handoffElRef}>
          <DottedWaveBanner label={handoff.label} />
        </div>
      )}

      {/* 6. STEP 3 (#stage3): Final Human Sign-Off + Glowing Mint Team CTA */}
      {comparison && !loading && visibleStage >= 3 && (!handoff?.active || handoff.targetStage > 3) && (
        <section
          key={`stage3-${revealNonce}`}
          id="stage3"
          className="scar-card portfolio-reactive motion-split scroll-mt-24 p-6 sm:p-8"
        >
          <div className="motion-target">
          <div className="text-[10px] font-semibold uppercase tracking-[0.17em] text-[#c2c5c9]">Step 3</div>
          <h2 className="mt-2 text-2xl font-medium tracking-[-0.045em] text-white">
            Your Decision &amp; Next Steps
          </h2>

          <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-2">
            <div
              className={`rounded-xl p-1 transition ${
                signoffGateWarning && !chosenDecision
                  ? "ring-2 ring-amber-400/75 bg-amber-500/[0.06] p-3"
                  : ""
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-300">
                <UserCheck className="h-4 w-4 text-[#aef6cf]" />
                Final Human Sign-Off
              </div>
              <p className="mt-1 text-xs text-zinc-400">
                Complete your final call first to unlock the 5-Agent Band Check.
              </p>
              <div className="mt-3.5 flex flex-wrap gap-2">
                {(
                  [
                    { id: "HOLD", label: "Confirm Hold", tone: "text-rose-200 border-rose-500/35 bg-rose-500/10" },
                    { id: "REVIEW", label: "Send to Review", tone: "text-amber-200 border-amber-500/35 bg-amber-500/10" },
                    { id: "RELEASE", label: "Approve Release", tone: "text-[#aef6cf] border-[#aef6cf]/35 bg-[#aef6cf]/10" },
                  ] as const
                ).map((btn) => {
                  const chosen = chosenDecision === btn.id;
                  const dimmed = chosenDecision !== null && !chosen;
                  return (
                    <button
                      key={btn.id}
                      type="button"
                      aria-pressed={chosen}
                      onClick={() => void handleHumanDecision(btn.id)}
                      className={`min-h-[44px] rounded-[9px] border px-4 py-2 text-xs font-semibold transition ${
                        btn.tone
                      } ${chosen ? "!bg-[#08090b] ring-1 ring-current" : ""} ${dimmed ? "opacity-50" : ""}`}
                    >
                      {chosen ? `✓ ${btn.label}` : btn.label}
                    </button>
                  );
                })}
              </div>
              {humanSignoff && <p className="mt-3 text-xs text-[#aef6cf]">{humanSignoff}</p>}
            </div>

            <div className="space-y-3 md:border-l md:border-white/15 md:pl-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-300">Team Review &amp; Learning</span>
                <button
                  type="button"
                  disabled={bandRunning}
                  onClick={() => void handleBandRun()}
                  className={
                    chosenDecision
                      ? "agent-cta inline-flex items-center gap-2 rounded-[9px] px-4 py-2.5 text-xs"
                      : "inline-flex items-center gap-2 rounded-[9px] border border-white/15 bg-white/[0.04] px-4 py-2.5 text-xs font-semibold text-zinc-400 transition hover:border-amber-400/50 hover:text-amber-200"
                  }
                >
                  <Bot className="h-3.5 w-3.5" />
                  {bandRunning
                    ? "Sending to 5 Agents..."
                    : chosenDecision
                    ? "Run 5-Agent Band Check"
                    : "Run 5-Agent Band Check (Sign-Off First)"}
                </button>
              </div>
              {signoffGateWarning && !chosenDecision && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-400/45 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
                >
                  <strong>Complete Final Human Sign-Off first:</strong> choose Confirm Hold, Send to Review, or Approve Release on the left before running the 5-agent check.
                </div>
              )}
              <p className="text-xs text-zinc-400">
                Was this check helpful?{" "}
                <button
                  type="button"
                  onClick={() => void handleFeedback(1)}
                  className="ml-1.5 inline-flex items-center gap-1 rounded-[9px] border border-white/15 bg-white/[0.04] px-2.5 py-1 text-xs text-zinc-200 hover:border-white/40"
                >
                  <ThumbsUp className="h-3 w-3" /> Yes (+1)
                </button>
                <button
                  type="button"
                  onClick={() => void handleFeedback(-1)}
                  className="ml-1.5 inline-flex items-center gap-1 rounded-[9px] border border-white/15 bg-white/[0.04] px-2.5 py-1 text-xs text-zinc-200 hover:border-white/40"
                >
                  <ThumbsDown className="h-3 w-3" /> No (-1)
                </button>
              </p>
              {feedbackMsg && <p className="text-xs text-[#aef6cf]">{feedbackMsg}</p>}
            </div>
          </div>
          </div>
        </section>
      )}

      {/* 7. STEP 4 (#agentPanel): Sequential Agent-by-Agent Loading (Bright Active -> Normal Done) */}
      {comparison && !loading && (bandRunning || hasBandVerdict) && visibleStage >= 4 && (
        <section
          key={`stage4-${revealNonce}`}
          id="agentPanel"
          className="scar-card portfolio-reactive scar-reveal scroll-mt-24 p-6 sm:p-8"
        >
          <div className="motion-target">
            <AgentMeshStage
              running={bandRunning}
              done={Boolean(hasBandVerdict && !bandRunning)}
              activeStep={bandRunning ? activeAgentIdx : 5}
            />

            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-5">
              {AGENT_SEQUENCE.map((meta, idx) => {
                const handoffStep = comparison.band_trace?.handoffs?.[idx];
                const isActiveNow = bandRunning && idx === activeAgentIdx;
                const isDoneNow = !bandRunning || idx < activeAgentIdx;
                const isWaitingNow = bandRunning && idx > activeAgentIdx;

                return (
                  <div
                    key={meta.code}
                    data-agent-state={isActiveNow ? "active" : isDoneNow ? "done" : "waiting"}
                    className={`rounded-xl border p-3.5 text-[11px] transition-all duration-300 ${
                      isActiveNow
                        ? "scale-[1.02] border-[#aef6cf] bg-[#aef6cf]/[0.16] shadow-[0_0_26px_rgba(174,246,207,0.35)] ring-1 ring-[#aef6cf]/70"
                        : isDoneNow
                        ? "border-white/15 bg-[#101216]/80 opacity-100"
                        : "border-white/[0.06] bg-black/45 opacity-45"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <b className={`block [overflow-wrap:anywhere] ${isActiveNow ? "text-[#aef6cf]" : "text-white"}`}>
                        {meta.role}
                      </b>
                      {isActiveNow && (
                        <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-[#aef6cf] shadow-[0_0_8px_#aef6cf]" />
                      )}
                    </div>
                    <small className="mt-0.5 block [overflow-wrap:anywhere] text-[10px] text-zinc-400">
                      {meta.code}
                    </small>
                    <p className={`mt-2 [overflow-wrap:anywhere] leading-relaxed ${isActiveNow ? "text-white" : "text-zinc-300"}`}>
                      {isWaitingNow
                        ? "Waiting for previous specialist..."
                        : isActiveNow
                        ? meta.waitDesc
                        : (handoffStep?.summary || meta.waitDesc).replaceAll("_", " ")}
                    </p>
                    <span
                      className={`mt-2.5 inline-block text-[10px] font-semibold ${
                        isActiveNow
                          ? "text-[#aef6cf]"
                          : isDoneNow
                          ? "text-[#5fe6a0]"
                          : "text-zinc-500"
                      }`}
                    >
                      {isActiveNow ? "● Inspecting now..." : isDoneNow ? "✓ Done" : "Waiting"}
                    </span>
                  </div>
                );
              })}
            </div>

            {hasBandVerdict && !bandRunning && comparison.band_trace && (
              <div
                id="agentVerdict"
                className="scar-reveal mt-5 rounded-xl border border-white/15 bg-[#0a0c10]/80 p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.17em] text-[#c2c5c9]">
                    5-Specialist Team Decision
                  </div>
                  <SimpleVerdictBadge
                    verdict={comparison.band_trace.final_verdict || comparison.on_result.gate_verdict}
                  />
                </div>
                <p className="mt-3 text-sm leading-relaxed text-zinc-100">
                  {comparison.band_trace.explanation || comparison.on_result.reason}
                </p>
              </div>
            )}
          </div>
        </section>
      )}

      {/* 8. `#technical` SIMPLE PLAIN-ENGLISH BREAKDOWN (revealed once agent team completes) */}
      {comparison && !loading && !bandRunning && visibleStage >= 4 && !handoff?.active && (
        <section id="technical" className="scar-card portfolio-reactive scroll-mt-24 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowSimpleDetails((v) => !v)}
            className="flex w-full items-center justify-between px-6 py-4 text-left text-xs font-medium text-zinc-200 transition hover:text-white"
          >
            <span className="flex items-center gap-2.5">
              {showSimpleDetails ? (
                <ChevronDown className="h-4 w-4 text-[#aef6cf]" />
              ) : (
                <ChevronRight className="h-4 w-4 text-[#aef6cf]" />
              )}
              <span>View Simple Breakdown (How ScarTrace Decided, Checklist &amp; Sensor Health)</span>
            </span>
            <span className="rounded-full border border-white/10 bg-black/50 px-2.5 py-0.5 text-[10px] text-zinc-400">
              {showSimpleDetails ? "Hide" : "Plain Summary"}
            </span>
          </button>

          {showSimpleDetails && (
            <div className="space-y-5 border-t border-white/[0.08] p-6">
              <div>
                <h3 className="text-sm font-semibold text-white">How ScarTrace Reached This Decision</h3>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-white/[0.08] bg-black/45 p-4 text-xs">
                    <div className="font-mono text-[10px] text-[#aef6cf]">01 · DOCUMENT READ</div>
                    <div className="mt-1 font-semibold text-white">
                      {comparison.shipment.qty.toLocaleString()}× {comparison.shipment.part}
                    </div>
                    <p className="mt-1 text-zinc-400">
                      Automatically extracted from {uploadedFileName || `sample ${comparison.shipment.lot_id}`}.
                    </p>
                  </div>

                  <div className="rounded-xl border border-white/[0.08] bg-black/45 p-4 text-xs">
                    <div className="font-mono text-[10px] text-[#aef6cf]">02 · TRUE FACTORY</div>
                    <div className="mt-1 font-semibold text-white">{resolvedLine}</div>
                    <p className="mt-1 text-zinc-400">
                      Traced past the broker name on paperwork to find the actual manufacturing line.
                    </p>
                  </div>

                  <div className="rounded-xl border border-white/[0.08] bg-black/45 p-4 text-xs">
                    <div className="font-mono text-[10px] text-[#aef6cf]">03 · SAFETY &amp; HISTORY</div>
                    <div className="mt-1 font-semibold text-white">
                      {scItems.length > 0 ? `${scItems.length} Past Defect(s) Found` : "Clean Supplier History"}
                    </div>
                    <p className="mt-1 text-zinc-400">
                      {activePol
                        ? `Requires ${activePol.required_test.replaceAll("_", " ")} (Rule ${activePol.id}).`
                        : "No special extended testing flags on this line."}
                    </p>
                  </div>

                  <div className="rounded-xl border border-white/[0.08] bg-black/45 p-4 text-xs">
                    <div className="font-mono text-[10px] text-[#aef6cf]">04 · AUDIT STAMP</div>
                    <div className="mt-1 font-semibold text-white">Tamper-Proof Record</div>
                    <p className="mt-1 text-zinc-400">
                      Locked with digital seal{" "}
                      <span className="font-mono text-zinc-300">{comparison.input_hash.slice(0, 8)}</span> so this check can always be audited.
                    </p>
                  </div>
                </div>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-white">Shipment Test Checklist</h3>
                <div className="mt-2.5 flex flex-wrap gap-2 text-xs">
                  {Object.entries(comparison.shipment.routine_tests || {}).map(([testName, status]) => {
                    const ok = String(status).toUpperCase() === "PASS";
                    return (
                      <div
                        key={testName}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 ${
                          ok
                            ? "border-[#aef6cf]/25 bg-[#aef6cf]/10 text-[#aef6cf]"
                            : "border-rose-500/30 bg-rose-500/10 text-rose-200"
                        }`}
                      >
                        {ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
                        <span className="capitalize">{testName.replaceAll("_", " ")}:</span>
                        <strong>{status}</strong>
                      </div>
                    );
                  })}
                  <div
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 ${
                      comparison.shipment.extended_screen_status === "PASS"
                        ? "border-[#aef6cf]/25 bg-[#aef6cf]/10 text-[#aef6cf]"
                        : "border-amber-500/30 bg-amber-500/10 text-amber-200"
                    }`}
                  >
                    <span>Extended Stress Test:</span>
                    <strong>{comparison.shipment.extended_screen_status.replaceAll("_", " ")}</strong>
                  </div>
                </div>
              </div>

              <SecomDriftChart
                secomRefId={comparison.secom_context.secom_ref_id}
                waferLabel={comparison.secom_context.wafer_label}
                rmsZ={comparison.secom_context.rms_zscore}
                maxAbsZ={comparison.secom_context.max_abs_zscore}
                driftLevel={comparison.secom_context.drift_level}
                anomalies={comparison.secom_context.anomalous_sensors}
                topReadings={comparison.secom_context.top_sensor_readings}
              />

              <div className="rounded-xl border border-white/[0.06] bg-black/35">
                <button
                  type="button"
                  onClick={() => setShowDeveloperJson((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-2.5 text-[11px] text-zinc-400 hover:text-zinc-200"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Code2 className="h-3.5 w-3.5" />
                    Developer Data (Verification Hash &amp; Raw Records)
                  </span>
                  <span className="font-mono text-[10px]">{showDeveloperJson ? "Hide" : "Show"}</span>
                </button>
                {showDeveloperJson && (
                  <div className="space-y-3 border-t border-white/[0.06] p-4">
                    <div className="text-[11px] text-zinc-400">
                      SHA-256 Verification Hash:{" "}
                      <code className="text-zinc-200">{comparison.input_hash}</code>
                    </div>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      <div>
                        <div className="mb-1 text-[11px] text-zinc-500">Standard AI Raw Data</div>
                        <pre className="max-h-44 overflow-auto rounded-lg border border-white/[0.06] bg-black/70 p-3 font-mono text-[10px] text-zinc-400">
                          {JSON.stringify(comparison.off_result.raw_json, null, 2)}
                        </pre>
                      </div>
                      <div>
                        <div className="mb-1 text-[11px] text-zinc-500">ScarTrace Memory Raw Data</div>
                        <pre className="max-h-44 overflow-auto rounded-lg border border-white/[0.06] bg-black/70 p-3 font-mono text-[10px] text-zinc-300">
                          {JSON.stringify(comparison.on_result.raw_json, null, 2)}
                        </pre>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
