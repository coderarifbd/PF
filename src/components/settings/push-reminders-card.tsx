"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { BN } from "@/i18n/bn";
import {
  isPushOn,
  isPushSupported,
  turnPushOff,
  turnPushOn,
} from "@/lib/push-client";

export function PushRemindersCard({
  userId,
  publicKey,
}: {
  userId: string;
  publicKey: string;
}) {
  const [state, setState] = useState<"loading" | "unsupported" | "on" | "off">(
    "loading",
  );
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isPushSupported()) {
      setState("unsupported");
      return;
    }
    isPushOn(userId)
      .then((on) => setState(on ? "on" : "off"))
      .catch(() => setState("off"));
  }, [userId]);

  async function toggle() {
    setIsBusy(true);
    setError(null);
    if (state === "on") {
      await turnPushOff();
      setState("off");
    } else {
      const result = await turnPushOn(userId, publicKey);
      if (result === "on") setState("on");
      else {
        setError(
          result === "blocked" ? BN.push.blocked : BN.push.failed,
        );
      }
    }
    setIsBusy(false);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{BN.push.title}</CardTitle>
        <CardDescription>{BN.push.hint}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {state === "unsupported" ? (
          <p className="text-muted-foreground">{BN.push.unsupported}</p>
        ) : (
          <>
            {state === "on" ? (
              <p role="status" className="text-primary">
                {BN.push.isOn}
              </p>
            ) : null}
            <Button
              type="button"
              variant={state === "on" ? "outline" : "default"}
              disabled={isBusy || state === "loading"}
              onClick={() => void toggle()}
            >
              {state === "on" ? (
                <BellOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Bell className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{state === "on" ? BN.push.turnOff : BN.push.turnOn}</span>
            </Button>
          </>
        )}
        {error ? (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
