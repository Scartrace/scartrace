"use client";

import React, { useEffect, useState } from "react";
import { ArrowRight, BookOpen, Plus, ShieldAlert, X } from "lucide-react";
import type { GraphResponse, KnowledgePage, PolicyRecord, Shipment } from "@/lib/types";
import { api } from "@/lib/api";

interface Props {
  initialSupplier: string;
  shipments: Shipment[];
}

export default function TabSupplyAndRules({ initialSupplier, shipments }: Props) {
  const [supplier, setSupplier] = useState(initialSupplier || "Kestrel");
  const [graph, setGraph] = useState<GraphResponse | null>(null);
  const [policies, setPolicies] = useState<PolicyRecord[]>([]);
  const [pages, setPages] = useState<KnowledgePage[]>([]);
  const [selectedSlug, setSelectedSlug] = useState("/suppliers/deltapack-l3");
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [policyId, setPolicyId] = useState("POL-016");
  const [title, setTitle] = useState("Mandatory X-Ray & 72h Burn-In Check");
  const [site, setSite] = useState("DeltaPack Penang");
  const [line, setLine] = useState("L3");
  const [partFamily, setPartFamily] = useState("MOSFET");
  const [requiredTest, setRequiredTest] = useState("xray_die_verification");
  const [supersedesId, setSupersedesId] = useState("");
  const [approvedBy, setApprovedBy] = useState("VP Quality Engineering");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const uniqueSuppliers = Array.from(new Set(shipments.map((s) => s.supplier)));

  useEffect(() => {
    setSupplier(initialSupplier || "Kestrel");
  }, [initialSupplier]);

  const loadRules = async () => {
    const [polRes, pageRes] = await Promise.all([api.getPolicies(), api.getKnowledgePages()]);
    setPolicies(polRes.policies);
    setPages(pageRes.pages);
  };

  useEffect(() => {
    void loadRules();
  }, []);

  useEffect(() => {
    let active = true;
    api
      .getGraph(supplier)
      .then((res) => {
        if (active) setGraph(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [supplier]);

  const handleCreatePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createPolicy({
        policy_id: policyId,
        title,
        site,
        line,
        part_family: partFamily,
        required_test: requiredTest,
        supersedes_id: supersedesId.trim() || null,
        approved_by: approvedBy,
      });
      setStatusMsg(`Rule ${policyId} added and saved to ScarTrace memory.`);
      setDrawerOpen(false);
      await loadRules();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Could not save rule");
    }
  };

  const activePage = pages.find((p) => p.slug === selectedSlug) || pages[0];

  return (
    <div className="space-y-6">
      {/* 1. Simple Supplier Trace */}
      <section className="scar-card portfolio-reactive p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
              Supply Chain Trace
            </span>
            <h2 className="mt-1 text-xl font-medium tracking-tight text-white">Who Really Makes the Parts?</h2>
            <p className="mt-1 text-xs text-zinc-400">
              Follows a broker or distributor name all the way back to its parent company, factory line, and defect history.
            </p>
          </div>
          <select
            aria-label="Filter supplier history"
            value={supplier}
            onChange={(e) => setSupplier(e.target.value)}
            className="rounded-xl border border-white/15 bg-black/60 px-3.5 py-2 text-xs text-zinc-100 focus:border-[#aef6cf] focus:outline-none"
          >
            {uniqueSuppliers.map((sup) => (
              <option key={sup} value={sup}>
                {sup}
              </option>
            ))}
          </select>
        </div>

        {graph && (
          <div className="mt-5 space-y-4">
            {/* Simple 3-step horizontal flow */}
            <div className="grid grid-cols-1 items-center gap-3 md:grid-cols-5">
              <div className="rounded-xl border border-white/10 bg-black/50 p-4">
                <div className="text-[11px] text-zinc-500">Vendor on Paperwork</div>
                <div className="mt-1 text-sm font-semibold text-white">{supplier}</div>
              </div>
              <div className="hidden justify-center md:flex">
                <ArrowRight className="h-4 w-4 text-[#aef6cf]/70" />
              </div>
              <div className="rounded-xl border border-white/10 bg-black/50 p-4">
                <div className="text-[11px] text-zinc-500">Parent Group</div>
                <div className="mt-1 text-sm font-semibold text-white">{graph.supplier.parent_holding}</div>
              </div>
              <div className="hidden justify-center md:flex">
                <ArrowRight className="h-4 w-4 text-[#aef6cf]/70" />
              </div>
              <div className="rounded-xl border border-[#aef6cf]/25 bg-black/50 p-4">
                <div className="text-[11px] text-[#aef6cf]">Actual Factory &amp; Line</div>
                <div className="mt-1 text-sm font-semibold text-white">
                  {graph.supplier.subcontractor_site} ({graph.supplier.line})
                </div>
              </div>
            </div>

            {/* Past Failures for this factory */}
            <div className="rounded-xl border border-white/[0.08] bg-black/45 p-4">
              <div className="text-xs font-medium text-zinc-200">
                Past Defect Reports ({graph.incidents.length})
              </div>
              {graph.incidents.length === 0 ? (
                <p className="mt-1.5 text-xs text-[#aef6cf]">No past failures on record for this supplier.</p>
              ) : (
                <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {graph.incidents.map((inc) => (
                    <div key={inc.id} className="rounded-xl border border-rose-500/25 bg-rose-500/[0.06] p-3.5 text-xs">
                      <div className="flex justify-between font-semibold text-rose-200">
                        <span>Report {inc.id}</span>
                        <span>₹{(inc.financial_exposure_inr / 100000).toFixed(1)}L cost</span>
                      </div>
                      <p className="mt-1 text-zinc-300">{inc.root_cause}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* 2. Safety Rules + Add New Rule */}
      <section className="scar-card portfolio-reactive p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-medium text-white">
              <ShieldAlert className="h-4 w-4 text-amber-300" />
              Active Quality Safety Rules
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Retired rules stay crossed out so only the latest safety checks are enforced.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#efefef] px-4 py-2 text-xs font-semibold text-[#101014] transition hover:bg-[#aef6cf]"
          >
            <Plus className="h-3.5 w-3.5" /> Add Safety Rule
          </button>
        </div>

        {statusMsg && (
          <div className="mt-3 rounded-xl border border-[#aef6cf]/25 bg-[#aef6cf]/10 px-3 py-2 text-xs text-[#aef6cf]">
            {statusMsg}
          </div>
        )}

        <div className="mt-4 max-h-72 space-y-2 overflow-y-auto pr-1">
          {policies.map((pol) => {
            const inactive = pol.status === "superseded" || pol.status === "expired";
            return (
              <div
                key={pol.id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3.5 text-xs ${
                  inactive ? "border-white/[0.04] bg-black/30 opacity-50" : "border-white/[0.1] bg-black/50"
                }`}
              >
                <div>
                  <div className={`font-medium ${inactive ? "line-through text-zinc-500" : "text-white"}`}>
                    Rule {pol.id} — {pol.title}
                  </div>
                  <div className="mt-0.5 text-zinc-400">
                    {pol.site} ({pol.line}) · Required test: {pol.required_test.replaceAll("_", " ")}
                  </div>
                </div>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase ${
                    pol.status === "active"
                      ? "border-[#aef6cf]/30 bg-[#aef6cf]/10 text-[#aef6cf]"
                      : "border-white/10 bg-white/[0.03] text-zinc-500"
                  }`}
                >
                  {pol.status === "active" ? "Active" : "Replaced"}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Plain-English Memory Summaries */}
      <section className="scar-card portfolio-reactive p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-medium text-white">
            <BookOpen className="h-4 w-4 text-[#aef6cf]" />
            Saved Factory Knowledge Briefs
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {pages.map((p) => (
              <button
                key={p.slug}
                type="button"
                onClick={() => setSelectedSlug(p.slug)}
                className={`rounded-full px-3 py-1 text-xs transition ${
                  p.slug === selectedSlug
                    ? "bg-[#efefef] font-semibold text-[#101014]"
                    : "border border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white"
                }`}
              >
                {p.title}
              </button>
            ))}
          </div>
        </div>
        {activePage && (
          <div className="mt-4 rounded-xl border border-white/[0.08] bg-black/50 p-4 text-xs leading-relaxed text-zinc-300">
            <div className="mb-2 font-semibold text-white">{activePage.title}</div>
            <div className="space-y-1.5 whitespace-pre-wrap">
              {activePage.markdown.replaceAll("### ", "").replaceAll("**", "").replaceAll("`", "")}
            </div>
          </div>
        )}
      </section>

      {/* Slide-Over Modal to Add New Safety Rule */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm"
          onClick={() => setDrawerOpen(false)}
        >
          <form
            onSubmit={handleCreatePolicy}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-md flex-col justify-between border-l border-white/15 bg-[#0a0c0b] p-6"
          >
            <div>
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
                <h3 className="text-sm font-semibold text-white">Add New Quality Rule</h3>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="rounded-lg p-1 text-zinc-500 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-zinc-400">Rule ID</span>
                  <input
                    value={policyId}
                    onChange={(e) => setPolicyId(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-black/60 px-3 py-2 text-zinc-100"
                    required
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-zinc-400">Part Type</span>
                  <input
                    value={partFamily}
                    onChange={(e) => setPartFamily(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-black/60 px-3 py-2 text-zinc-100"
                    required
                  />
                </label>
                <label className="col-span-2 space-y-1">
                  <span className="text-zinc-400">Rule Name</span>
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-black/60 px-3 py-2 text-zinc-100"
                    required
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-zinc-400">Factory Site</span>
                  <input
                    value={site}
                    onChange={(e) => setSite(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-black/60 px-3 py-2 text-zinc-100"
                    required
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-zinc-400">Line</span>
                  <input
                    value={line}
                    onChange={(e) => setLine(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-black/60 px-3 py-2 text-zinc-100"
                    required
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-zinc-400">Required Test</span>
                  <input
                    value={requiredTest}
                    onChange={(e) => setRequiredTest(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-black/60 px-3 py-2 text-zinc-100"
                    required
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-zinc-400">Replaces Rule ID</span>
                  <input
                    value={supersedesId}
                    onChange={(e) => setSupersedesId(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-lg border border-white/15 bg-black/60 px-3 py-2 text-zinc-100"
                  />
                </label>
                <label className="col-span-2 space-y-1">
                  <span className="text-zinc-400">Approved By</span>
                  <input
                    value={approvedBy}
                    onChange={(e) => setApprovedBy(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-black/60 px-3 py-2 text-zinc-100"
                    required
                  />
                </label>
              </div>
            </div>
            <div className="flex gap-2 border-t border-white/[0.08] pt-4">
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="flex-1 rounded-xl border border-white/15 bg-white/[0.04] py-2 text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button type="submit" className="flex-1 rounded-xl bg-[#aef6cf] py-2 text-xs font-semibold text-[#09251c]">
                Save Rule
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
