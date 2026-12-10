import { requirePermission } from "@/lib/admin/auth";
import { PageHeader } from "@/components/admin/ui";
import { AssistantChat } from "./assistant-chat";

export const metadata = { title: "AI Sales Assistant" };
export const maxDuration = 60;

export default async function AssistantPage() {
  await requirePermission("crm.read");
  return (
    <>
      <PageHeader title="AI Sales Assistant" />
      <p className="mb-6 max-w-3xl text-sm text-slate-400">
        Ask about your leads and pipeline, get follow-up priorities, and have messages drafted in English or Arabic. The assistant only reads your CRM: it
        never sends messages or changes records, and it respects opt-outs.
      </p>
      <AssistantChat configured={Boolean(process.env.ANTHROPIC_API_KEY)} />
    </>
  );
}
