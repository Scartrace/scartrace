"use client";

import React, { useState } from "react";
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
import { AgentMeshCanvas, DottedWaveBanner } from "@/components/AmbientBackdrop";

interface Props {
  shipments: Shipment[];
  selectedReportId: string;
  onSelectReportId: (id: string) => void;
  inspectionDepth: InspectionDepth;
  onChangeDepth: (depth: InspectionDepth) => void;
  comparison: ComparisonResponse | null;
  loading: boolean;
  onRunCompare: (reportId: string, triggerBand?: boolean, depthOverride?: InspectionDepth) => Promise<void>;
  onComparisonUpdate: (res: ComparisonResponse) => void;
  health: HealthStatus | null;
  onOpenSupplierTab: (supplier: string) => void;
}

const AGENT_FRIENDLY_ROLE: Record<string, string> = {
  intake_analyst: "Document Reader",
  telemetry_auditor: "Sensor Checker",
  memory_investigator: "History Investigator",
  policy_gatekeeper: "Rule Keeper",
  quality_reviewer: "Final Reviewer",
};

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
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [bandRunning, setBandRunning] = useState(false);

  const activeShipment =
    comparison?.shipment || shipments.find((s) => s.report_id === selectedReportId) || shipments[0];

  const handleFile = async (file: File) => {
    setUploading(true);
    setError(null);
    setHumanSignoff(null);
    try {
      const res = await api.ingestDoc(file, false, inspectionDepth);
      setUploadedFileName(file.name);
      onComparisonUpdate(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read that file");
    } finally {
      setUploading(false);
    }
  };

  const handleBandRun = async () => {
    if (!activeShipment) return;
    setBandRunning(true);
    setError(null);
    try {
      const res = await api.runBandMesh(activeShipment.report_id, inspectionDepth);
      onComparisonUpdate(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Band team run failed");
    } finally {
      setBandRunning(false);
    }
  };

  const handleHumanDecision = async (verdict: "RELEASE" | "HOLD" | "REVIEW") => {
    if (!comparison) return;
    try {
      const res = await api.submitHumanReview(comparison.on_result.decision_id, verdict, "Quality Lead");
      setHumanSignoff(`Saved your final call: ${res.human_verdict}`);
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
        `Saved rating for "${topStrategy.replaceAll("_", " ")}": ${res.q_before.toFixed(2)} → ${res.q_after.toFixed(2)}`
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

  // Workflow stage indicator matching `scartrace _ games.html`
  const flowStep = loading || uploading ? 2 : hasBandVerdict ? 4 : comparison ? 3 : 1;

  return (
    <div className="space-y-7">
      {/* HERO INTRO SECTION matching `scartrace _ games.html` */}
      <section className="scar-intro scar-reactive flex flex-col justify-between gap-8 px-7 py-10 md:flex-row md:items-center md:px-11 md:py-12">
        {/* Subtle decorative SVG contour lines matching hero-wave */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 left-1/4 z-0 overflow-hidden opacity-25 [mask-image:linear-gradient(90deg,transparent,black_55%)]"
        >
          <svg viewBox="0 0 600 320" className="scar-hero-wave h-full w-full fill-none stroke-[#aef6cf]/40 stroke-[1]">
            <path d="M-20 80 C 120 20, 260 150, 420 75 S 560 40, 640 110" />
            <path d="M-20 130 C 140 70, 280 200, 430 120 S 560 85, 640 160" />
            <path d="M-20 180 C 160 120, 300 245, 450 170 S 570 135, 640 210" />
            <path d="M-20 230 C 170 175, 310 290, 470 220 S 580 185, 640 255" />
          </svg>
        </div>

        <div className="relative z-10 max-w-xl">
          <div className="inline-flex items-center gap-2.5 font-mono text-[11px] uppercase tracking-[0.14em] text-zinc-300">
            <span className="h-2 w-2 rounded-full bg-[#aef6cf] shadow-[0_0_12px_#5fe6a0]" />
            Supply Chain / Quality Intelligence
          </div>
          <h1 className="mt-4 text-4xl font-semibold leading-[1.04] tracking-tight text-white sm:text-5xl">
            Every shipment.
            <br />
            <span className="text-zinc-400">Informed by memory.</span>
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-zinc-300">
            Drop in any shipment PDF or CSV. ScarTrace automatically traces who really made the parts, checks past defects, and explains the decision in plain language.
          </p>
          <a
            href="#stage1"
            className="mt-6 inline-flex items-center gap-6 rounded-full bg-[#f3f3f3] px-5 py-3 text-xs font-semibold text-[#101014] transition hover:bg-[#aef6cf]"
          >
            Start inspection <span>↘</span>
          </a>
        </div>

        <div
          aria-hidden="true"
          className="relative z-10 hidden flex-col items-end justify-between self-stretch text-right font-mono text-[11px] tracking-[0.16em] text-zinc-400 md:flex"
        >
          <span>SC / 01</span>
          <span className="leading-relaxed text-zinc-300">
            INSPECT
            <br />
            RECALL
            <br />
            DECIDE
          </span>
        </div>
      </section>

      {/* GUIDED WORKFLOW LABEL & UNDERLINE FLOW BAR matching `.flow` */}
      <div className="space-y-3">
        <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.14em] text-zinc-400">
          <span>INSPECTION WORKSPACE</span>
          <span>01 — 04 / GUIDED WORKFLOW</span>
        </div>
        <div aria-label="Inspection progress" className="grid grid-cols-4 gap-2.5">
          {[
            { n: 1, label: "01 · Upload File" },
            { n: 2, label: "02 · History & Verdict" },
            { n: 3, label: "03 · Sign-Off" },
            { n: 4, label: "04 · Specialist Team" },
          ].map((s) => {
            const isCurrent = flowStep === s.n;
            const isComplete = flowStep > s.n;
            return (
              <div
                key={s.n}
                className={`border-b-2 pb-2.5 pt-1 text-[11px] transition-colors sm:text-xs ${
                  isCurrent
                    ? "border-[#aef6cf] font-semibold text-[#aef6cf]"
                    : isComplete
                    ? "border-[#5fe6a0]/60 text-zinc-200"
                    : "border-white/15 text-zinc-500"
                }`}
              >
                {s.label}
              </div>
            );
          })}
        </div>
      </div>

      {/* STEP 1: Automated File Upload & Auto-Detection (Zero Manual Dropdown) */}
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
        className={`scar-card scar-reactive p-6 sm:p-8 ${
          dragOver ? "border-[#aef6cf]/60 ring-1 ring-[#aef6cf]/30" : ""
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
              Step 1
            </span>
            <h2 className="mt-1 text-xl font-medium tracking-tight text-white">
              Upload Shipment Document (Auto-Detected)
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              Drop or upload any PDF or CSV—ScarTrace automatically reads the lot, supplier, parts, and sensors without manual selection.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setUploadedFileName(null);
                onSelectReportId("RPT-001");
                setHumanSignoff(null);
                void onRunCompare("RPT-001", false);
              }}
              className="rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs text-zinc-200 transition hover:border-white/40 hover:bg-white/[0.08]"
            >
              Sample: Risky Lot
            </button>
            <button
              type="button"
              onClick={() => {
                setUploadedFileName(null);
                onSelectReportId("RPT-025");
                setHumanSignoff(null);
                void onRunCompare("RPT-025", false);
              }}
              className="rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs text-zinc-200 transition hover:border-white/40 hover:bg-white/[0.08]"
            >
              Sample: Safe Lot
            </button>
          </div>
        </div>

        {/* Clean Drag-and-Drop Zone + Upload Button */}
        <label className="mt-5 flex cursor-pointer flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-white/20 bg-black/45 px-6 py-7 text-center transition hover:border-[#aef6cf]/55 hover:bg-white/[0.02]">
          <div className="flex items-center gap-2 rounded-full bg-[#f3f3f3] px-5 py-2.5 text-xs font-semibold text-[#0b0d0c] transition hover:bg-[#aef6cf]">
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
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-black/45 px-4 py-3">
          <div className="flex items-center gap-2 text-xs text-zinc-300">
            <SearchCheck className="h-4 w-4 text-[#aef6cf]" />
            <span>How thoroughly should ScarTrace inspect?</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-white/10 bg-[#0d0f10] p-1">
            {DEPTH_OPTIONS.map((opt) => {
              const active = inspectionDepth === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={loading || uploading}
                  onClick={() => onChangeDepth(opt.id)}
                  className={`rounded-lg px-3.5 py-1.5 text-left transition ${
                    active ? "bg-[#efefef] text-[#0b0d0c]" : "text-zinc-400 hover:text-white"
                  }`}
                >
                  <div className="text-xs font-semibold">{opt.label}</div>
                  <div className={`text-[10px] ${active ? "text-zinc-700" : "text-zinc-500"}`}>{opt.hint}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Auto-Detected Shipment Card */}
        {activeShipment && (
          <div className="mt-4 rounded-2xl border border-[#aef6cf]/20 bg-black/50 p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-[#aef6cf]">
                {uploadedFileName
                  ? `Auto-detected from ${uploadedFileName}`
                  : `Active Sample: ${activeShipment.lot_id}`}
              </span>
              <span className="font-mono text-[11px] text-zinc-400">Lot {activeShipment.lot_id}</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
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
              <div>
                <span className="text-[11px] text-zinc-500">Extended Heat Test</span>
                <div
                  className={`font-semibold ${
                    activeShipment.extended_screen_status === "PASS" ? "text-[#aef6cf]" : "text-amber-300"
                  }`}
                >
                  {activeShipment.extended_screen_status.replaceAll("_", " ")}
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

      {/* Animated Dotted Wave Scan Handoff matching `#handoff` */}
      {(loading || uploading) && (
        <DottedWaveBanner
          label={
            uploading
              ? "Reading uploaded document · detecting lot, supplier & tests"
              : inspectionDepth === "deep"
              ? "Running deep audit · checking factory history, sensors & rules"
              : inspectionDepth === "light"
              ? "Running fast screen · verifying rules & checklist"
              : "Connecting shipment signals to supplier memory"
          }
        />
      )}

      {/* STEP 2: Side-by-Side Comparison */}
      {comparison && !loading && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
                Step 2
              </span>
              <h2 className="mt-1 text-xl font-medium tracking-tight text-white">
                Does History Change the Decision?
              </h2>
            </div>
            <span className="rounded-full border border-[#aef6cf]/25 bg-[#0c110e] px-3.5 py-1 text-[11px] text-zinc-200">
              Mode:{" "}
              <strong className="text-[#aef6cf]">
                {DEPTH_OPTIONS.find((d) => d.id === (comparison.inspection_depth || inspectionDepth))?.label || "Normally"}
              </strong>
            </span>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="scar-card scar-reactive p-6">
              <div className="text-xs font-medium text-zinc-400">Without Memory (Standard AI)</div>
              <div className="mt-3">
                <SimpleVerdictBadge verdict={comparison.off_result.verdict} />
              </div>
              <p className="mt-4 text-sm leading-relaxed text-zinc-300">{comparison.off_result.reason}</p>
            </div>

            <div className="scar-card scar-card-mint scar-reactive p-6">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-zinc-200">With ScarTrace Memory</span>
                {comparison.flipped && (
                  <span className="rounded-full border border-[#aef6cf]/35 bg-[#aef6cf]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#aef6cf]">
                    Decision Changed
                  </span>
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

              {/* Plain-English Key Findings */}
              <div className="mt-5 space-y-2.5 border-t border-white/[0.08] pt-4 text-xs text-zinc-300">
                {comparison.on_result.hop_path.length > 0 && (
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-zinc-500">Who actually made these parts: </span>
                      <span className="text-zinc-100">
                        {comparison.on_result.hop_path
                          .slice(0, 3)
                          .map((h) => h.split(": ")[1] || h)
                          .join(" → ")}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenSupplierTab(comparison.shipment.supplier)}
                      className="shrink-0 text-[#aef6cf] underline decoration-[#aef6cf]/40 underline-offset-4 hover:text-white"
                    >
                      View details
                    </button>
                  </div>
                )}

                {scItems.length > 0 && (
                  <div>
                    <span className="text-zinc-500">Past failures at this factory: </span>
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
                        ? "text-rose-300"
                        : comparison.secom_context.drift_level === "MODERATE"
                        ? "text-amber-300"
                        : "text-[#aef6cf]"
                    }
                  >
                    {comparison.secom_context.drift_level === "HIGH"
                      ? "Unusual spikes detected on production line"
                      : comparison.secom_context.drift_level === "MODERATE"
                      ? "Slightly elevated sensor readings"
                      : "All sensor readings look normal"}
                  </span>
                </div>

                {comparison.on_result.redactions.length > 0 && (
                  <div className="flex items-center gap-1.5 text-[#aef6cf]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Auto-hid {comparison.on_result.redactions.length} sensitive item(s) before saving to memory
                  </div>
                )}
              </div>

              {/* Plain-English Deep Audit Breakdown when Deeply mode is active */}
              {deepFindings && (
                <div className="mt-4 rounded-xl border border-[#aef6cf]/20 bg-black/50 p-4 text-xs">
                  <div className="font-semibold text-[#aef6cf]">Deep Inspection Highlights</div>
                  <div className="mt-2.5 grid grid-cols-2 gap-3 text-zinc-300 sm:grid-cols-4">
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
                    <div className="mt-3 border-t border-white/[0.08] pt-2.5 text-zinc-300">
                      <span className="text-zinc-500">Summary from past records: </span>
                      {deepFindings.hindsight_synthesis}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* STEP 3: Simple Actions + 5-Agent Team Mesh & Verdict */}
      {comparison && !loading && (
        <section className="scar-card scar-reactive p-6 sm:p-8">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
            Step 3
          </span>
          <h2 className="mt-1 text-xl font-medium tracking-tight text-white">Your Decision &amp; Next Steps</h2>

          <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-2">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-200">
                <UserCheck className="h-4 w-4 text-[#aef6cf]" />
                Final Human Sign-Off
              </div>
              <p className="mt-1 text-xs text-zinc-400">
                You always have the final call on whether this shipment enters inventory.
              </p>
              <div className="mt-3.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleHumanDecision("HOLD")}
                  className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20"
                >
                  Confirm Hold
                </button>
                <button
                  type="button"
                  onClick={() => void handleHumanDecision("REVIEW")}
                  className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/20"
                >
                  Send to Review
                </button>
                <button
                  type="button"
                  onClick={() => void handleHumanDecision("RELEASE")}
                  className="rounded-xl border border-[#aef6cf]/35 bg-[#aef6cf]/10 px-4 py-2.5 text-xs font-semibold text-[#aef6cf] transition hover:bg-[#aef6cf]/20"
                >
                  Approve Release
                </button>
              </div>
              {humanSignoff && <p className="mt-3 text-xs text-[#aef6cf]">{humanSignoff}</p>}
            </div>

            <div className="space-y-3 border-t border-white/[0.08] pt-5 md:border-l md:border-t-0 md:pl-6 md:pt-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-zinc-200">5-Specialist Team Check</span>
                <button
                  type="button"
                  disabled={bandRunning}
                  onClick={() => void handleBandRun()}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#aef6cf] px-4 py-2 text-xs font-bold text-[#09251c] shadow-[0_0_20px_rgba(95,230,160,0.28)] transition hover:bg-white disabled:opacity-50"
                >
                  <Bot className="h-3.5 w-3.5" />
                  {bandRunning ? "Checking with Team..." : "Run 5-Agent Band Check"}
                </button>
              </div>

              {(bandRunning || hasBandVerdict) && <AgentMeshCanvas active={bandRunning} />}

              {hasBandVerdict && comparison.band_trace && (
                <div className="rounded-2xl border border-[#aef6cf]/25 bg-black/60 p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-white">5-Agent Team Verdict</span>
                    <SimpleVerdictBadge
                      verdict={comparison.band_trace.final_verdict || comparison.on_result.gate_verdict}
                    />
                  </div>

                  {comparison.band_trace.band_status === "BAND_UNAVAILABLE" && (
                    <div className="mt-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-rose-200">
                      Team desktop channel is offline right now; showing automated safety review.
                    </div>
                  )}

                  <div className="mt-3 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                    <div className="text-[11px] font-medium text-zinc-400">Why this decision was made:</div>
                    <p className="mt-1 leading-relaxed text-zinc-100">
                      {comparison.band_trace.explanation || comparison.on_result.reason}
                    </p>
                  </div>

                  <div className="mt-3 space-y-1.5">
                    {comparison.band_trace.handoffs.map((step) => (
                      <div
                        key={step.step}
                        className="flex items-start justify-between gap-2 rounded-xl border border-white/[0.06] bg-black/40 px-3 py-2"
                      >
                        <div>
                          <span className="font-medium text-white">
                            {step.step}. {AGENT_FRIENDLY_ROLE[step.agent] || step.agent}
                          </span>
                          <p className="mt-0.5 text-zinc-400">{step.summary}</p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                            step.dispatched
                              ? "bg-[#aef6cf]/15 text-[#aef6cf]"
                              : "bg-white/[0.06] text-zinc-400"
                          }`}
                        >
                          {step.dispatched ? "Checked" : "Waiting"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-xs text-zinc-400">Was this check helpful?</span>
                <button
                  type="button"
                  onClick={() => void handleFeedback(1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1 text-xs text-zinc-200 hover:border-white/35"
                >
                  <ThumbsUp className="h-3 w-3" /> Yes (+1)
                </button>
                <button
                  type="button"
                  onClick={() => void handleFeedback(-1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1 text-xs text-zinc-200 hover:border-white/35"
                >
                  <ThumbsDown className="h-3 w-3" /> No (-1)
                </button>
              </div>
              {feedbackMsg && <p className="text-xs text-[#aef6cf]">{feedbackMsg}</p>}
            </div>
          </div>
        </section>
      )}

      {/* SIMPLE PLAIN-ENGLISH BREAKDOWN (Replaces Confusing Technical Jargon Wall) */}
      {comparison && !loading && (
        <section className="scar-card scar-reactive overflow-hidden">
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
              {/* 1. Simple 4-Step Story */}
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
                    <div className="mt-1 font-semibold text-white">
                      {comparison.on_result.hop_path[2]?.split(": ")[1] || comparison.shipment.supplier}
                    </div>
                    <p className="mt-1 text-zinc-400">
                      Traced past the broker name on paperwork to find the actual manufacturing line.
                    </p>
                  </div>

                  <div className="rounded-xl border border-white/[0.08] bg-black/45 p-4 text-xs">
                    <div className="font-mono text-[10px] text-[#aef6cf]">03 · SAFETY &amp; HISTORY</div>
                    <div className="mt-1 font-semibold text-white">
                      {scItems.length > 0
                        ? `${scItems.length} Past Defect(s) Found`
                        : "Clean Supplier History"}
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

              {/* 2. Plain-English Routine Checklist */}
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

              {/* 3. Plain-English Sensor Chart */}
              <SecomDriftChart
                secomRefId={comparison.secom_context.secom_ref_id}
                waferLabel={comparison.secom_context.wafer_label}
                rmsZ={comparison.secom_context.rms_zscore}
                maxAbsZ={comparison.secom_context.max_abs_zscore}
                driftLevel={comparison.secom_context.drift_level}
                anomalies={comparison.secom_context.anomalous_sensors}
                topReadings={comparison.secom_context.top_sensor_readings}
              />

              {/* 4. Optional Developer Data Toggle tucked neatly away */}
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
