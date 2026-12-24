"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** The floating WhatsApp and chat buttons would cover the translator's microphone buttons on phones. */
export function FloatingActions({ children }: { children: ReactNode }) {
  return /^\/[a-z]{2}\/talk\/?$/.test(usePathname() ?? "") ? null : children;
}
