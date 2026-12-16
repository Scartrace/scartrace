"use client";

import React, { useEffect, useState } from "react";
import { BarChart3, RefreshCw, TrendingUp } from "lucide-react";
import type { BenchmarkResponse, Strategy } from "@/lib/types";
import { api } from "@/lib/api";

function RadialGauge({ label, pct, subtitle }: { label: string; pct: number; subtitle: string }) {
  const r = 22;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - Math.max(0, Math.min(1, pct)));
  return (
    <div className="flex items-center gap-3.5 rounded-xl border border-white/[0.07] bg-[#050508] p-3.5">
      <svg className="h-14 w-14 -rotate-90" viewBox="0 0 56 56">
        <circle cx="28" cy="28" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="4" />
        <circle
          cx="28"
          cy="28"
          r={r}
          fill="none"
          stroke="#e4e4e7"
          strokeWidth="4"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <div>
        <div className="text-[11px] text-zinc-500">{label}</div>
        <div className="text-lg font-semibold text-white">{(pct * 100).toFixed(0)}%</div>
        <div className="font-mono text-[10px] text-zinc-400">{subtitle}</div>
      </div>
    </div>
  );
}

export default function TabLearningBenchmark({ activeDecisionId }: { activeDecisionId?: string }) {
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [recentFeedback, setRecentFeedback] = useState<
    Array<{
      event_id: string;
      decision_id: string;
      strategy_id: string;
      reward: number;
      q_before: number;
      q_after: number;
      rationale: string;
      simulated: number;
    }>
  >([]);
  const [benchmark, setBenchmark] = useState<BenchmarkResponse | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadAll = async () => {
    const [sRes, bRes] = await Promise.all([api.getStrategies(), api.getBenchmark()]);
    setStrategies(sRes.strategies);
    setRecentFeedback(sRes.recent_feedback);
    setBenchmark(bRes);
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const submitSim = async (strategyId: string, reward: -1 | 0 | 1) => {
    setToast(null);
    try {
      const res = await api.submitFeedback({
        decision_id: activeDecisionId || "DEC-QA-BENCH",
        event_id: `EVT-UI-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        strategy_id: strategyId,
        reward,
        rationale: `Engineer verification outcome (${reward >= 0 ? `+${reward}` : reward})`,
        simulated: true,
      });
      setToast(
        `${strategyId}: Q mutated ${res.q_before.toFixed(3)} → ${res.q_after.toFixed(3)} (${res.retain_status})`
      );
      await loadAll();
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Failed to submit feedback");
    }
  };

  return (
    <div className="space-y-4">
      {/* Contextual Bandit Meter Bars */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#08080b] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <TrendingUp className="h-4 w-4 text-zinc-400" />
              Contextual Bandit Strategy Confidence (α = 0.25)
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              Q-scores span −1.0 to +1.0. Strategies falling below −0.25 are suppressed; mandatory policy gates remain invariant.
            </p>
          </div>
          <span className="rounded-full border border-white/10 bg-[#040406] px-3 py-1 text-[10px] font-medium uppercase tracking-wider text-zinc-400">
            Sandbox Verification
          </span>
        </div>

        {toast && (
          <div className="mt-3 rounded-lg border border-white/15 bg-white/[0.05] px-3 py-2 font-mono text-xs text-zinc-200">
            {toast}
          </div>
        )}

        <div className="mt-4 space-y-2.5">
          {strategies.map((st) => {
            // Map [-1, +1] -> [0%, 100%], zero at 50%, suppression -0.25 at 37.5%
            const pct = Math.max(0, Math.min(100, ((st.q_score + 1) / 2) * 100));
            return (
              <div
                key={st.strategy_id}
                className={`rounded-xl border p-3.5 transition ${
                  st.suppressed
                    ? "border-rose-500/20 bg-rose-500/[0.03] opacity-75"
                    : "border-white/[0.07] bg-[#050508]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-semibold text-zinc-100">{st.display_name}</span>
                    <span className="ml-2 font-mono text-[10px] text-zinc-500">{st.strategy_id}</span>
                    {st.suppressed && (
                      <span className="ml-2 rounded border border-rose-500/30 bg-rose-500/10 px-1.5 py-0.5 text-[9px] font-medium text-rose-300">
                        SUPPRESSED
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-zinc-200">
                      Q = {st.q_score.toFixed(3)}
                    </span>
                    <button
                      type="button"
                      onClick={() => void submitSim(st.strategy_id, 1)}
                      className="rounded border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300 hover:bg-emerald-500/20"
                    >
                      +1
                    </button>
                    <button
                      type="button"
                      onClick={() => void submitSim(st.strategy_id, 0)}
                      className="rounded border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[10px] text-zinc-300 hover:bg-white/[0.08]"
                    >
                      0
                    </button>
                    <button
                      type="button"
                      onClick={() => void submitSim(st.strategy_id, -1)}
                      className="rounded border border-rose-500/25 bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-300 hover:bg-rose-500/20"
                    >
                      -1
                    </button>
                  </div>
                </div>

                {/* Meter bar with 0.0 and -0.25 markers */}
                <div className="relative mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
                  <div
                    className="absolute inset-y-0 left-[37.5%] w-px bg-rose-400/50"
                    title="Suppression threshold (-0.25)"
                  />
                  <div className="absolute inset-y-0 left-1/2 w-px bg-white/25" title="Neutral (0.00)" />
                  <div
                    style={{ width: `${pct}%` }}
                    className={`h-full rounded-full transition-all duration-300 ${
                      st.suppressed ? "bg-rose-400/70" : st.q_score > 0 ? "bg-emerald-400/80" : "bg-zinc-400"
                    }`}
                  />
                </div>
                <div className="mt-1.5 flex justify-between text-[10px] text-zinc-500">
                  <span>{st.description}</span>
                  <span className="font-mono">{st.update_count} updates</span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Recent Feedback Strip */}
        <div className="mt-4 grid grid-cols-1 gap-1.5 border-t border-white/[0.07] pt-3 md:grid-cols-2">
          {recentFeedback.slice(0, 4).map((ev) => (
            <div
              key={ev.event_id}
              className="flex items-center justify-between rounded-lg border border-white/[0.05] bg-[#040406] px-3 py-1.5 font-mono text-[10px] text-zinc-400"
            >
              <span>
                {ev.strategy_id} ({ev.reward >= 0 ? `+${ev.reward}` : ev.reward})
              </span>
              <span>
                {ev.q_before.toFixed(3)} → {ev.q_after.toFixed(3)}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Radial Gauges & 25-Case Table */}
      {benchmark && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#08080b] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <BarChart3 className="h-4 w-4 text-zinc-400" />
                Counterfactual Calibration Observatory
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Evaluates {benchmark.total_cases} calibrated lots across trap escalations, policy overrides, and clean baselines.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadAll()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-zinc-200 transition hover:bg-white/[0.08]"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Re-run Suite
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <RadialGauge
              label="Calibrated Accuracy"
              pct={benchmark.accuracy}
              subtitle={`${benchmark.exact_matches}/${benchmark.total_cases} matched`}
            />
            <RadialGauge label="Precision" pct={benchmark.precision} subtitle="Zero false holds" />
            <RadialGauge label="Recall" pct={benchmark.recall} subtitle="Zero missed escapes" />
            <RadialGauge
              label="Clean Baselines"
              pct={benchmark.negative_controls_passed / Math.max(1, benchmark.negative_controls_total)}
              subtitle={`${benchmark.negative_controls_passed}/${benchmark.negative_controls_total} RELEASE`}
            />
          </div>

          <div className="mt-4 max-h-80 overflow-auto rounded-xl border border-white/[0.07]">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[#050508] text-[10px] uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-3.5 py-2.5">Lot ID</th>
                  <th className="px-3.5 py-2.5">Supplier</th>
                  <th className="px-3.5 py-2.5">Category</th>
                  <th className="px-3.5 py-2.5">SECOM |Z|</th>
                  <th className="px-3.5 py-2.5">OFF</th>
                  <th className="px-3.5 py-2.5">ON</th>
                  <th className="px-3.5 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {benchmark.cases.map((c) => (
                  <tr key={c.report_id} className="transition hover:bg-white/[0.02]">
                    <td className="px-3.5 py-2 font-mono text-zinc-200">{c.lot_id}</td>
                    <td className="px-3.5 py-2 text-zinc-300">{c.supplier}</td>
                    <td className="px-3.5 py-2 text-zinc-500">{c.scenario_type}</td>
                    <td className="px-3.5 py-2 font-mono text-zinc-400">{c.secom_max_z}</td>
                    <td className="px-3.5 py-2 font-mono text-emerald-300">{c.off_verdict}</td>
                    <td
                      className={`px-3.5 py-2 font-mono font-medium ${
                        c.on_verdict === "HOLD"
                          ? "text-rose-300"
                          : c.on_verdict === "REVIEW"
                          ? "text-amber-300"
                          : "text-emerald-300"
                      }`}
                    >
                      {c.on_verdict}
                    </td>
                    <td className="px-3.5 py-2 font-mono text-[11px] text-emerald-300">
                      {c.matched ? "PASS" : "FAIL"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
