"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { AgentCard } from "./agent-card";

export type CatalogueAgent = {
  slug: string;
  name: string;
  description: string;
  features: string[];
  icon: string;
  imageUrl?: string | null;
  inquireHref: string;
  demoHref?: string;
};

export function AgentCatalogue({ agents, placeholder, noResults, inquireLabel, demoLabel }: { agents: CatalogueAgent[]; placeholder: string; noResults: string; inquireLabel: string; demoLabel: string }) {
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return agents;
    return agents.filter((a) => [a.name, a.description, ...a.features].join(" ").toLowerCase().includes(term));
  }, [agents, q]);

  return (
    <>
      <div className="relative mx-auto mb-10 max-w-md">
        <Search className="pointer-events-none absolute start-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          className="w-full rounded-2xl border border-white/10 bg-white/[0.03] py-3.5 pe-4 ps-12 text-white placeholder:text-slate-500 focus:border-cyan/50 focus:outline-none"
        />
      </div>
      {filtered.length === 0 ? (
        <p className="text-center text-slate-400">{noResults}</p>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {filtered.map((a) => (
            <AgentCard key={a.slug} {...a} inquireLabel={inquireLabel} demoLabel={demoLabel} />
          ))}
        </div>
      )}
    </>
  );
}
