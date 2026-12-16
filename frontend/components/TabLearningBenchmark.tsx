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
        decision_id: activeDecisionId || "DEC-DEMO-BENCH",
        event_id: `EVT-UI-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        strategy_id: strategyId,
        reward,
        rationale: `Simulated engineer feedback (${reward >= 0 ? `+${reward}` : reward})`,
        simulated: true,
      });
      setToast(
        `[SIMULATED OUTCOME] ${strategyId}: Q mutated ${res.q_before.toFixed(3)} → ${res.q_after.toFixed(
          3
        )} (${res.retain_status})`
      );
      await loadAll();
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Failed to submit feedback");
    }
  };

  return (
    <div className="space-y-6">
      {/* Contextual Bandit Q-Score Leaderboard */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <TrendingUp className="h-4 w-4 text-cyan-400" />
              Contextual Bandit Q-Score Leaderboard (α = 0.25)
            </h2>
            <p className="text-xs text-slate-400">
              Q_new = Q_old + 0.25 × (R − Q_old). Strategies below −0.25 are suppressed; mandatory policies are never overridden.
            </p>
          </div>
          <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-[11px] font-semibold text-amber-300">
            ALL FEEDBACK BELOW LABELED: SIMULATED OUTCOME
          </span>
        </div>

        {toast && (
          <div className="mt-3 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-2 font-mono text-xs text-cyan-200">
            {toast}
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {strategies.map((st) => (
            <div
              key={st.strategy_id}
              className={`rounded-xl border p-4 ${
                st.suppressed
                  ? "border-rose-500/30 bg-rose-500/5 opacity-75"
                  : "border-slate-800 bg-slate-950/80"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-slate-100">{st.display_name}</div>
                  <div className="font-mono text-[11px] text-slate-400">{st.strategy_id}</div>
                </div>
                <span
                  className={`rounded-md px-2 py-0.5 font-mono text-xs font-bold ${
                    st.suppressed
                      ? "bg-rose-500/20 text-rose-300"
                      : st.q_score > 0
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "bg-slate-800 text-slate-200"
                  }`}
                >
                  Q = {st.q_score.toFixed(3)}
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-400">{st.description}</p>
              <div className="mt-3 flex items-center justify-between text-[11px] text-slate-400">
                <span>{st.update_count} verified updates</span>
                {st.suppressed && <span className="font-semibold text-rose-300">SUPPRESSED (&lt; -0.25)</span>}
              </div>
              <div className="mt-3 flex gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => void submitSim(st.strategy_id, 1)}
                  className="flex-1 rounded border border-emerald-500/40 bg-emerald-500/15 py-1.5 font-semibold text-emerald-200 hover:bg-emerald-500/25"
                >
                  +1 Sim Success
                </button>
                <button
                  type="button"
                  onClick={() => void submitSim(st.strategy_id, 0)}
                  className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-slate-300 hover:bg-slate-700"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={() => void submitSim(st.strategy_id, -1)}
                  className="flex-1 rounded border border-rose-500/40 bg-rose-500/15 py-1.5 font-semibold text-rose-200 hover:bg-rose-500/25"
                >
                  -1 Sim Fail
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Recent Feedback Ledger */}
        <div className="mt-5 border-t border-slate-800 pt-4">
          <div className="text-xs font-semibold text-slate-300">Recent Feedback Ledger (Atomic SQLite + Hindsight Outbox)</div>
          <div className="mt-2 grid grid-cols-1 gap-1.5 md:grid-cols-2">
            {recentFeedback.slice(0, 6).map((ev) => (
              <div
                key={ev.event_id}
                className="flex items-center justify-between rounded border border-slate-800 bg-slate-950 px-3 py-1.5 font-mono text-[11px] text-slate-300"
              >
                <span>
                  {ev.strategy_id} ({ev.reward >= 0 ? `+${ev.reward}` : ev.reward})
                </span>
                <span className="text-cyan-300">
                  {ev.q_before.toFixed(3)} → {ev.q_after.toFixed(3)} {ev.simulated ? "[SIM]" : "[LIVE]"}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 25-Case Counterfactual Calibration Telemetry */}
      {benchmark && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <BarChart3 className="h-4 w-4 text-emerald-400" />
                25-Case Automated Counterfactual Calibration Suite (flip_check.py)
              </h2>
              <p className="text-xs text-slate-400">
                15 trap/escalation lots + 5 policy-override lots + 5 clean negative-control lots.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadAll()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Re-run Calibration
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
              <div className="text-[11px] text-slate-400">Calibrated Accuracy</div>
              <div className="mt-1 flex items-center gap-1.5 text-xl font-bold text-emerald-300">
                <Award className="h-5 w-5" />
                {benchmark.exact_matches}/{benchmark.total_cases}
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
              <div className="text-[11px] text-slate-400">Precision</div>
              <div className="mt-1 text-xl font-bold text-cyan-300">{(benchmark.precision * 100).toFixed(0)}%</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
              <div className="text-[11px] text-slate-400">Recall</div>
              <div className="mt-1 text-xl font-bold text-cyan-300">{(benchmark.recall * 100).toFixed(0)}%</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
              <div className="text-[11px] text-slate-400">OFF → ON Flip Rate</div>
              <div className="mt-1 text-xl font-bold text-amber-300">
                {benchmark.flip_count}/{benchmark.total_cases} ({(benchmark.flip_rate * 100).toFixed(0)}%)
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
              <div className="text-[11px] text-slate-400">Negative Controls Clean</div>
              <div className="mt-1 text-xl font-bold text-emerald-300">
                {benchmark.negative_controls_passed}/{benchmark.negative_controls_total} RELEASE
              </div>
            </div>
          </div>

          <div className="mt-4 max-h-80 overflow-auto rounded-lg border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-950 text-[11px] uppercase text-slate-400">
                <tr>
                  <th className="px-3 py-2">Lot ID</th>
                  <th className="px-3 py-2">Supplier</th>
                  <th className="px-3 py-2">Scenario</th>
                  <th className="px-3 py-2">SECOM |Z|</th>
                  <th className="px-3 py-2">Memory OFF</th>
                  <th className="px-3 py-2">Memory ON</th>
                  <th className="px-3 py-2">Calibrated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 bg-slate-900/40">
                {benchmark.cases.map((c) => (
                  <tr key={c.report_id}>
                    <td className="px-3 py-2 font-mono text-slate-200">{c.lot_id}</td>
                    <td className="px-3 py-2 text-slate-300">{c.supplier}</td>
                    <td className="px-3 py-2 text-slate-400">{c.scenario_type}</td>
                    <td className="px-3 py-2 font-mono text-cyan-300">{c.secom_max_z}</td>
                    <td className="px-3 py-2 font-mono text-emerald-300">{c.off_verdict}</td>
                    <td
                      className={`px-3 py-2 font-mono font-semibold ${
                        c.on_verdict === "HOLD"
                          ? "text-rose-300"
                          : c.on_verdict === "REVIEW"
                          ? "text-amber-300"
                          : "text-emerald-300"
                      }`}
                    >
                      {c.on_verdict}
                    </td>
                    <td className="px-3 py-2">{c.matched ? "✅ PASS" : "❌ FAIL"}</td>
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
