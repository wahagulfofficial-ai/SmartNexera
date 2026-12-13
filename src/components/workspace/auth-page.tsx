import { Suspense } from "react";
import { Container } from "@/components/ui/container";
import { AuthForm } from "./auth-form";
import type { WorkspaceDictionary } from "@/lib/workspace/i18n";
import { isSupabaseConfigured } from "@/lib/env";

export function AuthPage({ mode, locale, t, title, subtitle }: { mode: "sign-in" | "sign-up" | "forgot"; locale: string; t: WorkspaceDictionary["auth"]; title: string; subtitle?: string }) {
  return (
    <Container className="py-16 sm:py-24">
      <div className="mx-auto max-w-md rounded-2xl border border-white/10 bg-white/[0.03] p-6 sm:p-8">
        <h1 className="mb-2 text-2xl font-bold">{title}</h1>
        {subtitle && <p className="mb-6 text-sm text-slate-400">{subtitle}</p>}
        <Suspense>
          <AuthForm mode={mode} locale={locale} t={t} configured={isSupabaseConfigured()} />
        </Suspense>
      </div>
    </Container>
  );
}
