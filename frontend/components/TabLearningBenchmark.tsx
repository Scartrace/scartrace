"use client";

import React, { useEffect, useState } from "react";
import { Award, BarChart3, RefreshCw, TrendingUp } from "lucide-react";
import type { BenchmarkResponse, Strategy } from "@/lib/types";
import { api } from "@/lib/api";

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
        `[SIMULATED] ${strategyId}: Q mutated ${res.q_before.toFixed(3)} → ${res.q_after.toFixed(
          3
        )} (${res.retain_status})`
      );
      await loadAll();
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Failed to submit feedback");
    }
  };

  return (
    <div className="space-y-5">
      {/* Contextual Bandit Q-Score Leaderboard */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0b0b0e] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <TrendingUp className="h-4 w-4 text-zinc-300" />
              Contextual Bandit Strategy Rankings (α = 0.25)
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              Q_new = Q_old + 0.25 × (R − Q_old). Strategies below −0.25 are suppressed; mandatory policy gates are never bypassed.
            </p>
          </div>
          <span className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-[10px] font-medium uppercase tracking-wider text-zinc-400">
            Sandbox Verification Controls
          </span>
        </div>

        {toast && (
          <div className="mt-3 rounded-lg border border-white/15 bg-white/[0.05] px-3 py-2 font-mono text-xs text-zinc-200">
            {toast}
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {strategies.map((st) => (
            <div
              key={st.strategy_id}
              className={`rounded-xl border p-4 transition ${
                st.suppressed
                  ? "border-rose-500/20 bg-rose-500/[0.03] opacity-70"
                  : "border-white/[0.07] bg-[#060608] hover:border-white/15"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-medium text-zinc-100">{st.display_name}</div>
                  <div className="font-mono text-[11px] text-zinc-500">{st.strategy_id}</div>
                </div>
                <span
                  className={`rounded border px-2 py-0.5 font-mono text-xs font-semibold ${
                    st.suppressed
                      ? "border-rose-500/30 bg-rose-500/10 text-rose-300"
                      : st.q_score > 0
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                      : "border-white/10 bg-white/[0.04] text-zinc-300"
                  }`}
                >
                  Q = {st.q_score.toFixed(3)}
                </span>
              </div>
              <p className="mt-2 text-xs text-zinc-400">{st.description}</p>
              <div className="mt-3 flex items-center justify-between text-[11px] text-zinc-500">
                <span>{st.update_count} verified updates</span>
                {st.suppressed && <span className="font-medium text-rose-300">SUPPRESSED (&lt; -0.25)</span>}
              </div>
              <div className="mt-3 flex gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => void submitSim(st.strategy_id, 1)}
                  className="flex-1 rounded-lg border border-emerald-500/25 bg-emerald-500/10 py-1.5 text-[11px] font-medium text-emerald-300 transition hover:bg-emerald-500/20"
                >
                  +1 Verified
                </button>
                <button
                  type="button"
                  onClick={() => void submitSim(st.strategy_id, 0)}
                  className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] text-zinc-300 transition hover:bg-white/[0.07]"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={() => void submitSim(st.strategy_id, -1)}
                  className="flex-1 rounded-lg border border-rose-500/25 bg-rose-500/10 py-1.5 text-[11px] font-medium text-rose-300 transition hover:bg-rose-500/20"
                >
                  -1 Failed
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Recent Feedback Ledger */}
        <div className="mt-5 border-t border-white/[0.07] pt-4">
          <div className="text-xs font-medium text-zinc-400">Recent Feedback Ledger</div>
          <div className="mt-2 grid grid-cols-1 gap-1.5 md:grid-cols-2">
            {recentFeedback.slice(0, 6).map((ev) => (
              <div
                key={ev.event_id}
                className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#060608] px-3 py-1.5 font-mono text-[11px] text-zinc-300"
              >
                <span>
                  {ev.strategy_id} ({ev.reward >= 0 ? `+${ev.reward}` : ev.reward})
                </span>
                <span className="text-zinc-400">
                  {ev.q_before.toFixed(3)} → {ev.q_after.toFixed(3)} {ev.simulated ? "[SIM]" : "[LIVE]"}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 25-Case Counterfactual Calibration Telemetry */}
      {benchmark && (
        <div className="rounded-xl border border-white/[0.08] bg-[#0b0b0e] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <BarChart3 className="h-4 w-4 text-zinc-300" />
                Counterfactual Calibration Telemetry ({benchmark.total_cases} Lots)
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Evaluates trap/escalation detection, policy overrides, and clean baseline precision.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadAll()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-zinc-200 transition hover:bg-white/[0.08]"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Re-run Calibration
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-lg border border-white/[0.07] bg-[#060608] p-3.5">
              <div className="text-[11px] text-zinc-500">Accuracy</div>
              <div className="mt-1 flex items-center gap-1.5 text-lg font-semibold text-emerald-300">
                <Award className="h-4 w-4" />
                {benchmark.exact_matches}/{benchmark.total_cases}
              </div>
            </div>
            <div className="rounded-lg border border-white/[0.07] bg-[#060608] p-3.5">
              <div className="text-[11px] text-zinc-500">Precision</div>
              <div className="mt-1 text-lg font-semibold text-zinc-100">{(benchmark.precision * 100).toFixed(0)}%</div>
            </div>
            <div className="rounded-lg border border-white/[0.07] bg-[#060608] p-3.5">
              <div className="text-[11px] text-zinc-500">Recall</div>
              <div className="mt-1 text-lg font-semibold text-zinc-100">{(benchmark.recall * 100).toFixed(0)}%</div>
            </div>
            <div className="rounded-lg border border-white/[0.07] bg-[#060608] p-3.5">
              <div className="text-[11px] text-zinc-500">OFF → ON Flip Rate</div>
              <div className="mt-1 text-lg font-semibold text-amber-300">
                {benchmark.flip_count}/{benchmark.total_cases} ({(benchmark.flip_rate * 100).toFixed(0)}%)
              </div>
            </div>
            <div className="rounded-lg border border-white/[0.07] bg-[#060608] p-3.5">
              <div className="text-[11px] text-zinc-500">Clean Baselines</div>
              <div className="mt-1 text-lg font-semibold text-emerald-300">
                {benchmark.negative_controls_passed}/{benchmark.negative_controls_total} PASS
              </div>
            </div>
          </div>

          <div className="mt-4 max-h-80 overflow-auto rounded-lg border border-white/[0.07]">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[#060608] text-[10px] uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-3 py-2.5">Lot ID</th>
                  <th className="px-3 py-2.5">Supplier</th>
                  <th className="px-3 py-2.5">Category</th>
                  <th className="px-3 py-2.5">SECOM |Z|</th>
                  <th className="px-3 py-2.5">Memory OFF</th>
                  <th className="px-3 py-2.5">Memory ON</th>
                  <th className="px-3 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] bg-[#0b0b0e]">
                {benchmark.cases.map((c) => (
                  <tr key={c.report_id} className="transition hover:bg-white/[0.02]">
                    <td className="px-3 py-2 font-mono text-zinc-200">{c.lot_id}</td>
                    <td className="px-3 py-2 text-zinc-300">{c.supplier}</td>
                    <td className="px-3 py-2 text-zinc-500">{c.scenario_type}</td>
                    <td className="px-3 py-2 font-mono text-zinc-400">{c.secom_max_z}</td>
                    <td className="px-3 py-2 font-mono text-emerald-300">{c.off_verdict}</td>
                    <td
                      className={`px-3 py-2 font-mono font-medium ${
                        c.on_verdict === "HOLD"
                          ? "text-rose-300"
                          : c.on_verdict === "REVIEW"
                          ? "text-amber-300"
                          : "text-emerald-300"
                      }`}
                    >
                      {c.on_verdict}
                    </td>
                    <td className="px-3 py-2 text-emerald-300">{c.matched ? "PASS" : "FAIL"}</td>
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
