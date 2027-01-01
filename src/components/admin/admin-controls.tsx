"use client";

import { useTransition } from "react";
import {
  toggleRegistrationAction,
  toggleUserStatusAction,
} from "@/actions/admin";
import { Button } from "@/components/ui/button";

export function RegistrationToggleButton({ enabled }: { enabled: boolean }) {
  const [isPending, startTransition] = useTransition();

  return (
    <Button
      type="button"
      variant={enabled ? "outline" : "default"}
      disabled={isPending}
      onClick={() =>
        startTransition(async () => {
          await toggleRegistrationAction(!enabled);
        })
      }
    >
      {enabled ? "নতুন রেজিস্ট্রেশন বন্ধ করুন" : "নতুন রেজিস্ট্রেশন চালু করুন"}
    </Button>
  );
}

export function UserStatusButton({
  userId,
  status,
  disabled,
}: {
  userId: string;
  status: "active" | "suspended";
  disabled: boolean;
}) {
  const [isPending, startTransition] = useTransition();

  return (
    <Button
      type="button"
      size="sm"
      variant={status === "active" ? "outline" : "default"}
      disabled={disabled || isPending}
      onClick={() =>
        startTransition(async () => {
          await toggleUserStatusAction(
            userId,
            status === "active" ? "suspended" : "active",
          );
        })
      }
    >
      {status === "active" ? "স্থগিত করুন" : "পুনরায় চালু করুন"}
    </Button>
  );
}
