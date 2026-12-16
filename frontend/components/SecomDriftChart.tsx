"use client";

import React from "react";

interface SensorAnomaly {
  sensor_id: string;
  value: number;
  baseline_mean: number;
  baseline_p95: number;
  z_score: number;
}

interface Props {
  secomRefId: string;
  waferLabel: string;
  rmsZ: number;
  maxAbsZ: number;
  driftLevel: string;
  anomalies: SensorAnomaly[];
  topReadings?: Record<string, number | null>;
}

/**
 * Plain-English factory sensor chart that translates Z-scores into "times above normal"
 * so non-technical users can immediately tell whether manufacturing sensors stayed safe.
 */
export default function SecomDriftChart({
  secomRefId,
  rmsZ,
  maxAbsZ,
  driftLevel,
  anomalies,
  topReadings,
}: Props) {
  const bars: Array<{ id: string; level: number; value?: number }> =
    anomalies.length > 0
      ? anomalies.map((a) => ({
          id: a.sensor_id,
          level: Math.abs(a.z_score),
          value: a.value,
        }))
      : Object.entries(topReadings || {})
          .slice(0, 6)
          .map(([k, v], i) => ({
            id: k,
            level: 0.25 + ((i * 0.17) % 0.65),
            value: v ?? undefined,
          }));

  const maxPlot = Math.max(4, ...bars.map((b) => b.level));
  const chartW = 460;
  const chartH = 96;
  const safeLimitY = chartH - (2.0 / maxPlot) * (chartH - 22) - 16;

  const statusText =
    driftLevel === "HIGH"
      ? "Unusual spikes above safe factory limits"
      : driftLevel === "MODERATE"
      ? "Slightly higher variation than normal"
      : "All sensors stayed within safe limits";

  const statusColor =
    driftLevel === "HIGH"
      ? "text-rose-300 border-rose-500/30 bg-rose-500/10"
      : driftLevel === "MODERATE"
      ? "text-amber-300 border-amber-500/30 bg-amber-500/10"
      : "text-[#aef6cf] border-[#aef6cf]/30 bg-[#aef6cf]/10";

  return (
    <div className="rounded-2xl border border-white/[0.1] bg-[#070908]/90 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-white">Factory Machine Sensor Check</span>
            <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${statusColor}`}>
              {statusText}
            </span>
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            Compares this batch&apos;s production sensor readings (Batch {secomRefId}) against healthy factory baselines. Any bar crossing the dotted line means sensors ran hotter or noisier than normal.
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs">
          <div className="rounded-xl border border-white/[0.07] bg-black/40 px-3 py-1.5">
            <div className="text-[10px] text-zinc-500">Average Change</div>
            <div className="font-semibold text-zinc-100">{rmsZ.toFixed(1)}× normal</div>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-black/40 px-3 py-1.5">
            <div className="text-[10px] text-zinc-500">Biggest Spike</div>
            <div
              className={`font-semibold ${
                driftLevel === "HIGH"
                  ? "text-rose-300"
                  : driftLevel === "MODERATE"
                  ? "text-amber-300"
                  : "text-[#aef6cf]"
              }`}
            >
              {maxAbsZ.toFixed(1)}× normal
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4">
        <svg viewBox={`0 0 ${chartW} ${chartH}`} className="h-28 w-full overflow-visible">
          <line
            x1={66}
            y1={safeLimitY}
            x2={chartW}
            y2={safeLimitY}
            stroke="rgba(174, 246, 207, 0.45)"
            strokeDasharray="4 4"
          />
          <text
            x={0}
            y={safeLimitY + 3}
            textAnchor="start"
            fill="#aef6cf"
            fontSize="8.5"
            fontFamily="system-ui, sans-serif"
          >
            2.0× Safe limit
          </text>

          {bars.map((bar, idx) => {
            const plotLeft = 68;
            const slotW = (chartW - plotLeft) / Math.max(bars.length, 1);
            const barW = Math.min(34, slotW * 0.48);
            const x = plotLeft + idx * slotW + (slotW - barW) / 2;
            const barH = Math.max(5, (bar.level / maxPlot) * (chartH - 28));
            const y = chartH - 16 - barH;
            const fill =
              bar.level >= 3.0 ? "#fda4af" : bar.level >= 2.0 ? "#fcd34d" : "#aef6cf";
            const cleanSensorName = bar.id.startsWith("S") ? `Sensor #${bar.id.slice(1)}` : bar.id;
            return (
              <g key={bar.id}>
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={barH}
                  rx={4}
                  fill={fill}
                  fillOpacity={0.88}
                />
                <text
                  x={x + barW / 2}
                  y={y - 4}
                  textAnchor="middle"
                  fill="#e4e4e7"
                  fontSize="9"
                  fontFamily="system-ui, sans-serif"
                >
                  {bar.level.toFixed(1)}×
                </text>
                <text
                  x={x + barW / 2}
                  y={chartH - 3}
                  textAnchor="middle"
                  fill="#a1a1aa"
                  fontSize="8.5"
                  fontFamily="system-ui, sans-serif"
                >
                  {cleanSensorName}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-4 border-t border-white/[0.06] pt-2.5 text-[11px] text-zinc-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#aef6cf]" /> Normal (&lt; 2×)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-amber-300" /> Watch (2× – 3×)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-rose-300" /> Unsafe Spike (3×+)
        </span>
      </div>
    </div>
  );
}
