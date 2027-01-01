"use client";

import { useActionState, useState, useTransition } from "react";
import {
  Archive,
  ArchiveRestore,
  GitMerge,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  createCategoryAction,
  deleteCategoryAction,
  mergeCategoryAction,
  seedDefaultCategoriesAction,
  toggleCategoryArchiveAction,
  updateCategoryAction,
} from "@/actions/categories";
import type { ActionResult } from "@/actions/accounts";
import type { CategoryWithUsage } from "@/dal/categories";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BN } from "@/i18n/bn";
import { cn } from "@/lib/utils";

const initialState: ActionResult = { status: "idle" };

const COLOR_PRESETS = [
  "#0f766e",
  "#ea580c",
  "#2563eb",
  "#7c3aed",
  "#dc2626",
  "#15803d",
  "#db2777",
  "#64748b",
];

export function CategoriesManager({
  categories,
}: {
  categories: CategoryWithUsage[];
}) {
  const [activeKind, setActiveKind] = useState<"expense" | "income">("expense");
  const [showAdd, setShowAdd] = useState(false);
  const [editingCat, setEditingCat] = useState<CategoryWithUsage | null>(null);
  const [mergingCat, setMergingCat] = useState<CategoryWithUsage | null>(null);
  const [feedback, setFeedback] = useState<ActionResult | null>(null);
  const [isMutating, startTransition] = useTransition();

  const [createState, createAction, isCreating] = useActionState(
    async (prev: ActionResult, fd: FormData) => {
      const res = await createCategoryAction(prev, fd);
      if (res.status === "success") {
        setShowAdd(false);
      }
      return res;
    },
    initialState,
  );

  const [editState, editAction, isEditing] = useActionState(
    async (prev: ActionResult, fd: FormData) => {
      const res = await updateCategoryAction(prev, fd);
      if (res.status === "success") {
        setEditingCat(null);
      }
      return res;
    },
    initialState,
  );

  const [mergeState, mergeAction, isMerging] = useActionState(
    async (prev: ActionResult, fd: FormData) => {
      const res = await mergeCategoryAction(prev, fd);
      if (res.status === "success") {
        setMergingCat(null);
      }
      return res;
    },
    initialState,
  );

  const filtered = categories.filter((c) => c.kind === activeKind);
  const parents = filtered.filter((c) => c.parentId === null);
  const childrenByParent = new Map<string, CategoryWithUsage[]>();
  for (const c of filtered) {
    if (c.parentId) {
      const list = childrenByParent.get(c.parentId) ?? [];
      list.push(c);
      childrenByParent.set(c.parentId, list);
    }
  }

  const activeParentOptions = parents.filter((p) => !p.isArchived);

  function renderCategoryRow(cat: CategoryWithUsage, isSub: boolean) {
    const canDelete = cat.usageCount === 0 && cat.childCount === 0;

    return (
      <div
        key={cat.id}
        className={cn(
          "flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5",
          isSub && "ml-6 bg-muted/20",
          cat.isArchived && "opacity-60",
        )}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="h-3.5 w-3.5 shrink-0 rounded-full"
            style={{ backgroundColor: cat.color }}
            aria-hidden="true"
          />
          <span className="truncate font-medium text-foreground">
            {cat.name}
          </span>
          {isSub ? (
            <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
              {BN.categories.subCategoryBadge}
            </span>
          ) : null}
          {cat.isArchived ? (
            <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
              {BN.categories.archivedBadge}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="সম্পাদনা"
            onClick={() => {
              setEditingCat(cat);
              setMergingCat(null);
            }}
          >
            <Pencil className="h-4 w-4" />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={BN.categories.mergeButton}
            title={BN.categories.mergeButton}
            onClick={() => {
              setMergingCat(cat);
              setEditingCat(null);
            }}
          >
            <GitMerge className="h-4 w-4" />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={isMutating}
            aria-label={
              cat.isArchived
                ? BN.categories.unarchiveButton
                : BN.categories.archiveButton
            }
            title={
              cat.isArchived
                ? BN.categories.unarchiveButton
                : BN.categories.archiveButton
            }
            onClick={() =>
              startTransition(async () => {
                const res = await toggleCategoryArchiveAction(
                  cat.id,
                  !cat.isArchived,
                );
                setFeedback(res);
              })
            }
          >
            {cat.isArchived ? (
              <ArchiveRestore className="h-4 w-4" />
            ) : (
              <Archive className="h-4 w-4" />
            )}
          </Button>

          {canDelete ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={isMutating}
              aria-label={BN.categories.deleteButton}
              title={BN.categories.deleteButton}
              onClick={() =>
                startTransition(async () => {
                  const res = await deleteCategoryAction(cat.id);
                  setFeedback(res);
                })
              }
            >
              <Trash2 className="h-4 w-4 text-destructive" />
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Tabs + Add Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-border bg-card p-1">
          <button
            type="button"
            onClick={() => setActiveKind("expense")}
            className={cn(
              "min-h-[40px] rounded-md px-4 text-sm font-medium transition-colors cursor-pointer",
              activeKind === "expense"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {BN.categories.expenseTab}
          </button>
          <button
            type="button"
            onClick={() => setActiveKind("income")}
            className={cn(
              "min-h-[40px] rounded-md px-4 text-sm font-medium transition-colors cursor-pointer",
              activeKind === "income"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {BN.categories.incomeTab}
          </button>
        </div>

        <div className="flex items-center gap-2">
          {categories.length === 0 ? (
            <Button
              type="button"
              variant="outline"
              disabled={isMutating}
              onClick={() =>
                startTransition(async () => {
                  const res = await seedDefaultCategoriesAction();
                  setFeedback(res);
                })
              }
            >
              {BN.categories.seedDefaultsButton}
            </Button>
          ) : null}
          <Button type="button" onClick={() => setShowAdd((v) => !v)}>
            <Plus className="h-4 w-4" />
            <span>{BN.categories.addCategory}</span>
          </Button>
        </div>
      </div>

      {feedback?.message ? (
        <div
          role={feedback.status === "error" ? "alert" : "status"}
          className={cn(
            "rounded-lg border px-3.5 py-2.5 text-sm",
            feedback.status === "error"
              ? "border-destructive/30 bg-destructive/10 text-destructive"
              : "border-primary/30 bg-primary/10 text-foreground",
          )}
        >
          {feedback.message}
        </div>
      ) : null}

      {/* Add Category Form */}
      {showAdd ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-lg">
              {BN.categories.addCategory}
            </CardTitle>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setShowAdd(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </CardHeader>
          <CardContent>
            <form action={createAction} className="space-y-4">
              <input type="hidden" name="kind" value={activeKind} />
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="cat-name">{BN.categories.nameLabel}</Label>
                  <Input
                    id="cat-name"
                    name="name"
                    required
                    placeholder={BN.categories.namePlaceholder}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cat-parent">
                    {BN.categories.parentLabel}
                  </Label>
                  <select
                    id="cat-parent"
                    name="parentId"
                    defaultValue=""
                    className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground"
                  >
                    <option value="">{BN.categories.parentNone}</option>
                    {activeParentOptions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>{BN.categories.colorLabel}</Label>
                <div className="flex flex-wrap gap-2">
                  {COLOR_PRESETS.map((color, idx) => (
                    <label key={color} className="cursor-pointer">
                      <input
                        type="radio"
                        name="color"
                        value={color}
                        defaultChecked={idx === 0}
                        className="peer sr-only"
                      />
                      <span
                        className="block h-8 w-8 rounded-full border-2 border-transparent peer-checked:border-foreground"
                        style={{ backgroundColor: color }}
                      />
                    </label>
                  ))}
                </div>
              </div>

              {createState.status === "error" && createState.message ? (
                <p className="text-sm text-destructive">{createState.message}</p>
              ) : null}

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setShowAdd(false)}
                >
                  {BN.app.cancel}
                </Button>
                <Button type="submit" disabled={isCreating}>
                  {isCreating ? BN.app.loading : BN.app.save}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {/* Edit Category Panel */}
      {editingCat ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-lg">
              ক্যাটাগরি সম্পাদনা: {editingCat.name}
            </CardTitle>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setEditingCat(null)}
            >
              <X className="h-4 w-4" />
            </Button>
          </CardHeader>
          <CardContent>
            <form action={editAction} className="space-y-4">
              <input type="hidden" name="categoryId" value={editingCat.id} />
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="edit-cat-name">
                    {BN.categories.nameLabel}
                  </Label>
                  <Input
                    id="edit-cat-name"
                    name="name"
                    defaultValue={editingCat.name}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>{BN.categories.colorLabel}</Label>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {COLOR_PRESETS.map((color) => (
                      <label key={color} className="cursor-pointer">
                        <input
                          type="radio"
                          name="color"
                          value={color}
                          defaultChecked={editingCat.color === color}
                          className="peer sr-only"
                        />
                        <span
                          className="block h-8 w-8 rounded-full border-2 border-transparent peer-checked:border-foreground"
                          style={{ backgroundColor: color }}
                        />
                      </label>
                    ))}
                  </div>
                </div>
              </div>
              {editState.status === "error" && editState.message ? (
                <p className="text-sm text-destructive">{editState.message}</p>
              ) : null}
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setEditingCat(null)}
                >
                  {BN.app.cancel}
                </Button>
                <Button type="submit" disabled={isEditing}>
                  {isEditing ? BN.app.loading : BN.app.save}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {/* Merge Category Panel */}
      {mergingCat ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-lg">
              {BN.categories.mergeTitle}: {mergingCat.name}
            </CardTitle>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setMergingCat(null)}
            >
              <X className="h-4 w-4" />
            </Button>
          </CardHeader>
          <CardContent>
            <p className="mb-4 text-sm text-muted-foreground">
              {BN.categories.mergeSubtitle}
            </p>
            <form action={mergeAction} className="space-y-4">
              <input
                type="hidden"
                name="sourceCategoryId"
                value={mergingCat.id}
              />
              <div className="space-y-1.5">
                <Label htmlFor="merge-target">
                  {BN.categories.mergeTargetLabel}
                </Label>
                <select
                  id="merge-target"
                  name="targetCategoryId"
                  required
                  className="flex min-h-[44px] w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground"
                >
                  {filtered
                    .filter((c) => c.id !== mergingCat.id && !c.isArchived)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>
              {mergeState.status === "error" && mergeState.message ? (
                <p className="text-sm text-destructive">{mergeState.message}</p>
              ) : null}
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setMergingCat(null)}
                >
                  {BN.app.cancel}
                </Button>
                <Button type="submit" disabled={isMerging}>
                  {isMerging ? BN.app.loading : BN.categories.mergeConfirm}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {/* Category List */}
      {parents.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            {BN.categories.emptyTitle}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {parents.map((parent) => {
            const subs = childrenByParent.get(parent.id) ?? [];
            return (
              <div key={parent.id} className="space-y-1.5">
                {renderCategoryRow(parent, false)}
                {subs.map((sub) => renderCategoryRow(sub, true))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
