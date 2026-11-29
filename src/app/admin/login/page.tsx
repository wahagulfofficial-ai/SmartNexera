import { Suspense } from "react";
import { LoginForm } from "./login-form";
import { LogoMark } from "@/components/ui/logo";

export const metadata = { title: "Admin login" };

export default function LoginPage() {
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-white/[0.03] p-8">
        <div className="mb-6 flex items-center gap-3">
          <LogoMark />
          <div>
            <p className="font-bold">SmartNexera</p>
            <p className="text-xs text-slate-400">Admin dashboard</p>
          </div>
        </div>
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
    </div>
  );
}
