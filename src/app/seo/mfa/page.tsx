import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireSeoUser, sessionAal } from "@/lib/seo/context";
import { Card } from "@/components/seo/ui";
import { MfaGate } from "@/components/seo/mfa";
import { LogoMark } from "@/components/ui/logo";

export const metadata: Metadata = { title: "Two-factor sign-in" };
export const dynamic = "force-dynamic";

export default async function MfaPage({ searchParams }: PageProps<"/seo/mfa">) {
  const sp = await searchParams;
  await requireSeoUser();
  const aal = await sessionAal();
  if (aal.current === "aal2") redirect("/seo");
  const hasFactor = aal.next === "aal2";
  return (
    <main className="mx-auto max-w-md p-6 sm:py-16">
      <div className="mb-6 flex items-center gap-3"><LogoMark className="h-10 w-10" /><h1 className="text-xl font-bold">Two-factor sign-in</h1></div>
      <Card>
        {hasFactor
          ? <p className="mb-4 text-sm text-slate-400">Your account is protected with an authenticator app. Enter the current code to open the SEO dashboard.</p>
          : <p className="mb-4 text-sm text-slate-400">{sp.required ? "Your organization requires two-factor authentication. " : ""}Set up an authenticator app to continue. You will enter a code from it each time you sign in.</p>}
        <MfaGate hasFactor={hasFactor} />
      </Card>
    </main>
  );
}
