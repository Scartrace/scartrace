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
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-xs font-semibold tracking-wide text-emerald-300">
        <CheckCircle2 className="h-3.5 w-3.5" /> RELEASE
      </span>
    );
  }
  if (v === "HOLD") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/15 px-3 py-1 text-xs font-semibold tracking-wide text-rose-300">
        <ShieldAlert className="h-3.5 w-3.5" /> HOLD
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-xs font-semibold tracking-wide text-amber-300">
      <AlertTriangle className="h-3.5 w-3.5" /> REVIEW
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
      setUploadError(err instanceof Error ? err.message : "Band dispatch failed");
    } finally {
      setBandRunning(false);
    }
  };

  const handleQuickSimReward = async (strategyId: string, reward: -1 | 0 | 1) => {
    if (!comparison) return;
    try {
      const evId = `EVT-DEMO-${Date.now()}`;
      const res = await api.submitFeedback({
        decision_id: comparison.on_result.decision_id,
        event_id: evId,
        strategy_id: strategyId,
        reward,
        rationale: `Simulated QA outcome (${reward >= 0 ? `+${reward}` : reward}) from Live Inspection console`,
        simulated: true,
      });
      setFeedbackBanner(
        `[SIMULATED OUTCOME] ${strategyId}: Q ${res.q_before.toFixed(3)} → ${res.q_after.toFixed(3)} (Hindsight: ${res.retain_status})`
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
      setHumanSignoff(`Human Final Sign-Off recorded: ${res.human_verdict} by ${res.reviewer}`);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Human sign-off failed");
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Lot Selector + Quick Presets + CoC Uploader */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">Incoming Shipment Lot Selector</h2>
              <p className="text-xs text-slate-400">
                Compare identical SHA-256 shipment inputs with Stateless AI (OFF) vs. Hindsight Multi-Hop Memory + Policy Gate (ON)
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  onSelectReportId("RPT-001");
                  void onRunCompare("RPT-001", false);
                }}
                className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
              >
                Flagship Trap: KP-261218-L3 (₹24L)
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelectReportId("RPT-025");
                  void onRunCompare("RPT-025", false);
                }}
                className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/20"
              >
                Negative Control: SM-261218-09
              </button>
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
            <select
              value={selectedReportId}
              onChange={(e) => {
                onSelectReportId(e.target.value);
                setHumanSignoff(null);
              }}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none"
            >
              {shipments.map((s) => (
                <option key={s.report_id} value={s.report_id}>
                  {s.lot_id} • {s.supplier} • {s.part} ({s.qty.toLocaleString()} units, ₹
                  {(s.total_inr / 100000).toFixed(1)}L) [{s.scenario_type}]
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={loading || !selectedReportId}
              onClick={() => void onRunCompare(selectedReportId, false)}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50"
            >
              <Play className="h-4 w-4" />
              {loading ? "Evaluating..." : "Compare OFF vs. ON"}
            </button>
            <button
              type="button"
              disabled={bandRunning || !selectedReportId}
              onClick={() => void handleBandTrigger()}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-violet-500/50 bg-violet-500/15 px-3.5 py-2 text-xs font-semibold text-violet-200 transition hover:bg-violet-500/25 disabled:opacity-50"
            >
              <Bot className="h-4 w-4" />
              {bandRunning ? "Dispatching..." : "Run 5-Agent Band Mesh"}
            </button>
          </div>

          {/* Shipment Summary + SECOM Telemetry Context */}
          {selectedShipment && (
            <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs sm:grid-cols-5">
              <div>
                <span className="text-slate-500">Vendor on CoC</span>
                <div className="font-semibold text-slate-100">{selectedShipment.supplier}</div>
              </div>
              <div>
                <span className="text-slate-500">Part / Lot Value</span>
                <div className="font-semibold text-slate-100">
                  {selectedShipment.part_family} • ₹{(selectedShipment.total_inr / 100000).toFixed(1)}L
                </div>
              </div>
              <div>
                <span className="text-slate-500">Routine Screen</span>
                <div className="font-semibold text-emerald-400">ALL ROUTINE PASS</div>
              </div>
              <div>
                <span className="text-slate-500">Extended Screen</span>
                <div
                  className={`font-semibold ${
                    selectedShipment.extended_screen_status === "PASS" ? "text-emerald-400" : "text-amber-300"
                  }`}
                >
                  {selectedShipment.extended_screen_status}
                </div>
              </div>
              <div>
                <span className="text-slate-500">SECOM Wafer Ref</span>
                <div className="font-mono font-semibold text-cyan-300">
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
          className={`flex flex-col justify-between rounded-xl border-2 border-dashed p-4 transition lg:col-span-4 ${
            dragOver
              ? "border-cyan-400 bg-cyan-500/10"
              : "border-slate-700 bg-slate-900/50 hover:border-slate-600"
          }`}
        >
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <FileUp className="h-4 w-4 text-cyan-400" />
              Live CoC PDF / CSV Ingestion
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Drop a Certificate of Conformance PDF or SECOM sensor CSV. Auto-extracts lot metadata, redacts PII/tokens via Memory Defense, and triggers Band Mesh.
            </p>
          </div>
          <label className="mt-3 inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700">
            <FileUp className="h-3.5 w-3.5" />
            {uploading ? "Extracting & Redacting..." : "Choose CoC PDF or CSV"}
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
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          {uploadError}
        </div>
      )}

      {comparison && (
        <>
          {/* SHA-256 Proof + SECOM Telemetry Drift Context Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-emerald-300">
                <Lock className="h-3 w-3" />
                SHA-256 MATCH: {comparison.input_hash.slice(0, 16)}…
              </span>
              <span className="text-slate-400">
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
                (RMS Z={comparison.secom_context.rms_zscore}, Max |Z|={comparison.secom_context.max_abs_zscore})
              </span>
              {comparison.flipped && (
                <span className="rounded-md bg-cyan-500/15 px-2 py-0.5 font-semibold text-cyan-300">
                  COUNTERFACTUAL FLIP: {comparison.off_result.verdict} → {comparison.on_result.gate_verdict}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowRawJson((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-slate-300 hover:bg-slate-700"
            >
              <Code2 className="h-3.5 w-3.5" />
              {showRawJson ? "Hide Raw LLM JSON" : "Show Raw LLM JSON"}
            </button>
          </div>

          {/* Side-by-Side Counterfactual OFF vs ON Cards */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Memory OFF */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Baseline • Zero Hindsight Calls
                  </span>
                  <h3 className="text-lg font-bold text-slate-100">Memory OFF (Stateless AI)</h3>
                </div>
                <VerdictBadge verdict={comparison.off_result.verdict} />
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-300">{comparison.off_result.reason}</p>
              <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                <span className="rounded bg-slate-800 px-2 py-0.5 font-mono">
                  Model: {comparison.off_result.model_used}
                </span>
                {comparison.off_result.degraded && (
                  <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-amber-300">
                    DEGRADED FALLBACK
                  </span>
                )}
              </div>
              {showRawJson && (
                <pre className="mt-3 max-h-48 overflow-auto rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-slate-300">
                  {JSON.stringify(comparison.off_result.raw_json, null, 2)}
                </pre>
              )}
            </div>

            {/* Memory ON */}
            <div className="rounded-xl border border-cyan-500/30 bg-slate-900/80 p-5 shadow-lg shadow-cyan-950/20">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-cyan-400">
                    Hindsight Multi-Hop + Deterministic Policy Gate
                  </span>
                  <h3 className="text-lg font-bold text-slate-100">Memory ON (ScarTrace)</h3>
                </div>
                <VerdictBadge verdict={comparison.on_result.gate_verdict} />
              </div>

              {comparison.on_result.memory_status !== "OK" && (
                <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    <strong>{comparison.on_result.memory_status}:</strong>{" "}
                    {comparison.on_result.memory_error || "Hindsight Cloud unavailable — never faking memory hits."}
                  </span>
                </div>
              )}

              <p className="mt-3 text-sm leading-relaxed text-slate-200">{comparison.on_result.reason}</p>

              {/* 3-Hop Path Pill Bar */}
              {comparison.on_result.hop_path.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {comparison.on_result.hop_path.map((hop, idx) => (
                    <span
                      key={idx}
                      className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-cyan-200"
                    >
                      {hop}
                    </span>
                  ))}
                  <button
                    type="button"
                    onClick={() => onOpenGraph(comparison.shipment.supplier)}
                    className="ml-auto text-xs font-medium text-cyan-400 hover:underline"
                  >
                    Open 3-Hop Graph →
                  </button>
                </div>
              )}

              {/* Memory Defense Redaction Chips */}
              {comparison.on_result.redactions.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-emerald-300">Memory Defense Redacted:</span>
                  {comparison.on_result.redactions.map((red, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] text-emerald-200"
                    >
                      <ShieldCheck className="h-3 w-3" /> {red.masked}
                    </span>
                  ))}
                </div>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                <span className="rounded bg-slate-800 px-2 py-0.5 font-mono">
                  Decision: {comparison.on_result.decision_id}
                </span>
                <span className="rounded bg-slate-800 px-2 py-0.5 font-mono">
                  Raw LLM: {comparison.on_result.raw_verdict} | Gate: {comparison.on_result.gate_verdict}
                </span>
              </div>

              {showRawJson && (
                <pre className="mt-3 max-h-48 overflow-auto rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-slate-300">
                  {JSON.stringify(comparison.on_result.raw_json, null, 2)}
                </pre>
              )}
            </div>
          </div>

          {/* Evidence Timeline + Simulated Q-Learning Action + Human Authority */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 lg:col-span-7">
              <h4 className="text-sm font-semibold text-slate-100">
                Evidence Timeline & Temporal Policy Resolution
              </h4>
              <div className="mt-3 space-y-2.5">
                {comparison.on_result.evidence.map((ev, idx) => {
                  const isSuperseded = ev.status === "SUPERSEDED" || ev.status === "EXPIRED";
                  return (
                    <div
                      key={`${ev.id}-${idx}`}
                      className={`rounded-lg border p-3 text-xs ${
                        isSuperseded
                          ? "border-slate-800 bg-slate-950/50 opacity-65"
                          : ev.kind === "SCAR"
                          ? "border-rose-500/30 bg-rose-500/5"
                          : ev.kind === "POLICY_ACTIVE"
                          ? "border-amber-500/30 bg-amber-500/5"
                          : "border-slate-800 bg-slate-950/70"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`font-semibold ${isSuperseded ? "line-through text-slate-400" : "text-slate-100"}`}>
                          {ev.title}
                        </span>
                        <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                          {ev.status}
                        </span>
                      </div>
                      <p className={`mt-1 text-slate-400 ${isSuperseded ? "line-through" : ""}`}>{ev.detail}</p>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-4 lg:col-span-5">
              {/* Quick Simulated Outcome Verification (60s Judge Walkthrough) */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                <div className="flex items-center justify-between">
                  <h4 className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
                    <Sparkles className="h-4 w-4 text-cyan-400" />
                    Optional Action Q-Learning
                  </h4>
                  <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                    SIMULATED ENGINEER OUTCOME
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  Never overrides mandatory policy gates. Ranks optional supplementary inspections via Q-learning.
                </p>
                <div className="mt-3 space-y-2">
                  {comparison.on_result.strategies.slice(0, 3).map((st) => (
                    <div
                      key={st.strategy_id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-slate-100">{st.display_name}</div>
                        <div className="font-mono text-[11px] text-cyan-300">
                          Q = {st.q_score.toFixed(3)} ({st.update_count} updates)
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleQuickSimReward(st.strategy_id, 1)}
                          className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 font-semibold text-emerald-300 hover:bg-emerald-500/25"
                        >
                          +1 Verify
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleQuickSimReward(st.strategy_id, -1)}
                          className="rounded border border-rose-500/40 bg-rose-500/15 px-2 py-1 font-semibold text-rose-300 hover:bg-rose-500/25"
                        >
                          -1
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                {feedbackBanner && (
                  <div className="mt-2.5 rounded border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1.5 font-mono text-[11px] text-cyan-200">
                    {feedbackBanner}
                  </div>
                )}
              </div>

              {/* Human Final Release Authority */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                <h4 className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
                  <UserCheck className="h-4 w-4 text-emerald-400" />
                  Human Reviewer Final Release Authority
                </h4>
                <p className="mt-1 text-xs text-slate-400">
                  ScarTrace is an advisory & policy-gating copilot. Final physical lot release requires human sign-off.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleHumanDecision("HOLD")}
                    className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
                  >
                    Confirm HOLD
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleHumanDecision("REVIEW")}
                    className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
                  >
                    Escalate REVIEW
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleHumanDecision("RELEASE")}
                    className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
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

          {/* Live 5-Agent Band AI Room Mesh Trace */}
          <div className="rounded-xl border border-violet-500/30 bg-slate-900/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                  <Bot className="h-4 w-4 text-violet-400" />
                  5-Agent Band AI Desktop Collaborative Mesh (Room {comparison.band_trace?.room_id || health?.band.room_id})
                </h4>
                <p className="text-xs text-slate-400">
                  5 separately authenticated Band agents passing structured JSON handoffs via explicit @mentions.
                </p>
              </div>
              <span
                className={`rounded-full px-2.5 py-1 font-mono text-[11px] font-semibold ${
                  comparison.band_trace?.band_status === "LIVE_SYNCED"
                    ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                    : comparison.band_trace?.band_status === "BAND_UNAVAILABLE"
                    ? "border border-rose-500/40 bg-rose-500/15 text-rose-300"
                    : "border border-violet-500/40 bg-violet-500/15 text-violet-200"
                }`}
              >
                {comparison.band_trace?.band_status || health?.band.status}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-5">
              {(comparison.band_trace?.handoffs || []).map((step) => (
                <div
                  key={step.step}
                  className="min-w-0 overflow-hidden rounded-lg border border-slate-800 bg-slate-950/80 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="truncate font-semibold text-violet-300">{step.agent}</span>
                    <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                      {step.step}/5
                    </span>
                  </div>
                  <div className="mt-1 truncate font-mono text-[10px] text-cyan-400">{step.state}</div>
                  <div className="mt-1 break-all text-[11px] text-slate-400" title={step.target_mention}>
                    → {step.target_mention}
                  </div>
                  <pre className="mt-2 max-h-24 overflow-auto whitespace-pre-wrap break-all rounded bg-slate-900 p-1.5 font-mono text-[10px] text-slate-300">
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
