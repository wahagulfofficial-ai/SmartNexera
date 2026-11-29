import { createElement } from "react";
import { getIcon } from "@/lib/icons";

/** Renders a Lucide icon by its registry name (see lib/icons.ts). */
export function DynamicIcon({ name, className }: { name?: string | null; className?: string }) {
  return createElement(getIcon(name), { className, "aria-hidden": true });
}
