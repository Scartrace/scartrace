"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, RefreshCw, ThumbsDown, ThumbsUp } from "lucide-react";
import type { BenchmarkResponse, Strategy } from "@/lib/types";
import { api } from "@/lib/api";

export default function TabLearningBenchmark({ activeDecisionId }: { activeDecisionId?: string }) {
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [benchmark, setBenchmark] = useState<BenchmarkResponse | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadAll = async () => {
    const [sRes, bRes] = await Promise.all([api.getStrategies(), api.getBenchmark()]);
    setStrategies(sRes.strategies);
    setBenchmark(bRes);
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const submitVote = async (strategyId: string, reward: 1 | -1) => {
    setToast(null);
    try {
      const res = await api.submitFeedback({
        decision_id: activeDecisionId || "DEC-QA-BENCH",
        event_id: `EVT-UI-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        strategy_id: strategyId,
        reward,
        rationale: reward === 1 ? "Marked helpful" : "Marked unhelpful",
        simulated: true,
      });
      setToast(
        `${strategyId.replaceAll("_", " ")}: score updated ${res.q_before.toFixed(2)} → ${res.q_after.toFixed(2)}`
      );
      await loadAll();
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Could not save rating");
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Simple Accuracy Summary */}
      {benchmark && (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="scar-card portfolio-reactive p-5">
            <div className="text-xs text-zinc-400">Overall Accuracy</div>
            <div className="mt-1.5 flex items-center gap-2 text-2xl font-semibold text-[#aef6cf]">
              <CheckCircle2 className="h-5 w-5" />
              {benchmark.exact_matches} / {benchmark.total_cases} Correct
            </div>
            <div className="mt-1 text-[11px] text-zinc-500">Matched verified engineering decisions</div>
          </div>
          <div className="scar-card portfolio-reactive p-5">
            <div className="text-xs text-zinc-400">Bad Lots Caught</div>
            <div className="mt-1.5 text-2xl font-semibold text-white">
              {benchmark.flip_count} Caught ({(benchmark.recall * 100).toFixed(0)}%)
            </div>
            <div className="mt-1 text-[11px] text-zinc-500">Flagged risky lots other checks missed</div>
          </div>
          <div className="scar-card portfolio-reactive p-5">
            <div className="text-xs text-zinc-400">Good Lots Approved</div>
            <div className="mt-1.5 text-2xl font-semibold text-[#aef6cf]">
              {benchmark.negative_controls_passed} / {benchmark.negative_controls_total} Clean
            </div>
            <div className="mt-1 text-[11px] text-zinc-500">Zero false alarms on healthy suppliers</div>
          </div>
        </section>
      )}

      {/* 2. Follow-Up Strategy Ratings */}
      <section className="scar-card portfolio-reactive p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-medium text-white">Most Helpful Follow-Up Checks</h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              ScarTrace learns from your team&apos;s feedback which extra tests save time and catch real defects.
            </p>
          </div>
        </div>

        {toast && (
          <div className="mt-3 rounded-xl border border-[#aef6cf]/25 bg-[#aef6cf]/10 px-3 py-2 text-xs text-[#aef6cf]">
            {toast}
          </div>
        )}

        <div className="mt-4 space-y-2.5">
          {strategies.map((st) => {
            const pct = Math.max(4, Math.min(100, ((st.q_score + 1) / 2) * 100));
            return (
              <div
                key={st.strategy_id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-black/45 p-4"
              >
                <div className="min-w-[220px] flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-white">{st.display_name}</span>
                    {st.suppressed && (
                      <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[10px] font-medium text-rose-300">
                        Low Rating (Hidden)
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-zinc-400">{st.description}</p>
                  <div className="mt-2.5 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      style={{ width: `${pct}%` }}
                      className={`h-full rounded-full ${
                        st.suppressed ? "bg-rose-400/70" : st.q_score > 0 ? "bg-[#aef6cf]" : "bg-zinc-400"
                      }`}
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-zinc-300">Rating: {st.q_score.toFixed(2)}</span>
                  <button
                    type="button"
                    onClick={() => void submitVote(st.strategy_id, 1)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-xs text-zinc-200 hover:border-white/35"
                  >
                    <ThumbsUp className="h-3 w-3" /> +1
                  </button>
                  <button
                    type="button"
                    onClick={() => void submitVote(st.strategy_id, -1)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-xs text-zinc-200 hover:border-white/35"
                  >
                    <ThumbsDown className="h-3 w-3" /> -1
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. All 25 Shipments Results Table */}
      {benchmark && (
        <section className="scar-card portfolio-reactive p-6 sm:p-8">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-medium text-white">All 25 Test Shipments</h2>
            <button
              type="button"
              onClick={() => void loadAll()}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-3.5 py-1.5 text-xs text-zinc-200 hover:border-white/35"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Re-check All
            </button>
          </div>
          <div className="mt-4 max-h-80 overflow-auto rounded-xl border border-white/[0.08]">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[#0b0d0c] text-[11px] text-zinc-400">
                <tr>
                  <th className="px-4 py-2.5">Lot ID</th>
                  <th className="px-4 py-2.5">Supplier</th>
                  <th className="px-4 py-2.5">Without Memory</th>
                  <th className="px-4 py-2.5">With ScarTrace</th>
                  <th className="px-4 py-2.5">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] bg-black/40">
                {benchmark.cases.map((c) => (
                  <tr key={c.report_id}>
                    <td className="px-4 py-2.5 font-mono text-zinc-200">{c.lot_id}</td>
                    <td className="px-4 py-2.5 text-zinc-300">{c.supplier}</td>
                    <td className="px-4 py-2.5 text-[#aef6cf]">{c.off_verdict}</td>
                    <td
                      className={`px-4 py-2.5 font-medium ${
                        c.on_verdict === "HOLD"
                          ? "text-rose-300"
                          : c.on_verdict === "REVIEW"
                          ? "text-amber-300"
                          : "text-[#aef6cf]"
                      }`}
                    >
                      {c.on_verdict}
                    </td>
                    <td className="px-4 py-2.5 text-[#aef6cf]">{c.matched ? "Passed" : "Needs Fix"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
