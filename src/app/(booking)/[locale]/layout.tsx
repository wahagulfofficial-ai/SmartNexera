import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Inter, Noto_Kufi_Arabic } from "next/font/google";
import "../../globals.css";
import { getDir, isLocale } from "@/lib/i18n/config";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const arabic = Noto_Kufi_Arabic({ subsets: ["arabic"], variable: "--font-noto-arabic", display: "swap" });

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Booking pages belong to the salon, so they have no SmartNexera menu, chat or WhatsApp button. */
export default async function BookingLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return (
    <html lang={locale} dir={getDir(locale)} className={`${inter.variable} ${arabic.variable}`}>
      <body className="min-h-screen bg-navy font-sans text-white">{children}</body>
    </html>
  );
}
