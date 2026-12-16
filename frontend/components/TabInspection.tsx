"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Code2,
  FileUp,
  Lock,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from "lucide-react";
import type { ComparisonResponse, HealthStatus, Shipment } from "@/lib/types";
import { api } from "@/lib/api";

interface Props {
  shipments: Shipment[];
  selectedReportId: string;
  onSelectReportId: (id: string) => void;
  comparison: ComparisonResponse | null;
  loading: boolean;
  onRunCompare: (reportId: string, triggerBand?: boolean) => Promise<void>;
  onComparisonUpdate: (res: ComparisonResponse) => void;
  health: HealthStatus | null;
  onOpenGraph: (supplier: string) => void;
}

function VerdictBadge({ verdict }: { verdict: string }) {
  const v = verdict.toUpperCase();
  if (v === "RELEASE") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium tracking-wide text-emerald-300">
        <CheckCircle2 className="h-3 w-3" /> RELEASE
      </span>
    );
  }
  if (v === "HOLD") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-medium tracking-wide text-rose-300">
        <ShieldAlert className="h-3 w-3" /> HOLD
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium tracking-wide text-amber-300">
      <AlertTriangle className="h-3 w-3" /> REVIEW
    </span>
  );
}

export default function TabInspection({
  shipments,
  selectedReportId,
  onSelectReportId,
  comparison,
  loading,
  onRunCompare,
  onComparisonUpdate,
  health,
  onOpenGraph,
}: Props) {
  const [showRawJson, setShowRawJson] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [humanSignoff, setHumanSignoff] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
  const [bandRunning, setBandRunning] = useState(false);

  const selectedShipment =
    shipments.find((s) => s.report_id === selectedReportId) || comparison?.shipment || shipments[0];

  const handleFile = async (file: File) => {
    setUploading(true);
    setUploadError(null);
    setHumanSignoff(null);
    try {
      const res = await api.ingestDoc(file, true);
      onComparisonUpdate(res);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleBandTrigger = async () => {
    if (!selectedShipment) return;
    setBandRunning(true);
    try {
      const res = await api.runBandMesh(selectedShipment.report_id);
      onComparisonUpdate(res);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Agent mesh dispatch failed");
    } finally {
      setBandRunning(false);
    }
  };

  const handleQuickSimReward = async (strategyId: string, reward: -1 | 0 | 1) => {
    if (!comparison) return;
    try {
      const evId = `EVT-QA-${Date.now()}`;
      const res = await api.submitFeedback({
        decision_id: comparison.on_result.decision_id,
        event_id: evId,
        strategy_id: strategyId,
        reward,
        rationale: `Recorded QA outcome (${reward >= 0 ? `+${reward}` : reward}) from Inspection console`,
        simulated: true,
      });
      setFeedbackBanner(
        `[SIMULATED] ${strategyId}: Q ${res.q_before.toFixed(3)} → ${res.q_after.toFixed(3)} (${res.retain_status})`
      );
      await onRunCompare(comparison.shipment.report_id, false);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Feedback submission failed");
    }
  };

  const handleHumanDecision = async (verdict: "RELEASE" | "HOLD" | "REVIEW") => {
    if (!comparison) return;
    try {
      const res = await api.submitHumanReview(
        comparison.on_result.decision_id,
        verdict,
        "Lead Quality Engineer"
      );
      setHumanSignoff(`Recorded sign-off: ${res.human_verdict} (${res.reviewer})`);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Human sign-off failed");
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Lot Selector + CoC Uploader */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-white/[0.08] bg-[#0b0b0e] p-5 transition-colors lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Incoming Shipment Inspection</h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Evaluate identical SHA-256 shipment inputs under stateless baseline vs. persistent memory & policy gates
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  onSelectReportId("RPT-001");
                  void onRunCompare("RPT-001", false);
                }}
                className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 transition hover:border-white/20 hover:bg-white/[0.06] hover:text-white"
              >
                Escalation Lot: KP-261218-L3
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelectReportId("RPT-025");
                  void onRunCompare("RPT-025", false);
                }}
                className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 transition hover:border-white/20 hover:bg-white/[0.06] hover:text-white"
              >
                Clean Baseline: SM-261218-09
              </button>
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <select
              value={selectedReportId}
              onChange={(e) => {
                onSelectReportId(e.target.value);
                setHumanSignoff(null);
              }}
              className="w-full rounded-lg border border-white/10 bg-[#060608] px-3 py-2 text-xs text-zinc-200 transition focus:border-white/30 focus:outline-none"
            >
              {shipments.map((s) => (
                <option key={s.report_id} value={s.report_id}>
                  {s.lot_id} • {s.supplier} • {s.part} ({s.qty.toLocaleString()} units, ₹
                  {(s.total_inr / 100000).toFixed(1)}L)
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={loading || !selectedReportId}
              onClick={() => void onRunCompare(selectedReportId, false)}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-zinc-100 px-4 py-2 text-xs font-semibold text-zinc-950 transition duration-200 hover:bg-white disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              {loading ? "Evaluating..." : "Compare OFF vs. ON"}
            </button>
            <button
              type="button"
              disabled={bandRunning || !selectedReportId}
              onClick={() => void handleBandTrigger()}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-zinc-200 transition duration-200 hover:border-white/25 hover:bg-white/[0.08] disabled:opacity-50"
            >
              <Bot className="h-3.5 w-3.5" />
              {bandRunning ? "Dispatching..." : "Dispatch Agent Mesh"}
            </button>
          </div>

          {/* Shipment Telemetry Bar */}
          {selectedShipment && (
            <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-white/[0.06] bg-[#060608] p-3 text-xs sm:grid-cols-5">
              <div>
                <span className="text-[11px] text-zinc-500">Vendor on CoC</span>
                <div className="mt-0.5 font-medium text-zinc-100">{selectedShipment.supplier}</div>
              </div>
              <div>
                <span className="text-[11px] text-zinc-500">Part & Exposure</span>
                <div className="mt-0.5 font-medium text-zinc-100">
                  {selectedShipment.part_family} • ₹{(selectedShipment.total_inr / 100000).toFixed(1)}L
                </div>
              </div>
              <div>
                <span className="text-[11px] text-zinc-500">Routine Screen</span>
                <div className="mt-0.5 font-medium text-emerald-400">ALL PASS</div>
              </div>
              <div>
                <span className="text-[11px] text-zinc-500">Extended Screen</span>
                <div
                  className={`mt-0.5 font-medium ${
                    selectedShipment.extended_screen_status === "PASS" ? "text-emerald-400" : "text-amber-300"
                  }`}
                >
                  {selectedShipment.extended_screen_status}
                </div>
              </div>
              <div>
                <span className="text-[11px] text-zinc-500">SECOM Wafer Ref</span>
                <div className="mt-0.5 font-mono font-medium text-zinc-200">
                  {selectedShipment.secom_ref_id}
                  {comparison ? ` (|Z|=${comparison.secom_zscore})` : ""}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Drag and Drop CoC PDF/CSV Uploader */}
        <div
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
          className={`flex flex-col justify-between rounded-xl border border-dashed p-5 transition duration-200 lg:col-span-4 ${
            dragOver
              ? "border-zinc-300 bg-white/[0.06]"
              : "border-white/[0.12] bg-[#0b0b0e] hover:border-white/25"
          }`}
        >
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <FileUp className="h-4 w-4 text-zinc-300" />
              CoC Document Ingestion
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-500">
              Drop a Certificate of Conformance PDF or wafer CSV. Extracts lot metadata, redacts sensitive tokens via Memory Defense, and triggers verification.
            </p>
          </div>
          <label className="mt-4 inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-white/20 hover:bg-white/[0.08]">
            <FileUp className="h-3.5 w-3.5" />
            {uploading ? "Extracting & Redacting..." : "Upload CoC PDF / CSV"}
            <input
              type="file"
              accept=".pdf,.csv,.txt"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFile(f);
              }}
            />
          </label>
        </div>
      </div>

      {uploadError && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          {uploadError}
        </div>
      )}

      {comparison && (
        <>
          {/* SHA-256 Proof + SECOM Telemetry Drift Context Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-[#0b0b0e] px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-1 font-mono text-[11px] text-zinc-300">
                <Lock className="h-3 w-3 text-emerald-400" />
                SHA-256: {comparison.input_hash.slice(0, 16)}…
              </span>
              <span className="text-zinc-400">
                SECOM Drift:{" "}
                <strong
                  className={
                    comparison.secom_context.drift_level === "HIGH"
                      ? "text-rose-300"
                      : comparison.secom_context.drift_level === "MODERATE"
                      ? "text-amber-300"
                      : "text-emerald-300"
                  }
                >
                  {comparison.secom_context.drift_level}
                </strong>{" "}
                <span className="font-mono text-zinc-500">
                  (RMS Z={comparison.secom_context.rms_zscore}, Max |Z|={comparison.secom_context.max_abs_zscore})
                </span>
              </span>
              {comparison.flipped && (
                <span className="rounded-md border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[11px] font-medium text-zinc-100">
                  Decision Delta: {comparison.off_result.verdict} → {comparison.on_result.gate_verdict}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowRawJson((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] text-zinc-300 transition hover:bg-white/[0.07]"
            >
              <Code2 className="h-3.5 w-3.5" />
              {showRawJson ? "Hide Raw JSON" : "View Raw JSON"}
            </button>
          </div>

          {/* Side-by-Side Counterfactual OFF vs ON Cards */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Memory OFF */}
            <div className="rounded-xl border border-white/[0.08] bg-[#0b0b0e] p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                    Stateless Baseline
                  </span>
                  <h3 className="mt-0.5 text-base font-semibold text-zinc-100">Memory OFF</h3>
                </div>
                <VerdictBadge verdict={comparison.off_result.verdict} />
              </div>
              <p className="mt-3 text-xs leading-relaxed text-zinc-300">{comparison.off_result.reason}</p>
              <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                <span className="rounded border border-white/[0.07] bg-[#060608] px-2 py-0.5 font-mono">
                  {comparison.off_result.model_used}
                </span>
                {comparison.off_result.degraded && (
                  <span className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-amber-300">
                    DEGRADED FALLBACK
                  </span>
                )}
              </div>
              {showRawJson && (
                <pre className="mt-3 max-h-48 overflow-auto rounded-lg border border-white/[0.06] bg-[#060608] p-3 font-mono text-[11px] text-zinc-400">
                  {JSON.stringify(comparison.off_result.raw_json, null, 2)}
                </pre>
              )}
            </div>

            {/* Memory ON */}
            <div className="rounded-xl border border-white/[0.16] bg-[#0d0d11] p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                    Hindsight Memory + Deterministic Gate
                  </span>
                  <h3 className="mt-0.5 text-base font-semibold text-white">Memory ON (ScarTrace)</h3>
                </div>
                <VerdictBadge verdict={comparison.on_result.gate_verdict} />
              </div>

              {comparison.on_result.memory_status !== "OK" && (
                <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    <strong>{comparison.on_result.memory_status}:</strong>{" "}
                    {comparison.on_result.memory_error || "Memory service unavailable — escalated to review."}
                  </span>
                </div>
              )}

              <p className="mt-3 text-xs leading-relaxed text-zinc-200">{comparison.on_result.reason}</p>

              {/* 3-Hop Path */}
              {comparison.on_result.hop_path.length > 0 && (
                <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
                  {comparison.on_result.hop_path.map((hop, idx) => (
                    <span
                      key={idx}
                      className="rounded border border-white/[0.08] bg-[#060608] px-2 py-1 text-[11px] text-zinc-300"
                    >
                      {hop}
                    </span>
                  ))}
                  <button
                    type="button"
                    onClick={() => onOpenGraph(comparison.shipment.supplier)}
                    className="ml-auto text-[11px] font-medium text-zinc-200 underline decoration-white/25 underline-offset-4 transition hover:text-white"
                  >
                    Inspect Graph →
                  </button>
                </div>
              )}

              {/* Memory Defense Redaction Chips */}
              {comparison.on_result.redactions.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-zinc-400">Memory Defense Redacted:</span>
                  {comparison.on_result.redactions.map((red, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300"
                    >
                      <ShieldCheck className="h-3 w-3" /> {red.masked}
                    </span>
                  ))}
                </div>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                <span className="rounded border border-white/[0.07] bg-[#060608] px-2 py-0.5 font-mono">
                  {comparison.on_result.decision_id}
                </span>
                <span className="rounded border border-white/[0.07] bg-[#060608] px-2 py-0.5 font-mono">
                  Raw: {comparison.on_result.raw_verdict} • Gate: {comparison.on_result.gate_verdict}
                </span>
              </div>

              {showRawJson && (
                <pre className="mt-3 max-h-48 overflow-auto rounded-lg border border-white/[0.06] bg-[#060608] p-3 font-mono text-[11px] text-zinc-400">
                  {JSON.stringify(comparison.on_result.raw_json, null, 2)}
                </pre>
              )}
            </div>
          </div>

          {/* Evidence Timeline + Strategy Ranking + Human Authority */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="rounded-xl border border-white/[0.08] bg-[#0b0b0e] p-5 lg:col-span-7">
              <h4 className="text-sm font-semibold text-zinc-100">
                Evidence Timeline & Policy Resolution
              </h4>
              <div className="mt-3 space-y-2">
                {comparison.on_result.evidence.map((ev, idx) => {
                  const isSuperseded = ev.status === "SUPERSEDED" || ev.status === "EXPIRED";
                  return (
                    <div
                      key={`${ev.id}-${idx}`}
                      className={`rounded-lg border p-3 text-xs transition ${
                        isSuperseded
                          ? "border-white/[0.05] bg-[#060608] opacity-55"
                          : ev.kind === "SCAR"
                          ? "border-rose-500/25 bg-rose-500/[0.04]"
                          : ev.kind === "POLICY_ACTIVE"
                          ? "border-amber-500/25 bg-amber-500/[0.04]"
                          : "border-white/[0.07] bg-[#060608]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`font-medium ${isSuperseded ? "line-through text-zinc-500" : "text-zinc-100"}`}>
                          {ev.title}
                        </span>
                        <span className="shrink-0 rounded border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 font-mono text-[10px] text-zinc-400">
                          {ev.status}
                        </span>
                      </div>
                      <p className={`mt-1 text-zinc-400 ${isSuperseded ? "line-through" : ""}`}>{ev.detail}</p>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-4 lg:col-span-5">
              {/* Optional Action Q-Learning */}
              <div className="rounded-xl border border-white/[0.08] bg-[#0b0b0e] p-5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="flex items-center gap-1.5 text-sm font-semibold text-zinc-100">
                    <Sparkles className="h-3.5 w-3.5 text-zinc-300" />
                    Supplementary Strategy Ranking
                  </h4>
                  <span className="rounded border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-zinc-400">
                    SIMULATED SANDBOX
                  </span>
                </div>
                <p className="mt-1 text-xs text-zinc-500">
                  Ranks optional follow-up inspections via Q-learning without overriding mandatory policy gates.
                </p>
                <div className="mt-3 space-y-2">
                  {comparison.on_result.strategies.slice(0, 3).map((st) => (
                    <div
                      key={st.strategy_id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-[#060608] px-3 py-2 text-xs"
                    >
                      <div>
                        <div className="font-medium text-zinc-100">{st.display_name}</div>
                        <div className="font-mono text-[11px] text-zinc-400">
                          Q = {st.q_score.toFixed(3)} ({st.update_count} updates)
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleQuickSimReward(st.strategy_id, 1)}
                          className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] font-medium text-emerald-300 transition hover:bg-emerald-500/20"
                        >
                          +1 Verify
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleQuickSimReward(st.strategy_id, -1)}
                          className="rounded border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] font-medium text-rose-300 transition hover:bg-rose-500/20"
                        >
                          -1
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                {feedbackBanner && (
                  <div className="mt-2.5 rounded border border-white/10 bg-white/[0.04] px-2.5 py-1.5 font-mono text-[11px] text-zinc-200">
                    {feedbackBanner}
                  </div>
                )}
              </div>

              {/* Human Final Release Authority */}
              <div className="rounded-xl border border-white/[0.08] bg-[#0b0b0e] p-5">
                <h4 className="flex items-center gap-1.5 text-sm font-semibold text-zinc-100">
                  <UserCheck className="h-4 w-4 text-zinc-300" />
                  Human Reviewer Sign-Off
                </h4>
                <p className="mt-1 text-xs text-zinc-500">
                  Final physical shipment release or quarantine authority remains with an authorized quality engineer.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleHumanDecision("HOLD")}
                    className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/20"
                  >
                    Confirm HOLD
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleHumanDecision("REVIEW")}
                    className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200 transition hover:bg-amber-500/20"
                  >
                    Escalate REVIEW
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleHumanDecision("RELEASE")}
                    className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/20"
                  >
                    Approve RELEASE
                  </button>
                </div>
                {humanSignoff && (
                  <div className="mt-2.5 rounded border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs text-emerald-200">
                    {humanSignoff}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 5-Agent Band AI Mesh Trace */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0b0b0e] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                  <Bot className="h-4 w-4 text-zinc-300" />
                  5-Agent Band Collaborative Mesh
                </h4>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Structured JSON handoffs across authenticated Band agents in room{" "}
                  <span className="font-mono text-zinc-400">
                    {comparison.band_trace?.room_id || health?.band.room_id}
                  </span>
                </p>
              </div>
              <span
                className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-medium ${
                  comparison.band_trace?.band_status === "LIVE_SYNCED"
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                    : comparison.band_trace?.band_status === "BAND_UNAVAILABLE"
                    ? "border-rose-500/30 bg-rose-500/10 text-rose-300"
                    : "border-white/10 bg-white/[0.04] text-zinc-300"
                }`}
              >
                {comparison.band_trace?.band_status || health?.band.status}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-5">
              {(comparison.band_trace?.handoffs || []).map((step) => (
                <div
                  key={step.step}
                  className="min-w-0 overflow-hidden rounded-lg border border-white/[0.07] bg-[#060608] p-3 text-xs transition hover:border-white/15"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate font-medium text-zinc-100">{step.agent}</span>
                    <span className="shrink-0 rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                      {step.step}/5
                    </span>
                  </div>
                  <div className="mt-1 truncate font-mono text-[10px] text-zinc-400">{step.state}</div>
                  <div className="mt-1 break-all text-[10px] text-zinc-500" title={step.target_mention}>
                    → {step.target_mention}
                  </div>
                  <pre className="mt-2 max-h-24 overflow-auto whitespace-pre-wrap break-all rounded border border-white/[0.05] bg-black/50 p-1.5 font-mono text-[10px] text-zinc-400">
                    {JSON.stringify(step.payload, null, 1)}
                  </pre>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
