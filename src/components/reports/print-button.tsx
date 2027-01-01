"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BN } from "@/i18n/bn";

export function PrintButton() {
  return (
    <Button
      type="button"
      onClick={() => window.print()}
      className="no-print"
    >
      <Printer className="h-4 w-4" />
      <span>{BN.reports.printNowButton}</span>
    </Button>
  );
}
