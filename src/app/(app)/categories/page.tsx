import type { Metadata } from "next";
import { requireActiveUser } from "@/dal/context";
import { listCategoriesWithUsage } from "@/dal/categories";
import { CategoriesManager } from "@/components/categories/categories-manager";
import { BN } from "@/i18n/bn";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: BN.categories.title,
  robots: { index: false, follow: false },
};

export default async function CategoriesPage() {
  const user = await requireActiveUser();
  const categories = await listCategoriesWithUsage(user);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {BN.categories.title}
        </h1>
        <p className="text-sm text-muted-foreground">
          {BN.categories.subtitle}
        </p>
      </div>

      <CategoriesManager categories={categories} />
    </div>
  );
}
