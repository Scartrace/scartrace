"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  FileUp,
  Lock,
  Play,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from "lucide-react";
import type { ComparisonResponse, HealthStatus, Shipment } from "@/lib/types";
import { api } from "@/lib/api";
import SecomDriftChart from "@/components/SecomDriftChart";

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

function VerdictPill({ verdict }: { verdict: string }) {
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
  const [queueFilter, setQueueFilter] = useState<"all" | "risk" | "clean">("all");
  const [queueSearch, setQueueSearch] = useState("");
  const [inspectorTab, setInspectorTab] = useState<"evidence" | "actions" | "json">("evidence");
  const [activeAgentStep, setActiveAgentStep] = useState<number>(1);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [humanSignoff, setHumanSignoff] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
  const [bandRunning, setBandRunning] = useState(false);

  const filteredQueue = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    return shipments.filter((s) => {
      if (queueFilter === "risk" && s.scenario_type === "negative_control") return false;
      if (queueFilter === "clean" && s.scenario_type !== "negative_control") return false;
      if (!q) return true;
      return (
        s.lot_id.toLowerCase().includes(q) ||
        s.supplier.toLowerCase().includes(q) ||
        s.part_family.toLowerCase().includes(q)
      );
    });
  }, [shipments, queueFilter, queueSearch]);

  const activeShipment =
    comparison?.shipment || shipments.find((s) => s.report_id === selectedReportId) || shipments[0];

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
    if (!activeShipment) return;
    setBandRunning(true);
    try {
      const res = await api.runBandMesh(activeShipment.report_id);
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
        rationale: `Recorded QA outcome (${reward >= 0 ? `+${reward}` : reward}) from Inspection Workbench`,
        simulated: true,
      });
      setFeedbackBanner(
        `${strategyId}: Q ${res.q_before.toFixed(3)} → ${res.q_after.toFixed(3)} (${res.retain_status})`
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
      setHumanSignoff(`Signed off: ${res.human_verdict} • ${res.reviewer}`);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Human sign-off failed");
    }
  };

  const handoffs = comparison?.band_trace?.handoffs || [];
  const selectedAgent = handoffs.find((h) => h.step === activeAgentStep) || handoffs[0];
  const gateVerdict = comparison?.on_result.gate_verdict || "HOLD";
  const ambientGlow =
    gateVerdict === "HOLD"
      ? "from-rose-500/[0.06]"
      : gateVerdict === "RELEASE"
      ? "from-emerald-500/[0.06]"
      : "from-amber-500/[0.06]";

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      {/* PANE 1: Searchable Lot Queue & CoC Drop Target */}
      <aside className="flex flex-col overflow-hidden rounded-2xl border border-white/[0.07] bg-[#08080b] xl:col-span-3 xl:h-[calc(100vh-7.5rem)]">
        {/* Compact CoC Dropzone */}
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
          className={`border-b border-white/[0.07] p-3 transition ${
            dragOver ? "bg-white/[0.06]" : "bg-[#0a0a0e]"
          }`}
        >
          <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-dashed border-white/[0.14] bg-[#060608] px-3 py-2.5 text-xs transition hover:border-white/30">
            <span className="flex items-center gap-2 text-zinc-300">
              <FileUp className="h-3.5 w-3.5 text-zinc-400" />
              <span className="font-medium">{uploading ? "Ingesting CoC..." : "Drop or Upload CoC PDF/CSV"}</span>
            </span>
            <span className="rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] text-zinc-500">
              PDF/CSV
            </span>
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

        {/* Search & Filter */}
        <div className="border-b border-white/[0.06] p-3">
          <div className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[#040406] px-2.5 py-1.5">
            <Search className="h-3.5 w-3.5 text-zinc-500" />
            <input
              value={queueSearch}
              onChange={(e) => setQueueSearch(e.target.value)}
              placeholder="Filter lots or aliases..."
              className="w-full bg-transparent text-xs text-zinc-200 placeholder:text-zinc-600 focus:outline-none"
            />
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-[#040406] p-0.5 text-[11px]">
            {(
              [
                ["all", "All (25)"],
                ["risk", "Flagged"],
                ["clean", "Clean"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setQueueFilter(k)}
                className={`rounded-md py-1 font-medium transition ${
                  queueFilter === k ? "bg-white/[0.09] text-zinc-100" : "text-zinc-500 hover:text-zinc-300"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Shipment List */}
        <div className="flex-1 divide-y divide-white/[0.04] overflow-y-auto">
          {filteredQueue.map((s) => {
            const isSelected = s.report_id === selectedReportId;
            const isClean = s.scenario_type === "negative_control";
            return (
              <button
                key={s.report_id}
                type="button"
                onClick={() => {
                  onSelectReportId(s.report_id);
                  setHumanSignoff(null);
                  void onRunCompare(s.report_id, false);
                }}
                className={`relative flex w-full flex-col gap-1 px-3.5 py-2.5 text-left transition ${
                  isSelected ? "bg-white/[0.06]" : "hover:bg-white/[0.025]"
                }`}
              >
                {isSelected && <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-r bg-zinc-100" />}
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-medium text-zinc-100">{s.lot_id}</span>
                  <span className="font-mono text-[10px] text-zinc-500">
                    ₹{(s.total_inr / 100000).toFixed(1)}L
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="truncate text-zinc-400">
                    {s.supplier} • {s.part_family}
                  </span>
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      isClean ? "bg-emerald-400/70" : "bg-rose-400/80"
                    }`}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* PANE 2: Center Decision Canvas */}
      <section className="space-y-4 xl:col-span-5">
        {uploadError && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
            {uploadError}
          </div>
        )}

        {/* Ambient Header Strip */}
        <div
          className={`relative overflow-hidden rounded-2xl border border-white/[0.08] bg-gradient-to-b ${ambientGlow} to-[#08080b] p-5`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-base font-semibold tracking-tight text-white">
                  {activeShipment?.lot_id || "Select Lot"}
                </span>
                {comparison && <VerdictPill verdict={comparison.on_result.gate_verdict} />}
              </div>
              <p className="mt-1 text-xs text-zinc-400">
                {activeShipment?.supplier} • {activeShipment?.part} ({activeShipment?.qty.toLocaleString()} units • ₹
                {activeShipment ? (activeShipment.total_inr / 100000).toFixed(1) : "0"}L)
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={loading || !activeShipment}
                onClick={() => activeShipment && void onRunCompare(activeShipment.report_id, false)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-white disabled:opacity-50"
              >
                <Play className="h-3 w-3" />
                {loading ? "Running..." : "Re-Evaluate"}
              </button>
              <button
                type="button"
                disabled={bandRunning || !activeShipment}
                onClick={() => void handleBandTrigger()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/[0.08] disabled:opacity-50"
              >
                <Bot className="h-3.5 w-3.5" />
                {bandRunning ? "Syncing..." : "Run Band Mesh"}
              </button>
            </div>
          </div>

          {comparison && (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/[0.07] pt-3 text-[11px]">
              <span className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#040406] px-2 py-0.5 font-mono text-zinc-300">
                <Lock className="h-3 w-3 text-emerald-400" />
                {comparison.input_hash.slice(0, 14)}…
              </span>
              <span className="rounded-md border border-white/[0.07] bg-[#040406] px-2 py-0.5 text-zinc-400">
                Routine: <strong className="text-emerald-300">PASS</strong>
              </span>
              <span className="rounded-md border border-white/[0.07] bg-[#040406] px-2 py-0.5 text-zinc-400">
                Extended:{" "}
                <strong
                  className={
                    comparison.shipment.extended_screen_status === "PASS" ? "text-emerald-300" : "text-amber-300"
                  }
                >
                  {comparison.shipment.extended_screen_status}
                </strong>
              </span>
              {comparison.flipped && (
                <span className="ml-auto rounded-md border border-white/15 bg-white/[0.07] px-2 py-0.5 font-mono font-medium text-white">
                  {comparison.off_result.verdict} → {comparison.on_result.gate_verdict}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Unified Split-Diff Counterfactual Spine */}
        {comparison && (
          <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#08080b]">
            <div className="grid grid-cols-1 divide-y divide-white/[0.07] md:grid-cols-2 md:divide-x md:divide-y-0">
              {/* Memory OFF Column */}
              <div className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                    Memory OFF
                  </span>
                  <VerdictPill verdict={comparison.off_result.verdict} />
                </div>
                <p className="mt-2.5 text-xs leading-relaxed text-zinc-400">
                  {comparison.off_result.reason}
                </p>
                <div className="mt-3 font-mono text-[10px] text-zinc-600">
                  {comparison.off_result.model_used}
                </div>
              </div>

              {/* Memory ON Column */}
              <div className="bg-white/[0.015] p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-300">
                    Memory ON
                  </span>
                  <VerdictPill verdict={comparison.on_result.gate_verdict} />
                </div>

                {comparison.on_result.memory_status !== "OK" && (
                  <div className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
                    {comparison.on_result.memory_status}: {comparison.on_result.memory_error}
                  </div>
                )}

                <p className="mt-2.5 text-xs leading-relaxed text-zinc-200">
                  {comparison.on_result.reason}
                </p>

                {comparison.on_result.hop_path.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center gap-1">
                    {comparison.on_result.hop_path.slice(0, 3).map((hop, idx) => (
                      <span
                        key={idx}
                        className="rounded border border-white/[0.07] bg-[#040406] px-1.5 py-0.5 text-[10px] text-zinc-400"
                      >
                        {hop.split(": ")[1] || hop}
                      </span>
                    ))}
                    <button
                      type="button"
                      onClick={() => onOpenGraph(comparison.shipment.supplier)}
                      className="ml-auto text-[11px] text-zinc-300 underline decoration-white/25 underline-offset-4 hover:text-white"
                    >
                      Graph →
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* SECOM SVG Z-Score Chart */}
        {comparison && (
          <SecomDriftChart
            secomRefId={comparison.secom_context.secom_ref_id}
            waferLabel={comparison.secom_context.wafer_label}
            rmsZ={comparison.secom_context.rms_zscore}
            maxAbsZ={comparison.secom_context.max_abs_zscore}
            driftLevel={comparison.secom_context.drift_level}
            anomalies={comparison.secom_context.anomalous_sensors}
            topReadings={comparison.secom_context.top_sensor_readings}
          />
        )}

        {/* Interactive 5-Agent Band Mesh Pipeline */}
        {comparison && (
          <div className="rounded-2xl border border-white/[0.08] bg-[#08080b] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-xs font-medium text-zinc-200">
                <Bot className="h-3.5 w-3.5 text-zinc-400" />
                5-Agent Band Mesh Pipeline
              </span>
              <span className="rounded-full border border-white/10 bg-[#040406] px-2 py-0.5 font-mono text-[10px] text-zinc-400">
                {comparison.band_trace?.band_status || health?.band.status}
              </span>
            </div>

            <div className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-1">
              {handoffs.map((step, i) => {
                const active = step.step === activeAgentStep;
                return (
                  <React.Fragment key={step.step}>
                    <button
                      type="button"
                      onClick={() => setActiveAgentStep(step.step)}
                      className={`shrink-0 rounded-lg border px-2.5 py-2 text-left transition ${
                        active
                          ? "border-white/30 bg-white/[0.08] text-white"
                          : "border-white/[0.07] bg-[#040406] text-zinc-400 hover:border-white/15"
                      }`}
                    >
                      <div className="text-[11px] font-medium">{step.agent}</div>
                      <div className="mt-0.5 font-mono text-[9px] text-zinc-500">{step.state}</div>
                    </button>
                    {i < handoffs.length - 1 && <span className="text-xs text-zinc-600">→</span>}
                  </React.Fragment>
                );
              })}
            </div>

            {selectedAgent && (
              <div className="mt-3 rounded-xl border border-white/[0.06] bg-[#040406] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-medium text-zinc-200">
                    {selectedAgent.agent} → <span className="font-mono text-zinc-400">{selectedAgent.target_mention}</span>
                  </span>
                  <span className="font-mono text-[10px] text-zinc-500">Handoff {selectedAgent.step}/5</span>
                </div>
                <pre className="mt-2 max-h-28 overflow-auto font-mono text-[10px] text-zinc-400">
                  {JSON.stringify(selectedAgent.payload, null, 2)}
                </pre>
              </div>
            )}
          </div>
        )}
      </section>

      {/* PANE 3: Right Inspector Drawer */}
      <aside className="flex flex-col overflow-hidden rounded-2xl border border-white/[0.07] bg-[#08080b] xl:col-span-4 xl:h-[calc(100vh-7.5rem)]">
        <div className="flex items-center gap-1 border-b border-white/[0.07] bg-[#0a0a0e] p-2">
          {(
            [
              ["evidence", "Audit Trail"],
              ["actions", "Disposition & RL"],
              ["json", "Raw JSON"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setInspectorTab(id)}
              className={`flex-1 rounded-lg py-1.5 text-xs font-medium transition ${
                inspectorTab === id
                  ? "bg-white/[0.09] text-white"
                  : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {!comparison && <div className="text-xs text-zinc-500">Select a shipment lot to inspect.</div>}

          {comparison && inspectorTab === "evidence" && (
            <div className="space-y-4">
              {comparison.on_result.redactions.length > 0 && (
                <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.04] p-3">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-300">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Memory Defense Redactions ({comparison.on_result.redactions.length})
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {comparison.on_result.redactions.map((r, i) => (
                      <span
                        key={i}
                        className="rounded border border-emerald-500/30 bg-black/40 px-2 py-0.5 font-mono text-[10px] text-emerald-200"
                      >
                        {r.masked}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="relative space-y-3 pl-4 before:absolute before:inset-y-1 before:left-1.5 before:w-px before:bg-white/[0.08]">
                {comparison.on_result.evidence.map((ev, idx) => {
                  const isSuperseded = ev.status === "SUPERSEDED" || ev.status === "EXPIRED";
                  const dotColor = isSuperseded
                    ? "bg-zinc-600"
                    : ev.kind === "SCAR"
                    ? "bg-rose-400"
                    : ev.kind === "POLICY_ACTIVE"
                    ? "bg-amber-400"
                    : "bg-zinc-300";
                  return (
                    <div key={`${ev.id}-${idx}`} className="relative">
                      <span className={`absolute -left-[13px] top-1.5 h-2 w-2 rounded-full ${dotColor}`} />
                      <div
                        className={`rounded-xl border p-3 text-xs ${
                          isSuperseded
                            ? "border-white/[0.04] bg-[#040406] opacity-55"
                            : "border-white/[0.07] bg-[#050508]"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className={`font-medium ${isSuperseded ? "line-through text-zinc-500" : "text-zinc-100"}`}>
                            {ev.title}
                          </span>
                          <span className="shrink-0 rounded border border-white/[0.07] bg-white/[0.03] px-1.5 py-0.5 font-mono text-[9px] text-zinc-400">
                            {ev.status}
                          </span>
                        </div>
                        <p className={`mt-1 text-[11px] leading-relaxed text-zinc-400 ${isSuperseded ? "line-through" : ""}`}>
                          {ev.detail}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {comparison && inspectorTab === "actions" && (
            <div className="space-y-5">
              {/* Human Authority */}
              <div className="rounded-xl border border-white/[0.08] bg-[#050508] p-4">
                <h4 className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
                  <UserCheck className="h-3.5 w-3.5 text-zinc-300" />
                  Human Quality Sign-Off
                </h4>
                <p className="mt-1 text-[11px] text-zinc-500">
                  Final lot release or quarantine requires human reviewer sign-off.
                </p>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => void handleHumanDecision("HOLD")}
                    className="rounded-lg border border-rose-500/30 bg-rose-500/10 py-2 text-[11px] font-medium text-rose-200 transition hover:bg-rose-500/20"
                  >
                    HOLD
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleHumanDecision("REVIEW")}
                    className="rounded-lg border border-amber-500/30 bg-amber-500/10 py-2 text-[11px] font-medium text-amber-200 transition hover:bg-amber-500/20"
                  >
                    REVIEW
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleHumanDecision("RELEASE")}
                    className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 py-2 text-[11px] font-medium text-emerald-200 transition hover:bg-emerald-500/20"
                  >
                    RELEASE
                  </button>
                </div>
                {humanSignoff && (
                  <div className="mt-2.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-200">
                    {humanSignoff}
                  </div>
                )}
              </div>

              {/* Contextual Bandit Controls */}
              <div className="rounded-xl border border-white/[0.08] bg-[#050508] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
                    <Sparkles className="h-3.5 w-3.5 text-zinc-300" />
                    Strategy Confidence (RL)
                  </h4>
                  <span className="rounded border border-white/10 bg-white/[0.03] px-1.5 py-0.5 text-[9px] text-zinc-400">
                    SANDBOX
                  </span>
                </div>
                <div className="mt-3 space-y-2.5">
                  {comparison.on_result.strategies.slice(0, 4).map((st) => (
                    <div key={st.strategy_id} className="rounded-lg border border-white/[0.06] bg-[#08080b] p-2.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-zinc-200">{st.display_name}</span>
                        <span className="font-mono text-[11px] text-zinc-300">{st.q_score.toFixed(3)}</span>
                      </div>
                      <div className="mt-2 flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleQuickSimReward(st.strategy_id, 1)}
                          className="flex-1 rounded border border-emerald-500/25 bg-emerald-500/10 py-1 text-[10px] font-medium text-emerald-300 hover:bg-emerald-500/20"
                        >
                          +1 Verified
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleQuickSimReward(st.strategy_id, -1)}
                          className="flex-1 rounded border border-rose-500/25 bg-rose-500/10 py-1 text-[10px] font-medium text-rose-300 hover:bg-rose-500/20"
                        >
                          -1 Failed
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                {feedbackBanner && (
                  <div className="mt-3 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 font-mono text-[10px] text-zinc-200">
                    {feedbackBanner}
                  </div>
                )}
              </div>
            </div>
          )}

          {comparison && inspectorTab === "json" && (
            <div className="space-y-3">
              <div>
                <div className="mb-1 font-mono text-[10px] uppercase text-zinc-500">Memory OFF Output</div>
                <pre className="overflow-auto rounded-xl border border-white/[0.06] bg-[#040406] p-3 font-mono text-[10px] text-zinc-400">
                  {JSON.stringify(comparison.off_result.raw_json, null, 2)}
                </pre>
              </div>
              <div>
                <div className="mb-1 font-mono text-[10px] uppercase text-zinc-500">Memory ON Output</div>
                <pre className="overflow-auto rounded-xl border border-white/[0.06] bg-[#040406] p-3 font-mono text-[10px] text-zinc-300">
                  {JSON.stringify(comparison.on_result.raw_json, null, 2)}
                </pre>
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
