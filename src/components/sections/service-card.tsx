import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { DynamicIcon } from "../ui/dynamic-icon";

export function ServiceCard({ href, icon, title, text, cta }: { href: string; icon: string; title: string; text: string; cta: string }) {
  return (
    <Link
      href={href}
      className="group relative flex flex-col overflow-hidden rounded-3xl border border-white/10 bg-white/[0.03] p-6 transition duration-300 hover:-translate-y-1 hover:border-cyan/40 hover:bg-white/[0.06]"
    >
      <div className="pointer-events-none absolute -end-10 -top-10 h-32 w-32 rounded-full bg-cyan/10 opacity-0 blur-2xl transition group-hover:opacity-100" />
      <span className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-brand to-cyan text-white shadow-lg shadow-brand/30">
        <DynamicIcon name={icon} className="h-6 w-6" />
      </span>
      <h3 className="text-lg font-semibold text-white">{title}</h3>
      <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-400">{text}</p>
      <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-cyan">
        {cta} <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1 rtl:-scale-x-100 rtl:group-hover:-translate-x-1" />
      </span>
    </Link>
  );
}
