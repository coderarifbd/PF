export interface DefaultCategorySeed {
  name: string;
  kind: "expense" | "income";
  icon: string;
  color: string;
  subCategories?: Array<{ name: string; icon: string; color: string }>;
}

/**
 * Exact default categories from PROJECT.md Section 8.3.
 * Copied per user on first-time setup so each user owns and edits their own copy.
 */
export const DEFAULT_CATEGORIES: readonly DefaultCategorySeed[] = [
  // Expense categories
  {
    name: "বাজার ও খাবার",
    kind: "expense",
    icon: "shopping-basket",
    color: "#ea580c",
  },
  {
    name: "বাসা ও বিল",
    kind: "expense",
    icon: "home",
    color: "#2563eb",
    subCategories: [
      { name: "বিদ্যুৎ", icon: "zap", color: "#eab308" },
      { name: "গ্যাস", icon: "flame", color: "#f97316" },
      { name: "পানি", icon: "droplets", color: "#0284c7" },
    ],
  },
  {
    name: "মোবাইল ও ইন্টারনেট",
    kind: "expense",
    icon: "wifi",
    color: "#7c3aed",
  },
  {
    name: "যাতায়াত",
    kind: "expense",
    icon: "bus",
    color: "#0891b2",
  },
  {
    name: "চিকিৎসা",
    kind: "expense",
    icon: "heart-pulse",
    color: "#dc2626",
  },
  {
    name: "বাচ্চাদের খরচ",
    kind: "expense",
    icon: "baby",
    color: "#db2777",
  },
  {
    name: "পড়াশোনা",
    kind: "expense",
    icon: "graduation-cap",
    color: "#4f46e5",
  },
  {
    name: "পোশাক",
    kind: "expense",
    icon: "shirt",
    color: "#9333ea",
  },
  {
    name: "পরিবারকে দেওয়া",
    kind: "expense",
    icon: "users",
    color: "#0d9488",
  },
  {
    name: "দান ও উপহার",
    kind: "expense",
    icon: "gift",
    color: "#e11d48",
  },
  {
    name: "কাজের খরচ",
    kind: "expense",
    icon: "briefcase",
    color: "#475569",
  },
  {
    name: "বিনোদন",
    kind: "expense",
    icon: "film",
    color: "#c026d3",
  },
  {
    name: "ফি ও চার্জ",
    kind: "expense",
    icon: "receipt",
    color: "#b45309",
  },
  {
    name: "অন্যান্য",
    kind: "expense",
    icon: "more-horizontal",
    color: "#64748b",
  },

  // Income categories
  {
    name: "বেতন",
    kind: "income",
    icon: "banknote",
    color: "#15803d",
  },
  {
    name: "ফ্রিল্যান্সিং",
    kind: "income",
    icon: "laptop",
    color: "#0f766e",
  },
  {
    name: "ব্যবসা থেকে নেওয়া",
    kind: "income",
    icon: "store",
    color: "#047857",
  },
  {
    name: "ভাড়া",
    kind: "income",
    icon: "building-2",
    color: "#0369a1",
  },
  {
    name: "উপহার",
    kind: "income",
    icon: "gift",
    color: "#7e22ce",
  },
  {
    name: "অন্যান্য",
    kind: "income",
    icon: "plus-circle",
    color: "#475569",
  },
] as const;
