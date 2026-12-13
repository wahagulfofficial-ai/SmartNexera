import type { Metadata } from "next";
import { Inter, Noto_Kufi_Arabic } from "next/font/google";
import "../globals.css";
import { getDir } from "@/lib/i18n/config";
import { getAppLocale } from "@/lib/workspace/context";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const arabic = Noto_Kufi_Arabic({ subsets: ["arabic"], variable: "--font-noto-arabic", display: "swap" });

export const metadata: Metadata = {
  title: { default: "SmartNexera AI Assistant", template: "%s | SmartNexera" },
  robots: { index: false, follow: false },
};

export default async function AppRootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getAppLocale();
  return (
    <html lang={locale} dir={getDir(locale)} className={`${inter.variable} ${arabic.variable}`}>
      <body className="min-h-screen bg-navy font-sans text-white">{children}</body>
    </html>
  );
}
