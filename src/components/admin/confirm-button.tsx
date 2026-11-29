"use client";

import type { ReactNode } from "react";

/** Submit button that asks for confirmation before a destructive action. */
export function ConfirmButton({ children, message = "Are you sure? This cannot be undone." }: { children: ReactNode; message?: string }) {
  return (
    <button
      type="submit"
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
      className="inline-flex items-center gap-2 rounded-lg border border-red-500/40 px-4 py-2 text-sm font-semibold text-red-400 hover:bg-red-500/10"
    >
      {children}
    </button>
  );
}
