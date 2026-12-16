"use client";

import React, { useEffect, useState } from "react";
import { BookOpen, PlusCircle, ShieldAlert } from "lucide-react";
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
        <code key={idx} className="rounded border border-white/[0.08] bg-[#060608] px-1.5 py-0.5 font-mono text-[11px] text-zinc-200">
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
    <div className="mt-4 space-y-2 text-xs leading-relaxed text-zinc-300">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        if (trimmed.startsWith("### ")) {
          return (
            <h4 key={i} className="pt-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              {trimmed.slice(4)}
            </h4>
          );
        }
        if (trimmed.startsWith("- ")) {
          return (
            <div key={i} className="flex items-start gap-2 pl-1.5">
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
      setStatusMsg(`Directive ${policyId} registered and retained in Hindsight.`);
      await loadData();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Failed to register policy");
    }
  };

  const activePage = pages.find((p) => p.slug === selectedSlug) || pages[0];

  return (
    <div className="space-y-5">
      {/* Hindsight Knowledge Pages Explorer */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-white/[0.08] bg-[#0b0b0e] p-5 lg:col-span-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <BookOpen className="h-4 w-4 text-zinc-300" />
            Institutional Knowledge Pages
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            Living dossiers maintained and synced inside Hindsight Cloud.
          </p>
          <div className="mt-3.5 space-y-2">
            {pages.map((page) => (
              <button
                key={page.slug}
                type="button"
                onClick={() => setSelectedSlug(page.slug)}
                className={`w-full rounded-lg border p-3 text-left text-xs transition duration-200 ${
                  page.slug === selectedSlug
                    ? "border-white/25 bg-white/[0.06] text-white"
                    : "border-white/[0.06] bg-[#060608] text-zinc-400 hover:border-white/15 hover:text-zinc-200"
                }`}
              >
                <div className="font-mono text-[11px] font-medium">{page.slug}</div>
                <div className="mt-1 text-zinc-500">{page.title}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0b0b0e] p-5 lg:col-span-8">
          {activePage ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-3.5">
                <div>
                  <div className="font-mono text-[11px] text-zinc-400">{activePage.slug}</div>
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

      {/* Temporal Policy Registry + Live Directive Builder */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-white/[0.08] bg-[#0b0b0e] p-5 lg:col-span-7">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <ShieldAlert className="h-4 w-4 text-amber-300" />
            Temporal Policy Registry
          </h3>
          <div className="mt-3 max-h-96 space-y-2 overflow-y-auto pr-1">
            {policies.map((pol) => {
              const isInactive = pol.status === "superseded" || pol.status === "expired";
              return (
                <div
                  key={pol.id}
                  className={`rounded-lg border p-3 text-xs ${
                    isInactive
                      ? "border-white/[0.05] bg-[#060608] opacity-55"
                      : "border-white/[0.1] bg-[#060608]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-medium ${isInactive ? "line-through text-zinc-500" : "text-zinc-100"}`}>
                      {pol.id} • {pol.title}
                    </span>
                    <span
                      className={`rounded border px-2 py-0.5 font-mono text-[10px] uppercase ${
                        pol.status === "active"
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                          : "border-white/[0.07] bg-white/[0.03] text-zinc-500"
                      }`}
                    >
                      {pol.status}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-3 text-[11px] text-zinc-500">
                    <span>
                      Scope: {pol.site} {pol.line} ({pol.part_family})
                    </span>
                    <span>
                      Required: <strong className="text-zinc-300">{pol.required_test}</strong>
                    </span>
                    {pol.supersedes && <span>Supersedes: {pol.supersedes}</span>}
                    <span>
                      Valid: {pol.effective_from} → {pol.expires_on}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live Add Quality Directive Form */}
        <form
          onSubmit={handleCreatePolicy}
          className="rounded-xl border border-white/[0.08] bg-[#0b0b0e] p-5 lg:col-span-5"
        >
          <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <PlusCircle className="h-4 w-4 text-zinc-300" />
            Register Quality Directive
          </h3>
          <p className="mt-1 text-xs text-zinc-500">
            Creates an active policy gate enforced immediately across incoming inspections.
          </p>
          <div className="mt-3.5 grid grid-cols-2 gap-2.5 text-xs">
            <label className="space-y-1">
              <span className="text-zinc-500">Policy ID</span>
              <input
                value={policyId}
                onChange={(e) => setPolicyId(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#060608] px-2.5 py-1.5 text-zinc-100 focus:border-white/30 focus:outline-none"
                required
              />
            </label>
            <label className="space-y-1">
              <span className="text-zinc-500">Part Family</span>
              <input
                value={partFamily}
                onChange={(e) => setPartFamily(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#060608] px-2.5 py-1.5 text-zinc-100 focus:border-white/30 focus:outline-none"
                required
              />
            </label>
            <label className="col-span-2 space-y-1">
              <span className="text-zinc-500">Directive Title</span>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#060608] px-2.5 py-1.5 text-zinc-100 focus:border-white/30 focus:outline-none"
                required
              />
            </label>
            <label className="space-y-1">
              <span className="text-zinc-500">Subcontractor Site</span>
              <input
                value={site}
                onChange={(e) => setSite(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#060608] px-2.5 py-1.5 text-zinc-100 focus:border-white/30 focus:outline-none"
                required
              />
            </label>
            <label className="space-y-1">
              <span className="text-zinc-500">Line</span>
              <input
                value={line}
                onChange={(e) => setLine(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#060608] px-2.5 py-1.5 text-zinc-100 focus:border-white/30 focus:outline-none"
                required
              />
            </label>
            <label className="space-y-1">
              <span className="text-zinc-500">Required Test</span>
              <input
                value={requiredTest}
                onChange={(e) => setRequiredTest(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#060608] px-2.5 py-1.5 text-zinc-100 focus:border-white/30 focus:outline-none"
                required
              />
            </label>
            <label className="space-y-1">
              <span className="text-zinc-500">Supersedes ID</span>
              <input
                value={supersedesId}
                onChange={(e) => setSupersedesId(e.target.value)}
                placeholder="Optional (e.g. POL-002)"
                className="w-full rounded-lg border border-white/10 bg-[#060608] px-2.5 py-1.5 text-zinc-100 focus:border-white/30 focus:outline-none"
              />
            </label>
            <label className="col-span-2 space-y-1">
              <span className="text-zinc-500">Approved By</span>
              <input
                value={approvedBy}
                onChange={(e) => setApprovedBy(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#060608] px-2.5 py-1.5 text-zinc-100 focus:border-white/30 focus:outline-none"
                required
              />
            </label>
          </div>
          <button
            type="submit"
            className="mt-4 w-full rounded-lg bg-zinc-100 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-white"
          >
            Register Policy & Sync Memory
          </button>
          {statusMsg && (
            <div className="mt-3 rounded-lg border border-white/10 bg-white/[0.04] p-2.5 text-xs text-zinc-200">
              {statusMsg}
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
