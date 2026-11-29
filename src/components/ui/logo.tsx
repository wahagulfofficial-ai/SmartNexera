/* eslint-disable @next/next/no-img-element */
export function LogoMark({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="sn-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#00D4FF" />
          <stop offset="1" stopColor="#2563EB" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="38" height="38" rx="11" fill="#0B1020" stroke="url(#sn-g)" strokeWidth="2" />
      <path d="M12 26V14l16 12V14" fill="none" stroke="url(#sn-g)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="12" cy="14" r="2.4" fill="#00D4FF" />
      <circle cx="28" cy="26" r="2.4" fill="#2563EB" />
    </svg>
  );
}

export function Logo({ logoUrl, name = "SmartNexera" }: { logoUrl?: string | null; name?: string }) {
  if (logoUrl) {
    return <img src={logoUrl} alt={name} className="h-9 w-auto" />;
  }
  return (
    <span className="flex items-center gap-2.5" dir="ltr">
      <LogoMark />
      <span className="text-lg font-bold tracking-tight text-white">
        Smart<span className="text-gradient">Nexera</span>
      </span>
    </span>
  );
}
