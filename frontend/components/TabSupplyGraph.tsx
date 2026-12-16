"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AlertOctagon, Network, Shield } from "lucide-react";
import type { GraphResponse, Shipment } from "@/lib/types";
import { api } from "@/lib/api";

interface Props {
  initialSupplier: string;
  shipments: Shipment[];
}

export default function TabSupplyGraph({ initialSupplier, shipments }: Props) {
  const [supplier, setSupplier] = useState(initialSupplier || "Kestrel");
  const [graph, setGraph] = useState<GraphResponse | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const uniqueSuppliers = Array.from(new Set(shipments.map((s) => s.supplier)));

  useEffect(() => {
    setSupplier(initialSupplier || "Kestrel");
  }, [initialSupplier]);

  useEffect(() => {
    let active = true;
    api
      .getGraph(supplier)
      .then((res) => {
        if (active) {
          setGraph(res);
          setSelectedNodeId(res.nodes[0]?.id ?? null);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load graph");
      });
    return () => {
      active = false;
    };
  }, [supplier]);

  // Compute spatial SVG node coordinates across 4 hop layers
  const layout = useMemo(() => {
    if (!graph) return { positions: new Map<string, { x: number; y: number }>(), svgH: 420 };
    const xByHop = [105, 320, 540, 770];
    const positions = new Map<string, { x: number; y: number }>();
    const hopGroups: Record<number, typeof graph.nodes> = { 0: [], 1: [], 2: [], 3: [] };
    for (const n of graph.nodes) {
      (hopGroups[n.hop] ||= []).push(n);
    }
    const maxCount = Math.max(1, ...Object.values(hopGroups).map((g) => g.length));
    const svgH = Math.max(360, maxCount * 96 + 40);

    for (const hop of [0, 1, 2, 3]) {
      const grp = hopGroups[hop] || [];
      grp.forEach((n, idx) => {
        const y = ((idx + 1) / (grp.length + 1)) * svgH;
        positions.set(n.id, { x: xByHop[hop], y });
      });
    }
    return { positions, svgH };
  }, [graph]);

  const selectedNode = graph?.nodes.find((n) => n.id === selectedNodeId) || null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#08080b] px-5 py-4">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <Network className="h-4 w-4 text-zinc-400" />
            3-Hop Supply-Chain Topology Canvas
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500">
            Interactive node-link resolution from incoming distributor alias to subcontractor production line, SCARs, and active policies
          </p>
        </div>
        <select
          value={supplier}
          onChange={(e) => setSupplier(e.target.value)}
          className="rounded-lg border border-white/10 bg-[#040406] px-3 py-2 text-xs text-zinc-200 focus:border-white/30 focus:outline-none"
        >
          {uniqueSuppliers.map((sup) => (
            <option key={sup} value={sup}>
              {sup}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</div>
      )}

      {graph && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Interactive SVG Bezier Topology */}
          <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#060608] p-4 lg:col-span-8">
            <div className="mb-2 grid grid-cols-4 px-4 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              <span>Hop 0 • Distributor</span>
              <span>Hop 1 • Holding</span>
              <span>Hop 2 • Subcontractor</span>
              <span>Hop 3 • SCARs & Policies</span>
            </div>
            <svg viewBox={`0 0 920 ${layout.svgH}`} className="min-w-[740px] w-full">
              {/* Subtle vertical lane guides */}
              {[105, 320, 540, 770].map((x) => (
                <line
                  key={x}
                  x1={x}
                  y1={10}
                  x2={x}
                  y2={layout.svgH - 10}
                  stroke="rgba(255,255,255,0.03)"
                  strokeDasharray="2 6"
                />
              ))}

              {/* Cubic Bezier Edges */}
              {graph.edges.map((edge, idx) => {
                const p1 = layout.positions.get(edge.source);
                const p2 = layout.positions.get(edge.target);
                if (!p1 || !p2) return null;
                const mx = (p1.x + p2.x) / 2;
                const d = `M ${p1.x + 82} ${p1.y} C ${mx} ${p1.y}, ${mx} ${p2.y}, ${p2.x - 82} ${p2.y}`;
                const isConnected = selectedNodeId === edge.source || selectedNodeId === edge.target;
                const strokeColor =
                  edge.label === "HAS_SCAR"
                    ? "rgba(251, 113, 133, 0.55)"
                    : edge.label === "ENFORCED_BY"
                    ? "rgba(251, 191, 36, 0.55)"
                    : "rgba(255, 255, 255, 0.22)";
                return (
                  <g key={idx}>
                    <path
                      d={d}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={isConnected ? 2 : 1.25}
                      className={isConnected ? "animate-edge-flow" : ""}
                    />
                  </g>
                );
              })}

              {/* Interactive SVG Nodes */}
              {graph.nodes.map((node) => {
                const pos = layout.positions.get(node.id);
                if (!pos) return null;
                const isSelected = node.id === selectedNodeId;
                const isSuperseded = node.kind === "policy" && node.risk !== "ACTIVE";
                const border = isSelected
                  ? "#ffffff"
                  : node.kind === "scar"
                  ? "rgba(251,113,133,0.45)"
                  : node.kind === "policy" && node.risk === "ACTIVE"
                  ? "rgba(251,191,36,0.45)"
                  : "rgba(255,255,255,0.14)";
                const bg =
                  node.kind === "scar"
                    ? "#160a0d"
                    : node.kind === "policy" && node.risk === "ACTIVE"
                    ? "#141008"
                    : "#0c0c10";

                return (
                  <g
                    key={node.id}
                    transform={`translate(${pos.x - 82}, ${pos.y - 28})`}
                    onClick={() => setSelectedNodeId(node.id)}
                    className="cursor-pointer"
                  >
                    <rect
                      width={164}
                      height={56}
                      rx={10}
                      fill={bg}
                      stroke={border}
                      strokeWidth={isSelected ? 1.6 : 1}
                      opacity={isSuperseded ? 0.55 : 1}
                    />
                    <text
                      x={12}
                      y={22}
                      fill={isSuperseded ? "#71717a" : "#f4f4f5"}
                      fontSize="11"
                      fontWeight="600"
                      textDecoration={isSuperseded ? "line-through" : undefined}
                    >
                      {node.label.length > 21 ? `${node.label.slice(0, 20)}…` : node.label}
                    </text>
                    <text x={12} y={40} fill="#71717a" fontSize="9.5" fontFamily="monospace">
                      {node.subtitle.length > 26 ? `${node.subtitle.slice(0, 25)}…` : node.subtitle}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Right Entity Dossier */}
          <div className="space-y-4 lg:col-span-4">
            <div className="rounded-2xl border border-white/[0.08] bg-[#08080b] p-5">
              <h3 className="text-sm font-semibold text-zinc-100">Entity Dossier</h3>
              <div className="mt-3 space-y-2 text-xs text-zinc-300">
                <div className="flex justify-between gap-2 border-b border-white/[0.05] pb-1.5">
                  <span className="text-zinc-500">Subcontractor</span>
                  <span className="text-right font-medium text-zinc-100">{graph.supplier.name}</span>
                </div>
                <div className="flex justify-between gap-2 border-b border-white/[0.05] pb-1.5">
                  <span className="text-zinc-500">Parent Holding</span>
                  <span className="text-right">{graph.supplier.parent_holding}</span>
                </div>
                <div className="flex justify-between gap-2 border-b border-white/[0.05] pb-1.5">
                  <span className="text-zinc-500">Aliases</span>
                  <span className="text-right text-zinc-400">{graph.supplier.aliases.join(", ")}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-500">Risk Tier</span>
                  <span className="font-mono font-medium text-amber-300">{graph.supplier.risk_tier}</span>
                </div>
              </div>

              {selectedNode && (
                <div className="mt-4 rounded-xl border border-white/[0.08] bg-[#040406] p-3.5 text-xs">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Selected Node • Hop {selectedNode.hop}
                  </div>
                  <div className="mt-1 font-medium text-white">{selectedNode.label}</div>
                  <div className="mt-1 break-words text-[11px] text-zinc-400">{selectedNode.subtitle}</div>
                  {selectedNode.detail && <div className="mt-2 text-zinc-300">{selectedNode.detail}</div>}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#08080b] p-5">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-zinc-100">
                <AlertOctagon className="h-4 w-4 text-rose-400" />
                Verified SCAR Incidents ({graph.incidents.length})
              </h3>
              <div className="mt-3 space-y-2">
                {graph.incidents.map((inc) => (
                  <div key={inc.id} className="rounded-xl border border-rose-500/20 bg-rose-500/[0.04] p-3 text-xs">
                    <div className="flex justify-between font-medium text-rose-200">
                      <span>{inc.id}</span>
                      <span>₹{(inc.financial_exposure_inr / 100000).toFixed(1)}L</span>
                    </div>
                    <p className="mt-1 text-[11px] text-zinc-300">{inc.root_cause}</p>
                  </div>
                ))}
                {graph.incidents.length === 0 && (
                  <div className="flex items-center gap-2 text-xs text-emerald-300">
                    <Shield className="h-4 w-4" /> Zero verified SCAR incidents on record.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
