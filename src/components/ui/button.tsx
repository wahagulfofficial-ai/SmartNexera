import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

type Variant = "primary" | "secondary" | "whatsapp" | "ghost";

const styles: Record<Variant, string> = {
  primary:
    "bg-gradient-to-r from-brand to-cyan text-white shadow-lg shadow-brand/30 hover:shadow-cyan/30 hover:brightness-110",
  secondary: "glass text-white hover:bg-white/10",
  whatsapp: "bg-[#25D366] text-navy hover:bg-[#1ebe5b]",
  ghost: "text-cyan hover:text-white",
};

export function buttonClass(variant: Variant = "primary", size: "md" | "lg" = "md") {
  const sizing = size === "lg" ? "px-6 py-3.5 text-base" : "px-5 py-2.5 text-sm";
  return `inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition duration-200 ${sizing} ${styles[variant]}`;
}

type Props = Omit<ComponentProps<typeof Link>, "className"> & {
  variant?: Variant;
  size?: "md" | "lg";
  className?: string;
  children: ReactNode;
};

export function ButtonLink({ variant = "primary", size = "md", className = "", children, ...props }: Props) {
  const external = typeof props.href === "string" && /^https?:/.test(props.href);
  return (
    <Link
      {...props}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className={`${buttonClass(variant, size)} ${className}`}
    >
      {children}
    </Link>
  );
}
