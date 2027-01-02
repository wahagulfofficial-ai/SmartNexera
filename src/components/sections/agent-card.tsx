/* eslint-disable @next/next/no-img-element */
import { Check, ExternalLink } from "lucide-react";
import { buttonClass } from "../ui/button";
import { DynamicIcon } from "../ui/dynamic-icon";
import { WhatsAppIcon } from "../ui/whatsapp-icon";

export function AgentVisual({ icon, imageUrl, name }: { icon: string; imageUrl?: string | null; name: string }) {
  if (imageUrl) {
    return <img src={imageUrl} alt={name} loading="lazy" className="h-40 w-full object-cover" />;
  }
  return (
    <div className="relative flex h-40 items-center justify-center overflow-hidden bg-gradient-to-br from-navy-700 via-navy-800 to-navy" role="img" aria-label={name}>
      <div className="bg-grid absolute inset-0 opacity-60" />
      <div className="absolute h-28 w-28 rounded-full bg-cyan/20 blur-2xl" />
      <svg viewBox="0 0 200 100" className="absolute inset-0 h-full w-full opacity-40" aria-hidden="true" preserveAspectRatio="none">
        <path d="M0 70 H60 L75 50 H125 L140 30 H200" fill="none" stroke="#00D4FF" strokeWidth="0.8" />
        <path d="M0 30 H50 L65 50 H135 L150 70 H200" fill="none" stroke="#2563EB" strokeWidth="0.8" />
      </svg>
      <span className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-cyan/40 bg-navy/80 shadow-lg shadow-cyan/20">
        <DynamicIcon name={icon} className="h-8 w-8 text-cyan" />
      </span>
    </div>
  );
}

export function AgentCard({
  name,
  description,
  features,
  icon,
  imageUrl,
  inquireHref,
  inquireLabel,
  demoHref,
  demoLabel,
}: {
  name: string;
  description: string;
  features: string[];
  icon: string;
  imageUrl?: string | null;
  inquireHref: string;
  inquireLabel: string;
  demoHref?: string;
  demoLabel?: string;
}) {
  return (
    <article className="group flex flex-col overflow-hidden rounded-3xl border border-white/10 bg-white/[0.03] transition duration-300 hover:-translate-y-1 hover:border-cyan/40">
      <AgentVisual icon={icon} imageUrl={imageUrl} name={name} />
      <div className="flex flex-1 flex-col p-5">
        <h3 className="text-base font-semibold text-white">{name}</h3>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">{description}</p>
        <ul className="mt-4 flex-1 space-y-1.5">
          {features.map((f) => (
            <li key={f} className="flex items-start gap-2 text-sm text-slate-300">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-cyan" /> {f}
            </li>
          ))}
        </ul>
        {demoHref && (
          <a href={demoHref} target="_blank" rel="noopener noreferrer" className={`${buttonClass()} mt-5`}>
            <ExternalLink className="h-4 w-4" aria-hidden="true" /> {demoLabel}
          </a>
        )}
        <a
          href={inquireHref}
          target="_blank"
          rel="noopener noreferrer"
          className={`${demoHref ? "mt-3" : "mt-5"} inline-flex items-center justify-center gap-2 rounded-xl border border-[#25D366]/40 bg-[#25D366]/10 px-4 py-2.5 text-sm font-semibold text-[#25D366] transition hover:bg-[#25D366] hover:text-navy`}
        >
          <WhatsAppIcon className="h-4 w-4" /> {inquireLabel}
        </a>
      </div>
    </article>
  );
}
