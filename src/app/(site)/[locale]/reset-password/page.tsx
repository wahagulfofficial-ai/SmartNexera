import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { getWorkspaceDictionary } from "@/lib/workspace/i18n";
import { Container } from "@/components/ui/container";
import { ResetPassword } from "@/components/workspace/reset-password";

export async function generateMetadata({ params }: PageProps<"/[locale]/reset-password">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: getWorkspaceDictionary(locale).auth.forgotTitle, robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default async function Page({ params }: PageProps<"/[locale]/reset-password">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getWorkspaceDictionary(locale);
  const { newPassword, savePassword, passwordSaved } = dict.app.account;
  return (
    <Container className="py-16 sm:py-24">
      <div className="mx-auto max-w-md rounded-2xl border border-white/10 bg-white/[0.03] p-6 sm:p-8">
        <h1 className="mb-2 text-2xl font-bold">{dict.auth.forgotTitle}</h1>
        <ResetPassword locale={locale} t={dict.auth} labels={{ newPassword, savePassword, passwordSaved }} />
      </div>
    </Container>
  );
}
