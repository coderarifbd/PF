"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BN } from "@/i18n/bn";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Log only non-sensitive error digest, never user notes or amounts
    if (error.digest) {
      console.error("App route error digest:", error.digest);
    }
  }, [error.digest]);

  return (
    <div className="mx-auto max-w-md py-12">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">কিছু একটা সমস্যা হয়েছে</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন। আপনার কোনো ডেটা হারিয়ে
            যায়নি।
          </p>
          <Button type="button" onClick={reset}>
            {BN.app.retry}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
