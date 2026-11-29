import { Bot, Globe, MessageSquare, Workflow } from "lucide-react";

/** Lightweight SVG + CSS illustration of an AI core connected to services. */
export function HeroIllustration() {
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[520px]" aria-hidden="true">
      <div className="absolute inset-8 rounded-full bg-gradient-to-br from-brand/30 to-cyan/20 blur-3xl" />
      <svg viewBox="0 0 400 400" className="relative h-full w-full">
        <defs>
          <linearGradient id="hg-line" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#00D4FF" stopOpacity="0.9" />
            <stop offset="1" stopColor="#2563EB" stopOpacity="0.6" />
          </linearGradient>
          <radialGradient id="hg-core" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#00D4FF" stopOpacity="0.9" />
            <stop offset="0.6" stopColor="#2563EB" stopOpacity="0.5" />
            <stop offset="1" stopColor="#0B1020" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="200" cy="200" r="170" fill="none" stroke="url(#hg-line)" strokeOpacity="0.25" strokeDasharray="2 8" />
        <circle cx="200" cy="200" r="125" fill="none" stroke="url(#hg-line)" strokeOpacity="0.35" />
        <circle cx="200" cy="200" r="80" fill="none" stroke="url(#hg-line)" strokeOpacity="0.5" strokeDasharray="6 6">
          <animateTransform attributeName="transform" type="rotate" from="0 200 200" to="360 200 200" dur="40s" repeatCount="indefinite" />
        </circle>
        {[
          [200, 30], [370, 200], [200, 370], [30, 200], [320, 80], [80, 320], [80, 80], [320, 320],
        ].map(([x, y], i) => (
          <g key={i}>
            <line x1="200" y1="200" x2={x} y2={y} stroke="url(#hg-line)" strokeOpacity="0.25" />
            <circle cx={x} cy={y} r={i < 4 ? 5 : 3} fill={i % 2 ? "#2563EB" : "#00D4FF"}>
              <animate attributeName="opacity" values="1;0.4;1" dur={`${2 + i * 0.4}s`} repeatCount="indefinite" />
            </circle>
          </g>
        ))}
        <circle cx="200" cy="200" r="70" fill="url(#hg-core)" />
        <rect x="160" y="160" width="80" height="80" rx="22" fill="#0B1020" stroke="url(#hg-line)" strokeWidth="2" />
        {[175, 190, 205, 220].map((p) => (
          <g key={p} stroke="#00D4FF" strokeOpacity="0.6" strokeWidth="2">
            <line x1={p} y1="152" x2={p} y2="160" />
            <line x1={p} y1="240" x2={p} y2="248" />
            <line x1="152" y1={p} x2="160" y2={p} />
            <line x1="240" y1={p} x2="248" y2={p} />
          </g>
        ))}
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <Bot className="h-12 w-12 text-cyan" />
      </div>
      <FloatCard className="start-0 top-[14%]" delay="0s" icon={<MessageSquare className="h-4 w-4" />} label="AI Chatbot" />
      <FloatCard className="end-0 top-[30%]" delay="1.2s" icon={<Globe className="h-4 w-4" />} label="Website" />
      <FloatCard className="bottom-[12%] start-[12%]" delay="2.4s" icon={<Workflow className="h-4 w-4" />} label="Automation" />
    </div>
  );
}

function FloatCard({ className, icon, label, delay }: { className: string; icon: React.ReactNode; label: string; delay: string }) {
  return (
    <div className={`glass absolute flex items-center gap-2 rounded-2xl px-3 py-2 text-xs font-medium text-white shadow-xl animate-float ${className}`} style={{ animationDelay: delay }} dir="ltr">
      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-brand to-cyan">{icon}</span>
      {label}
      <span className="h-2 w-2 rounded-full bg-emerald-400" />
    </div>
  );
}
