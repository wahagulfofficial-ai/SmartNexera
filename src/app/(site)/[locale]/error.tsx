"use client";

import { useEffect } from "react";
import { Container } from "@/components/ui/container";
import { buttonClass } from "@/components/ui/button";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <Container className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <h1 className="text-2xl font-bold">Something went wrong · حدث خطأ ما</h1>
      <button type="button" onClick={reset} className={`${buttonClass()} mt-8`}>Try again · حاول مجدداً</button>
    </Container>
  );
}
