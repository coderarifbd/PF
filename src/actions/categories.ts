"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  createCategory,
  deleteCategoryIfUnused,
  ensureDefaultCategories,
  mergeCategories,
  setCategoryArchived,
  updateCategory,
} from "@/dal/categories";
import { BN } from "@/i18n/bn";
import type { ActionResult } from "./accounts";

const createCategorySchema = z.object({
  name: z.string().trim().min(1, "ক্যাটাগরির নাম লিখুন।").max(60),
  kind: z.enum(["income", "expense"]),
  parentId: z.string().uuid().optional().or(z.literal("")),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});

const updateCategorySchema = z.object({
  categoryId: z.string().uuid(),
  name: z.string().trim().min(1, "ক্যাটাগরির নাম লিখুন।").max(60),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});

const mergeCategorySchema = z.object({
  sourceCategoryId: z.string().uuid(),
  targetCategoryId: z.string().uuid(),
});

export async function createCategoryAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = createCategorySchema.safeParse({
    name: formData.get("name"),
    kind: formData.get("kind"),
    parentId: formData.get("parentId") || "",
    color: formData.get("color") || "#0f766e",
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? BN.auth.genericError,
    };
  }

  try {
    await createCategory({
      name: parsed.data.name,
      kind: parsed.data.kind,
      parentId: parsed.data.parentId || null,
      color: parsed.data.color,
    });
    revalidatePath("/categories");
    return { status: "success", message: "ক্যাটাগরি যোগ করা হয়েছে।" };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function updateCategoryAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = updateCategorySchema.safeParse({
    categoryId: formData.get("categoryId"),
    name: formData.get("name"),
    color: formData.get("color") || "#0f766e",
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? BN.auth.genericError,
    };
  }

  try {
    const updated = await updateCategory(parsed.data.categoryId, {
      name: parsed.data.name,
      color: parsed.data.color,
    });
    if (!updated) {
      return { status: "error", message: "ক্যাটাগরি পাওয়া যায়নি।" };
    }
    revalidatePath("/categories");
    return { status: "success", message: "ক্যাটাগরি আপডেট হয়েছে।" };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function toggleCategoryArchiveAction(
  categoryId: string,
  isArchived: boolean,
): Promise<ActionResult> {
  const idParsed = z.string().uuid().safeParse(categoryId);
  if (!idParsed.success) {
    return { status: "error", message: "ক্যাটাগরি পাওয়া যায়নি।" };
  }

  try {
    const updated = await setCategoryArchived(idParsed.data, isArchived);
    if (!updated) {
      return { status: "error", message: "ক্যাটাগরি পাওয়া যায়নি।" };
    }
    revalidatePath("/categories");
    return {
      status: "success",
      message: isArchived
        ? "ক্যাটাগরি আর্কাইভ করা হয়েছে।"
        : "ক্যাটাগরি পুনরায় চালু করা হয়েছে।",
    };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function deleteCategoryAction(
  categoryId: string,
): Promise<ActionResult> {
  const idParsed = z.string().uuid().safeParse(categoryId);
  if (!idParsed.success) {
    return { status: "error", message: "ক্যাটাগরি পাওয়া যায়নি।" };
  }

  try {
    const result = await deleteCategoryIfUnused(idParsed.data);
    if (!result.ok) {
      if (result.reason === "IN_USE") {
        return { status: "error", message: BN.categories.inUseCannotDelete };
      }
      return { status: "error", message: "ক্যাটাগরি পাওয়া যায়নি।" };
    }
    revalidatePath("/categories");
    return { status: "success", message: "ক্যাটাগরি মুছে ফেলা হয়েছে।" };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function mergeCategoryAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = mergeCategorySchema.safeParse({
    sourceCategoryId: formData.get("sourceCategoryId"),
    targetCategoryId: formData.get("targetCategoryId"),
  });

  if (!parsed.success) {
    return { status: "error", message: "সঠিক লক্ষ্য ক্যাটাগরি নির্বাচন করুন।" };
  }

  try {
    const result = await mergeCategories(
      parsed.data.sourceCategoryId,
      parsed.data.targetCategoryId,
    );
    if (!result.ok) {
      return { status: "error", message: "একই ধরনের অন্য একটি ক্যাটাগরি বেছে নিন।" };
    }
    revalidatePath("/categories");
    return { status: "success", message: "ক্যাটাগরি সফলভাবে একত্র করা হয়েছে।" };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}

export async function seedDefaultCategoriesAction(): Promise<ActionResult> {
  try {
    await ensureDefaultCategories();
    revalidatePath("/categories");
    return { status: "success", message: "ডিফল্ট ক্যাটাগরি যোগ করা হয়েছে।" };
  } catch {
    return { status: "error", message: BN.auth.genericError };
  }
}
