import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "../globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: { default: "AI SEO Manager | SmartNexera", template: "%s | SmartNexera SEO" },
  robots: { index: false, follow: false },
};

export default function SeoRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" dir="ltr" className={inter.variable}>
      <body className="min-h-screen bg-navy font-sans text-white">{children}</body>
    </html>
  );
}
