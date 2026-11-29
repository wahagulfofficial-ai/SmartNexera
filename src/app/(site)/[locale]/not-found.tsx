import Link from "next/link";
import { Container } from "@/components/ui/container";
import { buttonClass } from "@/components/ui/button";

export default function NotFound() {
  return (
    <Container className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <p className="text-7xl font-extrabold text-gradient">404</p>
      <h1 className="mt-4 text-2xl font-bold">Page not found · الصفحة غير موجودة</h1>
      <Link href="/" className={`${buttonClass()} mt-8`}>Home · الرئيسية</Link>
    </Container>
  );
}
