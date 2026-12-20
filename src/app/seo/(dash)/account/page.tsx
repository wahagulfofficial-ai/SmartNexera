import type { Metadata } from "next";
import { requireOrg } from "@/lib/seo/context";
import { Card, PageHeader } from "@/components/seo/ui";
import { MfaSetup } from "@/components/seo/mfa";

export const metadata: Metadata = { title: "Account security" };

export default async function AccountPage() {
  const { user } = await requireOrg();
  return (
    <>
      <PageHeader title="Account security" />
      <div className="grid max-w-3xl gap-6">
        <Card>
          <p className="text-sm text-slate-400">Signed in as <strong className="text-white">{user.email}</strong>.</p>
        </Card>
        <Card>
          <h2 className="mb-3 font-semibold">Two-factor authentication (MFA)</h2>
          <MfaSetup />
        </Card>
      </div>
    </>
  );
}
