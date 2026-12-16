"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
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

function SimpleVerdictBadge({ verdict }: { verdict: string }) {
  const v = verdict.toUpperCase();
  if (v === "RELEASE") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
        <CheckCircle2 className="h-3.5 w-3.5" /> APPROVED (RELEASE)
      </span>
    );
  }
  if (v === "HOLD") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-3 py-1 text-xs font-semibold text-rose-300">
        <ShieldAlert className="h-3.5 w-3.5" /> BLOCKED (HOLD)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300">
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
  const [showTechDetails, setShowTechDetails] = useState(false);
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
      setHumanSignoff(`Saved final decision: ${res.human_verdict}`);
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
        `Updated "${topStrategy.replaceAll("_", " ")}" score: ${res.q_before.toFixed(2)} → ${res.q_after.toFixed(2)} (saved in Hindsight)`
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

  return (
    <div className="space-y-6">
      {/* STEP 1: Automated File Upload & Auto-Detection (Zero Manual Dropdown) */}
      <section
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
        className={`rounded-2xl border p-6 transition ${
          dragOver ? "border-white/30 bg-white/[0.04]" : "border-white/[0.08] bg-[#0a0a0d]"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Step 1</span>
            <h2 className="text-base font-semibold text-white">Upload Shipment Document (Auto-Detected)</h2>
            <p className="mt-0.5 text-xs text-zinc-400">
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
              className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-zinc-300 transition hover:bg-white/[0.08] hover:text-white"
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
              className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-zinc-300 transition hover:bg-white/[0.08] hover:text-white"
            >
              Sample: Safe Lot
            </button>
          </div>
        </div>

        {/* Clean Drag-and-Drop Zone + Upload Button */}
        <label className="mt-4 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/[0.16] bg-[#050507] px-6 py-6 text-center transition hover:border-white/35 hover:bg-white/[0.02]">
          <div className="flex items-center gap-2 rounded-xl bg-zinc-100 px-4 py-2 text-sm font-semibold text-zinc-950">
            <FileUp className="h-4 w-4" />
            {uploading ? "Reading & Auto-Detecting..." : "Upload PDF / CSV File"}
          </div>
          <span className="text-xs text-zinc-500">
            or drag &amp; drop a file here • Lot, supplier, quantity &amp; sensor data are detected automatically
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
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#050507] px-4 py-3">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <SearchCheck className="h-4 w-4 text-zinc-300" />
            <span>How thoroughly should ScarTrace inspect?</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-white/[0.08] bg-[#0a0a0d] p-1">
            {DEPTH_OPTIONS.map((opt) => {
              const active = inspectionDepth === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={loading || uploading}
                  onClick={() => onChangeDepth(opt.id)}
                  className={`rounded-lg px-3 py-1.5 text-left transition ${
                    active ? "bg-white/[0.12] text-white" : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <div className="text-xs font-medium">{opt.label}</div>
                  <div className="text-[10px] text-zinc-500">{opt.hint}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Auto-Detected Shipment Card */}
        {activeShipment && (
          <div className="mt-4 rounded-xl border border-white/[0.08] bg-[#050507] p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-emerald-300">
                {uploadedFileName
                  ? `Auto-detected from ${uploadedFileName}`
                  : `Active Sample: ${activeShipment.lot_id}`}
              </span>
              <span className="font-mono text-[11px] text-zinc-500">Lot {activeShipment.lot_id}</span>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <span className="text-[11px] text-zinc-500">Supplier</span>
                <div className="font-semibold text-zinc-100">{activeShipment.supplier}</div>
              </div>
              <div>
                <span className="text-[11px] text-zinc-500">Part &amp; Quantity</span>
                <div className="font-semibold text-zinc-100">
                  {activeShipment.qty.toLocaleString()}× {activeShipment.part_family}
                </div>
              </div>
              <div>
                <span className="text-[11px] text-zinc-500">Lot Value</span>
                <div className="font-semibold text-zinc-100">
                  ₹{(activeShipment.total_inr / 100000).toFixed(1)}L
                </div>
              </div>
              <div>
                <span className="text-[11px] text-zinc-500">Stress Screen</span>
                <div
                  className={`font-semibold ${
                    activeShipment.extended_screen_status === "PASS" ? "text-emerald-300" : "text-amber-300"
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
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {loading && (
        <div className="rounded-2xl border border-white/[0.06] bg-[#0a0a0d] p-8 text-center text-sm text-zinc-400">
          Running {inspectionDepth === "deep" ? "deep forensic audit" : inspectionDepth === "light" ? "quick screen" : "standard inspection"}...
        </div>
      )}

      {/* STEP 2: Simple Side-by-Side Comparison */}
      {comparison && !loading && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Step 2</span>
              <h2 className="text-base font-semibold text-white">Does History Change the Decision?</h2>
            </div>
            <span className="rounded-full border border-white/10 bg-[#0a0a0d] px-3 py-1 text-[11px] text-zinc-300">
              Mode:{" "}
              <strong className="text-white">
                {DEPTH_OPTIONS.find((d) => d.id === (comparison.inspection_depth || inspectionDepth))?.label || "Normally"}
              </strong>
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-white/[0.08] bg-[#0a0a0d] p-6">
              <div className="text-xs font-medium text-zinc-500">Without Memory (Standard AI)</div>
              <div className="mt-3">
                <SimpleVerdictBadge verdict={comparison.off_result.verdict} />
              </div>
              <p className="mt-4 text-sm leading-relaxed text-zinc-300">{comparison.off_result.reason}</p>
            </div>

            <div className="rounded-2xl border border-white/[0.16] bg-[#0d0d11] p-6">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-zinc-300">With ScarTrace Memory</span>
                {comparison.flipped && (
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-white">
                    Decision Changed
                  </span>
                )}
              </div>
              <div className="mt-3">
                <SimpleVerdictBadge verdict={comparison.on_result.gate_verdict} />
              </div>

              {comparison.on_result.memory_status !== "OK" && (
                <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  Memory service unreachable — escalated for safety.
                </div>
              )}

              <p className="mt-4 text-sm leading-relaxed text-zinc-200">{comparison.on_result.reason}</p>

              {/* Plain-English Key Findings */}
              <div className="mt-5 space-y-2 border-t border-white/[0.08] pt-4 text-xs text-zinc-300">
                {comparison.on_result.hop_path.length > 0 && (
                  <div className="flex items-start justify-between gap-2">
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
                      className="shrink-0 text-zinc-200 underline decoration-white/30 underline-offset-4 hover:text-white"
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
                    <span className="text-zinc-500">Required safety rule: </span>
                    <span className="text-amber-300">
                      {activePol.id} ({activePol.required_test.replaceAll("_", " ")})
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
                        : "text-emerald-300"
                    }
                  >
                    {comparison.secom_context.drift_level === "HIGH"
                      ? "Unusual sensor readings detected"
                      : comparison.secom_context.drift_level === "MODERATE"
                      ? "Moderate sensor variation"
                      : "Normal sensor readings"}
                  </span>
                </div>

                {comparison.on_result.redactions.length > 0 && (
                  <div className="flex items-center gap-1.5 text-emerald-300">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Auto-redacted {comparison.on_result.redactions.length} sensitive item(s) before storing in memory
                  </div>
                )}
              </div>

              {/* Extra Forensic Breakdown shown when Deeply mode is selected */}
              {deepFindings && (
                <div className="mt-4 rounded-xl border border-white/[0.1] bg-[#060609] p-4 text-xs">
                  <div className="font-semibold text-white">Deep Forensic Audit Breakdown</div>
                  <div className="mt-2 grid grid-cols-2 gap-2 text-zinc-300 sm:grid-cols-4">
                    <div>
                      <div className="text-[10px] text-zinc-500">Recalled Memories</div>
                      <div className="font-semibold">{deepFindings.recalled_memory_count}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-zinc-500">Past Loss Exposure</div>
                      <div className="font-semibold text-rose-300">
                        ₹{(deepFindings.total_historical_exposure_inr / 100000).toFixed(1)}L
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-zinc-500">Sensor Anomalies</div>
                      <div className="font-semibold">{deepFindings.anomalous_sensor_count}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-zinc-500">NASA IGBT Profiles</div>
                      <div className="font-semibold">{deepFindings.igbt_reference_profiles}</div>
                    </div>
                  </div>
                  {deepFindings.hindsight_synthesis && (
                    <div className="mt-2.5 border-t border-white/[0.06] pt-2 text-zinc-300">
                      <span className="text-zinc-500">Hindsight Deep Synthesis: </span>
                      {deepFindings.hindsight_synthesis}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* STEP 3: Simple Actions + 5-Agent Band Verdict & Explanation */}
      {comparison && !loading && (
        <section className="rounded-2xl border border-white/[0.08] bg-[#0a0a0d] p-6">
          <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Step 3</span>
          <h2 className="text-base font-semibold text-white">Your Decision & Next Steps</h2>

          <div className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-2">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-300">
                <UserCheck className="h-4 w-4 text-zinc-400" />
                Final Human Sign-Off
              </div>
              <p className="mt-1 text-xs text-zinc-500">
                You always have the final call on whether this shipment enters inventory.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleHumanDecision("HOLD")}
                  className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20"
                >
                  Confirm Hold
                </button>
                <button
                  type="button"
                  onClick={() => void handleHumanDecision("REVIEW")}
                  className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/20"
                >
                  Send to Review
                </button>
                <button
                  type="button"
                  onClick={() => void handleHumanDecision("RELEASE")}
                  className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/20"
                >
                  Approve Release
                </button>
              </div>
              {humanSignoff && <p className="mt-2.5 text-xs text-emerald-300">{humanSignoff}</p>}
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-zinc-300">Team Review & Learning</span>
                <button
                  type="button"
                  disabled={bandRunning}
                  onClick={() => void handleBandRun()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/[0.09] disabled:opacity-50"
                >
                  <Bot className="h-3.5 w-3.5" />
                  {bandRunning ? "Sending to Band..." : "Run 5-Agent Band Check"}
                </button>
              </div>

              {comparison.band_trace && comparison.band_trace.band_status !== "PREVIEW_ONLY" && (
                <div className="rounded-xl border border-white/[0.1] bg-[#050507] p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-white">5-Agent Band Team Verdict</span>
                      <span className="ml-2 font-mono text-[10px] text-zinc-500">
                        Room {(comparison.band_trace.room_id || health?.band.room_id || "").slice(0, 8)}
                      </span>
                    </div>
                    <SimpleVerdictBadge verdict={comparison.band_trace.final_verdict || comparison.on_result.gate_verdict} />
                  </div>

                  {comparison.band_trace.band_status === "BAND_UNAVAILABLE" && (
                    <div className="mt-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-rose-200">
                      Band Desktop is not available: {comparison.band_trace.error}
                    </div>
                  )}

                  <div className="mt-2.5 rounded-lg border border-white/[0.06] bg-[#0a0a0d] p-3">
                    <div className="text-[11px] font-medium text-zinc-400">Why this verdict was given:</div>
                    <p className="mt-1 leading-relaxed text-zinc-200">
                      {comparison.band_trace.explanation || comparison.on_result.reason}
                    </p>
                  </div>

                  <div className="mt-3 space-y-1.5">
                    {comparison.band_trace.handoffs.map((step) => (
                      <div
                        key={step.step}
                        className="flex items-start justify-between gap-2 rounded-lg border border-white/[0.05] bg-[#0a0a0d] px-3 py-2"
                      >
                        <div>
                          <span className="font-medium text-zinc-100">
                            {step.step}. {step.agent}
                          </span>
                          <p className="mt-0.5 text-zinc-400">{step.summary}</p>
                        </div>
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            step.dispatched
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-white/[0.05] text-zinc-500"
                          }`}
                        >
                          {step.dispatched ? "Sent" : "Pending"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-xs text-zinc-500">Was this check helpful?</span>
                <button
                  type="button"
                  onClick={() => void handleFeedback(1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs text-zinc-200 hover:bg-white/[0.08]"
                >
                  <ThumbsUp className="h-3 w-3" /> Yes (+1)
                </button>
                <button
                  type="button"
                  onClick={() => void handleFeedback(-1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs text-zinc-200 hover:bg-white/[0.08]"
                >
                  <ThumbsDown className="h-3 w-3" /> No (-1)
                </button>
              </div>
              {feedbackMsg && <p className="text-xs text-zinc-300">{feedbackMsg}</p>}
            </div>
          </div>
        </section>
      )}

      {/* Optional Collapsible Technical Details */}
      {comparison && !loading && (
        <div className="rounded-2xl border border-white/[0.06] bg-[#08080b]">
          <button
            type="button"
            onClick={() => setShowTechDetails((v) => !v)}
            className="flex w-full items-center justify-between px-5 py-3.5 text-xs font-medium text-zinc-400 transition hover:text-zinc-200"
          >
            <span className="flex items-center gap-2">
              {showTechDetails ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              Show Technical Details (Sensor Chart, SHA-256 Hash, Agent Trace & Raw JSON)
            </span>
            <span className="font-mono text-[10px] text-zinc-600">{comparison.input_hash.slice(0, 12)}…</span>
          </button>

          {showTechDetails && (
            <div className="space-y-4 border-t border-white/[0.06] p-5">
              <SecomDriftChart
                secomRefId={comparison.secom_context.secom_ref_id}
                waferLabel={comparison.secom_context.wafer_label}
                rmsZ={comparison.secom_context.rms_zscore}
                maxAbsZ={comparison.secom_context.max_abs_zscore}
                driftLevel={comparison.secom_context.drift_level}
                anomalies={comparison.secom_context.anomalous_sensors}
                topReadings={comparison.secom_context.top_sensor_readings}
              />

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div>
                  <div className="mb-1 text-[11px] font-medium text-zinc-500">Memory OFF Raw JSON</div>
                  <pre className="max-h-52 overflow-auto rounded-xl border border-white/[0.06] bg-[#040406] p-3 font-mono text-[10px] text-zinc-400">
                    {JSON.stringify(comparison.off_result.raw_json, null, 2)}
                  </pre>
                </div>
                <div>
                  <div className="mb-1 text-[11px] font-medium text-zinc-500">Memory ON Raw JSON</div>
                  <pre className="max-h-52 overflow-auto rounded-xl border border-white/[0.06] bg-[#040406] p-3 font-mono text-[10px] text-zinc-300">
                    {JSON.stringify(comparison.on_result.raw_json, null, 2)}
                  </pre>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
