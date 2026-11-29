import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = { title: "404 | SmartNexera", robots: { index: false } };

export default function GlobalNotFound() {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col items-center justify-center bg-navy px-4 text-center font-sans text-white">
        <p className="text-7xl font-extrabold text-gradient">404</p>
        <h1 className="mt-4 text-2xl font-bold">Page not found · الصفحة غير موجودة</h1>
        <Link href="/en" className="mt-8 rounded-xl bg-gradient-to-r from-brand to-cyan px-6 py-3 font-semibold">
          Home
        </Link>
        <Link href="/ar" className="mt-3 text-cyan" dir="rtl">الرئيسية</Link>
      </body>
    </html>
  );
}
