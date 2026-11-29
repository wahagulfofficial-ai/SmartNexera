import { Container } from "../ui/container";

export function PageHero({ eyebrow, title, text, children }: { eyebrow?: string; title: string; text?: string; children?: React.ReactNode }) {
  return (
    <section className="relative overflow-hidden border-b border-white/5">
      <div className="bg-grid pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black_20%,transparent_70%)]" />
      <div className="pointer-events-none absolute -top-32 start-1/2 h-80 w-[700px] -translate-x-1/2 rounded-full bg-brand/20 blur-[100px] rtl:translate-x-1/2" />
      <Container className="relative py-16 text-center sm:py-20">
        {eyebrow && <p className="mb-3 text-sm font-semibold uppercase tracking-wider text-cyan">{eyebrow}</p>}
        <h1 className="mx-auto max-w-4xl text-4xl font-extrabold tracking-tight sm:text-5xl">{title}</h1>
        {text && <p className="mx-auto mt-5 max-w-2xl text-lg text-slate-300">{text}</p>}
        {children}
      </Container>
    </section>
  );
}
