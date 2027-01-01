"use client";

import { useTransition } from "react";
import { Archive, ArchiveRestore } from "lucide-react";
import { toggleAccountArchiveAction } from "@/actions/accounts";
import { Button } from "@/components/ui/button";
import { BN } from "@/i18n/bn";

export function AccountArchiveButton({
  accountId,
  isArchived,
}: {
  accountId: string;
  isArchived: boolean;
}) {
  const [isPending, startTransition] = useTransition();

  return (
    <Button
      type="button"
      variant="outline"
      disabled={isPending}
      onClick={() =>
        startTransition(async () => {
          await toggleAccountArchiveAction(accountId, !isArchived);
        })
      }
    >
      {isArchived ? (
        <ArchiveRestore className="h-4 w-4" />
      ) : (
        <Archive className="h-4 w-4" />
      )}
      <span>
        {isArchived ? BN.accounts.unarchiveButton : BN.accounts.archiveButton}
      </span>
    </Button>
  );
}
