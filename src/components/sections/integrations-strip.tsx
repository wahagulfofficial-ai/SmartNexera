import { Plug } from "lucide-react";
import { integrations } from "@/lib/data/integrations";

export function IntegrationsStrip() {
  return (
    <ul className="flex flex-wrap justify-center gap-3" dir="ltr">
      {integrations.map((name) => (
        <li key={name} className="glass inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm text-slate-200">
          <Plug className="h-3.5 w-3.5 text-cyan" aria-hidden="true" /> {name}
        </li>
      ))}
    </ul>
  );
}
