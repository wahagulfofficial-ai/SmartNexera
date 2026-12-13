import type { WorkspaceDictionary } from "@/lib/workspace/i18n";

const AR: Record<string, string> = {
  validation: "يرجى التحقق من الحقول.",
  already_member: "هذا البريد عضو بالفعل في مساحة العمل.",
  only_owner_can_invite_admin: "المالك فقط يمكنه دعوة مسؤول.",
  cannot_change_own_role: "لا يمكنك تغيير صلاحيتك أو حالتك بنفسك.",
  owner_is_protected: "لا يمكن تغيير دور المالك هنا.",
  only_owner_manages_admins: "المالك فقط يدير المسؤولين.",
  email_not_verified: "يرجى تأكيد بريدك الإلكتروني أولاً.",
  already_in_workspace: "أنت عضو في مساحة عمل بالفعل.",
  duplicate_reference: "تم إرسال مرجع التحويل هذا من قبل.",
  too_many_pending: "لديك عدة دفعات قيد المراجعة. يرجى انتظار التأكيد.",
  payments_not_configured: "الدفع غير مُعد بعد. يرجى التواصل معنا.",
  suspended: "مساحة العمل موقوفة.",
};
const EN: Record<string, string> = {
  validation: "Please check the fields and try again.",
  already_member: "That email is already a member of this workspace.",
  only_owner_can_invite_admin: "Only the owner can invite an admin.",
  cannot_change_own_role: "You cannot change your own access role or status.",
  owner_is_protected: "The owner's role cannot be changed here.",
  only_owner_manages_admins: "Only the owner can manage admins.",
  email_not_verified: "Please verify your email first.",
  already_in_workspace: "You already belong to a workspace.",
  duplicate_reference: "That transfer reference was already submitted.",
  too_many_pending: "You have several payments waiting for review. Please wait for confirmation.",
  payments_not_configured: "Payments are not set up yet. Please contact us.",
  suspended: "This workspace is suspended.",
};

export function AppFlash({
  searchParams,
  t,
  locale,
}: {
  searchParams: Record<string, string | string[] | undefined>;
  t: WorkspaceDictionary["app"];
  locale: string;
}) {
  const error = typeof searchParams.error === "string" ? searchParams.error : null;
  if (error) {
    const map = locale === "ar" ? AR : EN;
    const msg = error === "forbidden" ? t.errors.forbidden : map[error] ?? t.errors.generic;
    return <p className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300" role="alert">{msg}</p>;
  }
  if (searchParams.submitted) return <p className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">{t.billing.submitted}</p>;
  if (searchParams.saved) return <p className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">{t.saved}</p>;
  return null;
}
