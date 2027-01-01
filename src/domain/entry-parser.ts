import { parseMoneyInputToMinor, toEnglishDigits } from "./format";

/**
 * Turns a pasted wallet/bank SMS or a short line such as "বাজার ৫০০ বিকাশ" into
 * form values. Runs in the browser: the raw text is never sent to the server,
 * and the user always reviews the form before saving.
 */
export interface ParserAccount {
  id: string;
  name: string;
  type: string;
  currency: string;
}

export interface ParserCategory {
  id: string;
  name: string;
  kind: "income" | "expense";
  parentId: string | null;
}

export interface ParseContext {
  accounts: ParserAccount[];
  categories: ParserCategory[];
  /** Today in Asia/Dhaka, YYYY-MM-DD */
  today: string;
}

export interface ParsedEntry {
  mode: "expense" | "income" | "transfer";
  amount: string;
  fee: string;
  note: string;
  dhakaDate: string;
  /** null = not recognised, or more than one account fits */
  accountId: string | null;
  toAccountId: string | null;
  categoryId: string | null;
  /** Transaction ID from an SMS, used to block adding the same SMS twice */
  trxId: string | null;
}

export type ParseResult =
  | { ok: true; entry: ParsedEntry }
  | { ok: false; reason: "EMPTY" | "SECRET" | "NO_AMOUNT" | "UNKNOWN_SMS" };

function normalize(text: string): string {
  return toEnglishDigits(text.normalize("NFC")).toLowerCase();
}

function minorToInput(minor: number): string {
  return `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, "0")}`;
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const SUFFIXES = ["", "ে", "ের", "র", "এ", "তে", "টা", "কে", "য়", "ায়"].map(
  (s) => s.normalize("NFC"),
);

/** Whole-word match that allows common Bangla endings: "বাজার" fits "বাজারে". */
function wordMatches(token: string, keyword: string): boolean {
  const k = normalize(keyword);
  return SUFFIXES.some((s) => token === k + s);
}

const ACCOUNT_WORDS: Record<string, string[]> = {
  bkash: ["বিকাশ", "bkash", "bikash"],
  nagad: ["নগদ", "nagad"],
  rocket: ["রকেট", "rocket"],
  cash: ["ক্যাশ", "cash", "হাতে", "নগদ"],
  bank: ["ব্যাংক", "ব্যাঙ্ক", "bank"],
  credit_card: ["কার্ড", "card"],
  payoneer: ["পেওনিয়ার", "payoneer"],
  binance: ["বাইনান্স", "binance"],
  savings: ["সঞ্চয়", "savings"],
};

/** Everyday words -> a word that appears in the default category names. */
const CATEGORY_HINTS: Array<[category: string, words: string[]]> = [
  ["বাজার", ["bazar", "bajar", "চাল", "ডাল", "মাছ", "মাংস", "সবজি", "চা", "cha", "নাস্তা", "nasta", "খাওয়া", "লাঞ্চ", "lunch", "ডিনার", "dinner", "রেস্টুরেন্ট", "food", "মুদি", "কাঁচাবাজার"]],
  ["যাতায়াত", ["রিকশা", "রিক্সা", "rickshaw", "riksha", "বাস", "bus", "সিএনজি", "cng", "উবার", "uber", "পাঠাও", "pathao", "ট্রেন", "train", "মেট্রো", "metro", "তেল", "পেট্রোল", "transport"]],
  ["মোবাইল", ["রিচার্জ", "recharge", "ফ্লেক্সিলোড", "flexiload", "ওয়াইফাই", "wifi", "internet", "mobile", "mb"]],
  ["বিদ্যুৎ", ["কারেন্ট", "current", "electricity", "ডেসকো", "desco", "dpdc"]],
  ["গ্যাস", ["gas", "সিলিন্ডার", "তিতাস"]],
  ["পানি", ["ওয়াসা", "wasa", "water"]],
  ["বাসা", ["rent", "বাড়িভাড়া", "basa"]],
  ["চিকিৎসা", ["ওষুধ", "ঔষধ", "medicine", "ডাক্তার", "doctor", "হাসপাতাল", "hospital"]],
  ["পড়াশোনা", ["স্কুল", "school", "কলেজ", "বই", "টিউশন", "tuition", "কোচিং"]],
  ["পোশাক", ["জামা", "কাপড়", "জুতা", "শার্ট", "clothes"]],
  ["দান", ["সদকা", "যাকাত", "মসজিদ", "donation", "gift"]],
  ["বিনোদন", ["সিনেমা", "movie", "netflix", "নেটফ্লিক্স"]],
  ["বেতন", ["salary", "beton"]],
  ["ফ্রিল্যান্সিং", ["freelance", "freelancing", "fiverr", "ফাইভার", "upwork", "আপওয়ার্ক"]],
];

const INCOME_WORDS = ["পেলাম", "পেয়েছি", "পাইছি", "আয়", "income", "received", "pelam"];
const INCOME_SOURCES = ["বেতন", "salary", "beton", "ফ্রিল্যান্সিং", "freelancing", "fiverr", "ফাইভার", "upwork", "আপওয়ার্ক"];
const SPENT_WORDS = ["দিলাম", "দিয়েছি", "দিছি", "খরচ", "ব্যয়", "paid", "dilam", "khoroch"];
/** Too common inside category names to identify one. */
const WEAK_CATEGORY_WORDS = ["ও", "বিল", "খরচ", "থেকে", "দেওয়া", "নেওয়া", "কাজের", "ফি"];
const FILLER_WORDS = ["থেকে", "দিয়ে", "টাকা", "taka", "tk", "theke", "diye"];

const anyMatch = (token: string, words: string[]) =>
  words.some((w) => wordMatches(token, w));

function findAccount(tokens: string[], text: string, accounts: ParserAccount[]) {
  const words: string[] = [];
  // A full account name wins, e.g. "হাতের নগদ". A bare "নগদ" can mean cash or Nagad.
  const named = accounts
    .filter((a) => {
      const n = normalize(a.name).trim();
      return n.length >= 3 && n !== normalize("নগদ") && ` ${text} `.includes(` ${n} `);
    })
    .sort((a, b) => b.name.length - a.name.length)[0];
  if (named) {
    return { id: named.id, words: normalize(named.name).split(/\s+/) };
  }

  const candidates = new Set<string>();
  for (const [type, keywords] of Object.entries(ACCOUNT_WORDS)) {
    for (const token of tokens) {
      if (!anyMatch(token, keywords)) continue;
      words.push(token);
      for (const a of accounts) if (a.type === type) candidates.add(a.id);
    }
  }
  return { id: candidates.size === 1 ? [...candidates][0]! : null, words };
}

function findCategory(
  tokens: string[],
  kind: "income" | "expense",
  categories: ParserCategory[],
): string | null {
  const hinted = CATEGORY_HINTS.filter(([, words]) =>
    tokens.some((t) => anyMatch(t, words)),
  ).map(([name]) => normalize(name));
  const all = [...tokens, ...hinted];

  let best: { id: string; score: number } | null = null;
  for (const c of categories) {
    if (c.kind !== kind) continue;
    const nameWords = normalize(c.name)
      .split(/[\s,/()&-]+/)
      .filter((w) => w && !WEAK_CATEGORY_WORDS.some((x) => normalize(x) === w));
    const hits = nameWords.filter((w) => all.some((t) => wordMatches(t, w))).length;
    if (hits === 0) continue;
    // A matching sub-category is more specific than its parent.
    const score = hits + (c.parentId ? 0.5 : 0);
    if (!best || score > best.score) best = { id: c.id, score };
  }
  return best?.id ?? null;
}

const MULTIPLIERS: Record<string, number> = {
  হাজার: 1_000,
  hajar: 1_000,
  k: 1_000,
  লাখ: 100_000,
  লক্ষ: 100_000,
  lakh: 100_000,
};
const QUANTITY_UNITS = ["কেজি", "kg", "টি", "টা", "পিস", "pcs", "লিটার", "জন", "দিন", "gb", "mb", "জিবি"];
const CURRENCY_WORDS = ["টাকা", "৳", "tk", "taka", "bdt", "$", "usd", "ডলার"];

function parseLine(raw: string, ctx: ParseContext): ParseResult {
  const text = normalize(raw).replace(/\s+/g, " ").trim();

  const numbers = [
    ...text.matchAll(/(৳|\$|tk\.?\s?)?(\d[\d,]*(?:\.\d{1,2})?)\s*([^\s\d.,;:।-]*)/g),
  ].flatMap((m) => {
    if (/^01\d{9}$/.test(m[2]!)) return []; // phone number
    const unit = m[3] ?? "";
    if (!m[1] && QUANTITY_UNITS.some((u) => normalize(u) === unit)) return [];
    const minor = parseMoneyInputToMinor(m[2]!);
    if (!minor) return [];
    const multiplier =
      Object.entries(MULTIPLIERS).find(([w]) => normalize(w) === unit)?.[1] ?? 1;
    const hasCurrency = Boolean(m[1]) || CURRENCY_WORDS.includes(unit);
    const unitIsPartOfAmount = multiplier > 1 || hasCurrency;
    return [
      {
        minor: minor * multiplier,
        marked: hasCurrency || multiplier > 1,
        source: unitIsPartOfAmount ? m[0] : `${m[1] ?? ""}${m[2]}`,
      },
    ];
  });
  // An amount marked as money wins over a bare number, then the larger one.
  const amount = numbers.sort(
    (a, b) => Number(b.marked) - Number(a.marked) || b.minor - a.minor,
  )[0];
  if (!amount || !Number.isSafeInteger(amount.minor)) {
    return { ok: false, reason: "NO_AMOUNT" };
  }

  const rest = text.replace(amount.source, " ").replace(/\s+/g, " ").trim();
  const tokens = rest.split(/[\s,;:।]+/).filter(Boolean);

  let daysAgo = 0;
  const dateWords = tokens.filter((t) => {
    if (["গতকাল", "কাল", "yesterday", "gotokal"].some((w) => normalize(w) === t)) {
      daysAgo = 1;
      return true;
    }
    if (["পরশু", "গতপরশু"].some((w) => normalize(w) === t)) {
      daysAgo = 2;
      return true;
    }
    return ["আজ", "আজকে", "today", "aj"].some((w) => normalize(w) === t);
  });

  const has = (words: string[]) => tokens.some((t) => anyMatch(t, words));
  const isIncome =
    has(INCOME_WORDS) || (has(INCOME_SOURCES) && !has(SPENT_WORDS));
  const mode = isIncome ? "income" : "expense";

  const account = findAccount(tokens, rest, ctx.accounts);
  const dropped = new Set([...dateWords, ...account.words]);
  const note = tokens
    .filter((t) => !dropped.has(t) && !FILLER_WORDS.some((w) => normalize(w) === t))
    .join(" ");

  return {
    ok: true,
    entry: {
      mode,
      amount: minorToInput(amount.minor),
      fee: "",
      note,
      dhakaDate: addDays(ctx.today, -daysAgo),
      accountId: account.id,
      toAccountId: null,
      categoryId: findCategory(tokens, mode, ctx.categories),
      trxId: null,
    },
  };
}

const SMS_PATTERN =
  /(?:trx|txn)\s*id|\bbalance\b|\bcredited\b|\bdebited\b|\b(?:tk|bdt)\b.*\b(?:successful|received)\b/is;
const MONEY = String.raw`(?:tk|bdt|৳)\.?\s*([\d,]+(?:\.\d{1,2})?)`;

function smsDate(text: string, today: string): string {
  const m = /\b(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})\b/.exec(text);
  if (!m) return today;
  const year = m[3]!.length === 2 ? `20${m[3]}` : m[3]!;
  const iso = `${year}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  const d = new Date(`${iso}T00:00:00Z`);
  const valid = !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso;
  return valid && iso <= today ? iso : today;
}

function parseSms(raw: string, ctx: ParseContext): ParseResult {
  const text = toEnglishDigits(raw).replace(/[ \t]+/g, " ").trim();

  const labelled = (label: string) =>
    new RegExp(String.raw`\b(?:${label})\b[^\d\n]{0,12}?${MONEY}`, "i");
  const feePattern = labelled("fee|charge|comm|commission|vat");
  const balancePattern = new RegExp(
    labelled("balance|bal").source,
    "gi",
  );
  const feeMinor = parseMoneyInputToMinor(feePattern.exec(text)?.[1] ?? "") ?? 0;
  const body = text.replace(feePattern, " ").replace(balancePattern, " ");
  const amountMinor = parseMoneyInputToMinor(
    new RegExp(MONEY, "i").exec(body)?.[1] ?? "",
  );
  if (!amountMinor || amountMinor <= 0) return { ok: false, reason: "NO_AMOUNT" };

  const idMatch = /\b(trx|txn)\s*id\b[\s:.]*([a-z0-9]{6,20})\b/i.exec(text);
  const trxId = idMatch?.[2]?.toUpperCase() ?? null;

  const bdt = ctx.accounts.filter((a) => a.currency === "BDT");
  const only = (type: string) => {
    const list = bdt.filter((a) => a.type === type);
    return list.length === 1 ? list[0]!.id : null;
  };

  // Wallet texts rarely name the wallet; the ID label differs between them.
  const isBank = /\b(?:a\/c|acct?|account|card)\b/i.test(text) && !idMatch;
  const provider = /\bbkash\b/i.test(text)
    ? "bkash"
    : /\bnagad\b/i.test(text)
      ? "nagad"
      : /\brocket\b/i.test(text)
        ? "rocket"
        : isBank
          ? "bank"
          : idMatch?.[1]?.toLowerCase() === "trx"
            ? "bkash"
            : trxId && /^\d+$/.test(trxId)
              ? "rocket"
              : trxId
                ? "nagad"
                : "bank";
  const own = only(provider);

  const entry: ParsedEntry = {
    mode: "expense",
    amount: minorToInput(amountMinor),
    fee: "",
    note: "",
    dhakaDate: smsDate(text, ctx.today),
    accountId: own,
    toAccountId: null,
    categoryId: null,
    trxId,
  };

  const party = /\b(?:to|from|sender|receiver|merchant|uddokta|agent)\b[\s:]+([^\n.,]{2,40}?)(?=\s+(?:successful|is|has|on|at|ref|fee|trx|txn)\b|[.,\n]|$)/i
    .exec(body)?.[1]
    ?.trim();
  const describe = (label: string) =>
    [label, party, trxId ? `TrxID ${trxId}` : null].filter(Boolean).join(" · ");
  const asTransfer = (label: string, from: string | null, to: string | null) => {
    entry.mode = "transfer";
    entry.accountId = from;
    entry.toAccountId = to;
    entry.fee = feeMinor > 0 ? minorToInput(feeMinor) : "";
    entry.note = describe(label);
  };
  const asExpense = (label: string, hints: string[] = []) => {
    // The form has no fee box for an expense, so the fee is part of the total.
    entry.amount = minorToInput(amountMinor + feeMinor);
    entry.note =
      describe(label) +
      (feeMinor > 0 ? ` · ফি ৳${minorToInput(feeMinor)} সহ` : "");
    entry.categoryId = findCategory(
      hints.map(normalize),
      "expense",
      ctx.categories,
    );
  };

  if (/cash\s*out|withdraw/i.test(text)) {
    asTransfer("ক্যাশ আউট", own, only("cash"));
  } else if (/cash\s*in\b/i.test(text)) {
    asTransfer("ক্যাশ ইন", only("cash"), own);
  } else if (/add\s*money/i.test(text)) {
    asTransfer("অ্যাড মানি", only("bank"), own);
  } else if (/you have received|money received|\bcredited\b|cash\s?back/i.test(text)) {
    entry.mode = "income";
    entry.note = describe("টাকা পেয়েছি");
  } else if (/send\s*money|\bsent\b/i.test(text)) {
    asExpense("সেন্ড মানি");
  } else if (/recharge|top\s*-?up/i.test(text)) {
    asExpense("মোবাইল রিচার্জ", ["মোবাইল"]);
  } else if (/\bbill\b/i.test(text)) {
    asExpense("বিল পরিশোধ", ["বাসা"]);
  } else if (/payment|purchase|\bdebited\b|\bpaid\b/i.test(text)) {
    asExpense("পেমেন্ট");
  } else {
    return { ok: false, reason: "UNKNOWN_SMS" };
  }
  return { ok: true, entry };
}

export function parseEntryText(raw: string, ctx: ParseContext): ParseResult {
  const text = raw.trim().slice(0, 1_000);
  if (!text) return { ok: false, reason: "EMPTY" };
  const isSms = SMS_PATTERN.test(text);
  if (
    /\botp\b|verification code|one[\s-]?time|\bpin\b|ওটিপি/i.test(text) &&
    !/(?:trx|txn)\s*id/i.test(text)
  ) {
    return { ok: false, reason: "SECRET" };
  }
  return isSms ? parseSms(text, ctx) : parseLine(text, ctx);
}
