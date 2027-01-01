"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdminUser } from "@/dal/context";
import {
  setRegistrationEnabledAsAdmin,
  setUserStatusAsAdmin,
} from "@/dal/admin";
import type { ActionResult } from "./accounts";

export async function toggleUserStatusAction(
  targetUserId: string,
  nextStatus: "active" | "suspended",
): Promise<ActionResult> {
  const id = z.string().uuid().safeParse(targetUserId);
  const st = z.enum(["active", "suspended"]).safeParse(nextStatus);
  if (!id.success || !st.success) {
    return { status: "error", message: "অনুরোধ সঠিক নয়।" };
  }

  const admin = await requireAdminUser();
  const res = await setUserStatusAsAdmin({
    adminUserId: admin.id,
    targetUserId: id.data,
    status: st.data,
  });

  if (!res.ok) {
    return { status: "error", message: "ব্যবহারকারীর স্ট্যাটাস পরিবর্তন করা যায়নি।" };
  }

  revalidatePath("/admin");
  return { status: "success", message: "স্ট্যাটাস আপডেট হয়েছে।" };
}

export async function toggleRegistrationAction(
  enabled: boolean,
): Promise<ActionResult> {
  const admin = await requireAdminUser();
  await setRegistrationEnabledAsAdmin({
    adminUserId: admin.id,
    enabled: Boolean(enabled),
  });
  revalidatePath("/admin");
  return { status: "success" };
}
