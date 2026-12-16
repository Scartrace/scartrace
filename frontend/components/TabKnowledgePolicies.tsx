"use client";

import React, { useEffect, useState } from "react";
import { BookOpen, Plus, ShieldAlert, X } from "lucide-react";
import type { KnowledgePage, PolicyRecord } from "@/lib/types";
import { api } from "@/lib/api";

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts = text.split(/(~~[^~]+~~|\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("~~") && part.endsWith("~~")) {
      return (
        <span key={idx} className="text-zinc-500 line-through">
          {part.slice(2, -2)}
        </span>
      );
    }
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-zinc-100">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
          className="rounded border border-white/[0.08] bg-[#040406] px-1.5 py-0.5 font-mono text-[11px] text-zinc-200"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function FormattedKnowledgeMarkdown({ markdown }: { markdown: string }) {
  const lines = markdown.split("\n");
  return (
    <div className="mt-5 space-y-2.5 text-xs leading-relaxed text-zinc-300">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        if (trimmed.startsWith("### ")) {
          return (
            <h4 key={i} className="pt-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              {renderInlineMarkdown(trimmed.slice(4))}
            </h4>
          );
        }
        if (trimmed.startsWith("- ")) {
          return (
            <div key={i} className="flex items-start gap-2.5 pl-1">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-zinc-400" />
              <div>{renderInlineMarkdown(trimmed.slice(2))}</div>
            </div>
          );
        }
        return <p key={i}>{renderInlineMarkdown(trimmed)}</p>;
      })}
    </div>
  );
}

export default function TabKnowledgePolicies() {
  const [pages, setPages] = useState<KnowledgePage[]>([]);
  const [policies, setPolicies] = useState<PolicyRecord[]>([]);
  const [selectedSlug, setSelectedSlug] = useState("/suppliers/deltapack-l3");
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [policyId, setPolicyId] = useState("POL-016");
  const [title, setTitle] = useState("Emergency X-Ray & 72h Burn-In Directive");
  const [site, setSite] = useState("DeltaPack Penang");
  const [line, setLine] = useState("L3");
  const [partFamily, setPartFamily] = useState("MOSFET");
  const [requiredTest, setRequiredTest] = useState("xray_die_verification");
  const [supersedesId, setSupersedesId] = useState("");
  const [approvedBy, setApprovedBy] = useState("VP Quality Engineering (M. Rao)");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadData = async () => {
    const [pRes, polRes] = await Promise.all([api.getKnowledgePages(), api.getPolicies()]);
    setPages(pRes.pages);
    setPolicies(polRes.policies);
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleCreatePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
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
      setStatusMsg(`Directive ${policyId} registered and synced to Hindsight.`);
      setDrawerOpen(false);
      await loadData();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Failed to register policy");
    }
  };

  const activePage = pages.find((p) => p.slug === selectedSlug) || pages[0];

  return (
    <div className="space-y-4">
      {/* Split Knowledge Reader */}
      <div className="grid grid-cols-1 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#08080b] lg:grid-cols-12">
        {/* Left Directory */}
        <div className="border-b border-white/[0.07] bg-[#060609] p-4 lg:col-span-4 lg:border-b-0 lg:border-r">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
            <BookOpen className="h-3.5 w-3.5" />
            Living Knowledge Vault
          </div>
          <div className="mt-3 space-y-1.5">
            {pages.map((page) => {
              const active = page.slug === selectedSlug;
              return (
                <button
                  key={page.slug}
                  type="button"
                  onClick={() => setSelectedSlug(page.slug)}
                  className={`w-full rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                    active
                      ? "border-white/20 bg-white/[0.06] text-white"
                      : "border-transparent text-zinc-400 hover:bg-white/[0.03] hover:text-zinc-200"
                  }`}
                >
                  <div className="font-mono text-[11px] font-medium">{page.slug}</div>
                  <div className="mt-0.5 truncate text-[11px] text-zinc-500">{page.title}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Document Body */}
        <div className="p-6 lg:col-span-8">
          {activePage ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-4">
                <div>
                  <div className="font-mono text-[11px] text-zinc-500">{activePage.slug}</div>
                  <h3 className="mt-0.5 text-base font-semibold text-white">{activePage.title}</h3>
                </div>
                <span
                  className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] ${
                    activePage.hindsight_status === "CONNECTED"
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-300"
                  }`}
                >
                  Hindsight: {activePage.hindsight_status}
                </span>
              </div>
              <FormattedKnowledgeMarkdown markdown={activePage.markdown} />
            </>
          ) : (
            <div className="text-xs text-zinc-500">Loading Knowledge Pages...</div>
          )}
        </div>
      </div>

      {/* Policy Matrix Table + Drawer Trigger */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#08080b] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <ShieldAlert className="h-4 w-4 text-amber-300" />
              Temporal Engineering Policy Matrix
            </h3>
            <p className="mt-0.5 text-xs text-zinc-500">
              Active directives override superseded or expired waivers during deterministic lot gating.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-white"
          >
            <Plus className="h-3.5 w-3.5" /> New Directive
          </button>
        </div>

        {statusMsg && (
          <div className="mt-3 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-zinc-200">
            {statusMsg}
          </div>
        )}

        <div className="mt-4 max-h-80 overflow-auto rounded-xl border border-white/[0.07]">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-[#050508] text-[10px] uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-3.5 py-2.5">Policy</th>
                <th className="px-3.5 py-2.5">Scope</th>
                <th className="px-3.5 py-2.5">Required Screen</th>
                <th className="px-3.5 py-2.5">Window</th>
                <th className="px-3.5 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {policies.map((pol) => {
                const isInactive = pol.status === "superseded" || pol.status === "expired";
                return (
                  <tr
                    key={pol.id}
                    className={`transition hover:bg-white/[0.02] ${isInactive ? "opacity-50" : ""}`}
                  >
                    <td className={`px-3.5 py-2.5 font-medium ${isInactive ? "line-through text-zinc-500" : "text-zinc-100"}`}>
                      <span className="font-mono text-zinc-400">{pol.id}</span> • {pol.title}
                    </td>
                    <td className="px-3.5 py-2.5 text-zinc-400">
                      {pol.site} {pol.line} ({pol.part_family})
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-[11px] text-zinc-300">{pol.required_test}</td>
                    <td className="px-3.5 py-2.5 font-mono text-[11px] text-zinc-500">
                      {pol.effective_from} → {pol.expires_on}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <span
                        className={`rounded border px-2 py-0.5 font-mono text-[10px] uppercase ${
                          pol.status === "active"
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                            : "border-white/[0.08] bg-white/[0.03] text-zinc-500"
                        }`}
                      >
                        {pol.status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Slide-Over Modal for Registering New Policy */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm"
          onClick={() => setDrawerOpen(false)}
        >
          <form
            onSubmit={handleCreatePolicy}
            onClick={(e) => e.stopPropagation()}
            className="animate-view-enter flex h-full w-full max-w-md flex-col justify-between border-l border-white/[0.1] bg-[#09090d] p-6"
          >
            <div>
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
                <div>
                  <h3 className="text-sm font-semibold text-white">Register Quality Directive</h3>
                  <p className="mt-0.5 text-xs text-zinc-500">Enforced immediately on subsequent inspections.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="rounded-lg p-1 text-zinc-500 hover:bg-white/[0.06] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-zinc-500">Policy ID</span>
                  <input
                    value={policyId}
                    onChange={(e) => setPolicyId(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#040406] px-3 py-2 text-zinc-100 focus:border-white/30 focus:outline-none"
                    required
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-zinc-500">Part Family</span>
                  <input
                    value={partFamily}
                    onChange={(e) => setPartFamily(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#040406] px-3 py-2 text-zinc-100 focus:border-white/30 focus:outline-none"
                    required
                  />
                </label>
                <label className="col-span-2 space-y-1">
                  <span className="text-zinc-500">Directive Title</span>
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#040406] px-3 py-2 text-zinc-100 focus:border-white/30 focus:outline-none"
                    required
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-zinc-500">Subcontractor Site</span>
                  <input
                    value={site}
                    onChange={(e) => setSite(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#040406] px-3 py-2 text-zinc-100 focus:border-white/30 focus:outline-none"
                    required
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-zinc-500">Line</span>
                  <input
                    value={line}
                    onChange={(e) => setLine(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#040406] px-3 py-2 text-zinc-100 focus:border-white/30 focus:outline-none"
                    required
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-zinc-500">Required Screen</span>
                  <input
                    value={requiredTest}
                    onChange={(e) => setRequiredTest(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#040406] px-3 py-2 text-zinc-100 focus:border-white/30 focus:outline-none"
                    required
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-zinc-500">Supersedes ID</span>
                  <input
                    value={supersedesId}
                    onChange={(e) => setSupersedesId(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-lg border border-white/10 bg-[#040406] px-3 py-2 text-zinc-100 focus:border-white/30 focus:outline-none"
                  />
                </label>
                <label className="col-span-2 space-y-1">
                  <span className="text-zinc-500">Approved By</span>
                  <input
                    value={approvedBy}
                    onChange={(e) => setApprovedBy(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#040406] px-3 py-2 text-zinc-100 focus:border-white/30 focus:outline-none"
                    required
                  />
                </label>
              </div>
            </div>

            <div className="flex gap-2 border-t border-white/[0.08] pt-4">
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="flex-1 rounded-lg border border-white/10 bg-white/[0.04] py-2 text-xs font-medium text-zinc-300 hover:bg-white/[0.08]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 rounded-lg bg-zinc-100 py-2 text-xs font-semibold text-zinc-950 hover:bg-white"
              >
                Save & Retain
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
