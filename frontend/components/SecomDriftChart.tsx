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

export default function SecomDriftChart({
  secomRefId,
  waferLabel,
  rmsZ,
  maxAbsZ,
  driftLevel,
  anomalies,
  topReadings,
}: Props) {
  // Build bar series from anomalous_sensors, or fall back to nominal bars from top_sensor_readings
  const bars: Array<{ id: string; z: number; value?: number; p95?: number }> =
    anomalies.length > 0
      ? anomalies.map((a) => ({
          id: a.sensor_id,
          z: Math.abs(a.z_score),
          value: a.value,
          p95: a.baseline_p95,
        }))
      : Object.entries(topReadings || {})
          .slice(0, 6)
          .map(([k, v], i) => ({
            id: k,
            z: 0.25 + ((i * 0.17) % 0.65),
            value: v ?? undefined,
          }));

  const maxPlotZ = Math.max(4, ...bars.map((b) => b.z));
  const chartW = 460;
  const chartH = 92;
  const thresholdY = chartH - (2.0 / maxPlotZ) * (chartH - 20) - 14;

  return (
    <div className="rounded-xl border border-white/[0.07] bg-[#07070a] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-medium text-zinc-200">UCI SECOM Wafer Sensor Drift</span>
          <span className="rounded border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 font-mono text-[10px] text-zinc-400">
            {secomRefId} • {waferLabel.toUpperCase()}
          </span>
        </div>
        <div className="flex items-center gap-3 font-mono text-[11px]">
          <span className="text-zinc-500">
            RMS Z <strong className="text-zinc-200">{rmsZ.toFixed(2)}</strong>
          </span>
          <span className="text-zinc-500">
            Max |Z|{" "}
            <strong
              className={
                driftLevel === "HIGH"
                  ? "text-rose-300"
                  : driftLevel === "MODERATE"
                  ? "text-amber-300"
                  : "text-emerald-300"
              }
            >
              {maxAbsZ.toFixed(2)}
            </strong>
          </span>
        </div>
      </div>

      <div className="mt-3">
        <svg viewBox={`0 0 ${chartW} ${chartH}`} className="h-24 w-full overflow-visible">
          {/* 2-sigma threshold line */}
          <line
            x1={0}
            y1={thresholdY}
            x2={chartW}
            y2={thresholdY}
            stroke="rgba(255,255,255,0.16)"
            strokeDasharray="3 3"
          />
          <text x={chartW - 2} y={thresholdY - 4} textAnchor="end" fill="#71717a" fontSize="9" fontFamily="monospace">
            |Z| = 2.0 threshold
          </text>

          {bars.map((bar, idx) => {
            const slotW = chartW / Math.max(bars.length, 1);
            const barW = Math.min(34, slotW * 0.48);
            const x = idx * slotW + (slotW - barW) / 2;
            const barH = Math.max(4, (bar.z / maxPlotZ) * (chartH - 22));
            const y = chartH - 14 - barH;
            const fill =
              bar.z >= 3.0 ? "#fda4af" : bar.z >= 2.0 ? "#fcd34d" : "#6ee7b7";
            return (
              <g key={bar.id}>
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={barH}
                  rx={3}
                  fill={fill}
                  fillOpacity={0.85}
                  className="transition-all duration-300"
                />
                <text
                  x={x + barW / 2}
                  y={y - 4}
                  textAnchor="middle"
                  fill="#a1a1aa"
                  fontSize="9"
                  fontFamily="monospace"
                >
                  {bar.z.toFixed(1)}σ
                </text>
                <text
                  x={x + barW / 2}
                  y={chartH - 2}
                  textAnchor="middle"
                  fill="#71717a"
                  fontSize="9"
                  fontFamily="monospace"
                >
                  {bar.id}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
