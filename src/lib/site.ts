export const siteConfig = {
  name: "SmartNexera",
  tagline: "Your Business. Smarter with AI.",
  url: (process.env.NEXT_PUBLIC_SITE_URL || "https://smartnexera.com").replace(/\/$/, ""),
  defaultWhatsApp: (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "97450063073").replace(/\D/g, ""),
  colors: {
    navy: "#0B1020",
    blue: "#2563EB",
    cyan: "#00D4FF",
    white: "#FFFFFF",
  },
} as const;

/** Stable schema.org id so every page's structured data points to the same organization. */
export const organizationId = `${siteConfig.url}/#organization`;
