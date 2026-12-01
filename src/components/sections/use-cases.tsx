import { CalendarCheck, Clock, Home, Utensils } from "lucide-react";

const icons = [Utensils, CalendarCheck, Home, Clock];

export function UseCases({ items, note }: { items: { title: string; text: string }[]; note: string }) {
  return (
    <>
      <div className="grid gap-5 md:grid-cols-2">
        {items.map((u, i) => {
          const Icon = icons[i % icons.length];
          return (
            <div key={u.title} className="flex gap-4 rounded-3xl border border-white/10 bg-gradient-to-br from-white/[0.05] to-transparent p-6">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-cyan/10">
                <Icon className="h-6 w-6 text-cyan" />
              </span>
              <div>
                <h3 className="font-semibold text-white">{u.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">{u.text}</p>
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-6 text-center text-xs text-slate-500">{note}</p>
    </>
  );
}
