export function ProcessSteps({ steps }: { steps: { title: string; text: string }[] }) {
  return (
    <ol className="relative grid gap-5 md:grid-cols-5">
      <div className="pointer-events-none absolute inset-x-8 top-6 hidden h-px bg-gradient-to-r from-brand/0 via-cyan/40 to-brand/0 md:block" aria-hidden="true" />
      {steps.map((s, i) => (
        <li key={s.title} className="relative rounded-3xl border border-white/10 bg-navy-800/60 p-5">
          <span className="relative mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-brand to-cyan text-lg font-bold shadow-lg shadow-brand/30">
            {i + 1}
          </span>
          <h3 className="font-semibold text-white">{s.title}</h3>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">{s.text}</p>
        </li>
      ))}
    </ol>
  );
}
