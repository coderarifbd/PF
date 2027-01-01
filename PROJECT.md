# MASTER PROMPT: Personal Finance Web App ("আমার হিসাব")

## 1. Your role
You are a senior full-stack engineer and product designer. Build a production-ready personal finance web app that anyone can register for and use. Two things matter more than anything else: correct numbers, and complete privacy between users. Work phase by phase as described in section 16, and never skip ahead.

## 2. Product goal
- Public multi-user app. Anyone can sign up. Every user has a completely separate, private set of accounts. No user can ever see another user's data.
- There is no sharing, family group or user-to-user feature.
- Main audience: ordinary people in Bangladesh, many not technical, mostly on phones, often with weak internet. Some, like freelancers, also earn in USD.
- This is for personal money only. Do not build shop, inventory, sales or employee features.
- The app must answer these at a glance:
  1. How much money do I have now, and where is it?
  2. How much did I earn and spend this month, and on what?
  3. Who owes me, and whom do I owe?
  4. Am I within budget, and how much am I saving?
- Adding an expense on a phone must take under 10 seconds.

## 3. Tech stack
- Next.js (latest stable, App Router), TypeScript strict mode
- Tailwind CSS + shadcn/ui, Recharts for charts
- Neon PostgreSQL + Drizzle ORM, with committed migration files
- An established, maintained auth library that supports email/password, email verification, Google login and revocable database sessions. Recommend one in Phase 0 with reasons. Do not write your own auth cryptography.
- Zod validation on the server for every input
- A transactional email service. Tell me what I must set up (domain, DNS, API key) and its free limits.
- Vitest for money logic, Playwright for the main flows
- Deploy on Vercel. Installable as a PWA.
Use a NEW Neon database and a NEW Vercel project. Do not touch any existing project.

## 4. Language and format
- All UI text in simple, everyday Bangla. Code, variables and comments in English.
- Keep all UI strings in one file so they are easy to edit.
- Font: Hind Siliguri or Noto Sans Bengali.
- Bangladeshi number grouping: ৳১,২৫,০০০.০০. Setting to switch Bangla/English digits. Inputs must accept both ০-৯ and 0-9.
- Dates shown as DD/MM/YYYY. Timezone is always Asia/Dhaka, including day and month boundaries on the server.

## 5. Money rules (never break these)
1. Store money as integers in the smallest unit (paisa/cents). Never use floats.
2. Account balance = opening balance + all its non-deleted transactions. Always derive it; never let the UI edit a balance directly.
3. A transfer between a user's own accounts is NOT income or expense. Record any transfer fee as an expense.
4. Taking or giving a loan, and repaying principal, change account balances but are NOT income or expense. Interest is.
5. Money moved into savings is a transfer, not an expense.
6. For a foreign-currency transaction, save the original amount, currency, exchange rate and BDT value at that time. Changing today's rate must never change old records.
7. A transfer between currencies stores both the amount sent and the amount received.
8. Never add different currencies together without converting. Show the rate used.
9. If the real balance does not match the app, create a visible "adjustment" transaction. Report adjustments separately from income and expense.
10. Any action that writes several rows runs in one database transaction.
11. Deleting a transaction is soft delete, with a Trash page and restore.
12. Prevent duplicate entries from double taps by using an idempotency key.

## 6. Data separation between users (most important security rule)
- Every user-owned record has a required user_id, taken ONLY from the server session, never from the request.
- Every read, update, delete, search, report, export and receipt download is limited to the logged-in user.
- Put this in one shared data-access layer. No page or action may query the database directly.
- Add PostgreSQL Row Level Security (RLS) as a second layer. The app must connect with a role that cannot bypass RLS; do not use Neon's default owner role at runtime. Set the user per database transaction so pooled connections never mix users.
- Linked records (account, category, person, loan, goal) must belong to the same user. Enforce this in the database too.
- If a record belongs to someone else, respond "not found".
- Never put one user's data in a shared cache. Clear local data on logout.

## 7. Registration, login and user account

### 7.1 Sign-up and login
- Sign-up with name, email and password, plus "Continue with Google".
- Email verification is required before using the app. Include resend with a cooldown.
- Forgot password by email, using a one-time link that expires in 30 minutes. A reset signs out all devices.
- Do not reveal whether an email is already registered through sign-up, login or reset messages.
- Do not link a Google login to an existing unverified email/password account automatically.
- Protect sign-up, login and reset with database-backed rate limits and a bot check such as Cloudflare Turnstile.

### 7.2 First-time setup
A short, skippable setup: choose main currency (default BDT), add first accounts with opening balances, and get a personal copy of the default categories. Editing categories affects only that user. Exchange rates and settings are per user.

### 7.3 Account management
- Change name, email (verify the new one) and password; see active sessions; sign out of all devices.
- Delete account: ask for password or a fresh Google login, show a clear warning, allow 7 days to cancel, then permanently delete all data and receipts.

## 8. Features

### 8.1 Accounts
Types: cash, bank, mobile wallet (bKash, Nagad, Rocket), Payoneer, Binance (USD value entered manually), savings, credit card. Fields: name, type, currency, opening balance and date, icon, color, archived. A credit card balance is a liability. Provide "ব্যালেন্স মিলান" (reconcile): the user types the real balance, the app shows the difference and offers an adjustment.

### 8.2 Transactions
- Types: income, expense, transfer, loan movement, adjustment.
- Fields: amount, date, account, category, sub-category, person (optional), note, tags, receipt photo (optional).
- Quick add: large number pad, recently used categories first, last account preselected, today's date by default, "save and add another".
- List: search, filter by date/type/account/category/person/amount, totals for the filtered result, edit, duplicate, delete with undo.

### 8.3 Categories
Editable, with sub-categories, icons and colors. A category in use can be archived or merged, not deleted. Defaults:
- Expense: বাজার ও খাবার, বাসা ও বিল (বিদ্যুৎ, গ্যাস, পানি), মোবাইল ও ইন্টারনেট, যাতায়াত, চিকিৎসা, বাচ্চাদের খরচ, পড়াশোনা, পোশাক, পরিবারকে দেওয়া, দান ও উপহার, কাজের খরচ, বিনোদন, ফি ও চার্জ, অন্যান্য
- Income: বেতন, ফ্রিল্যান্সিং, ব্যবসা থেকে নেওয়া, ভাড়া, উপহার, অন্যান্য

### 8.4 Loans and dues (দেনা-পাওনা)
- Per person: money lent, money borrowed, partial repayments, due date, note, full history, remaining amount.
- Support an opening due from before the user started using the app, without affecting any account balance.
- Show total receivable, total payable and overdue items.
- A "person" is only a name in the user's own list. It never links to another registered user.

### 8.5 Budget
Monthly budget, overall and per category. Show spent, remaining and safe-to-spend per day. Warn at 80% and 100%. One-tap copy from last month.

### 8.6 Recurring items
Salary, rent, bills, subscriptions, installments. When the user opens the app, list due items to confirm, edit the amount, or skip. Never post them silently. The same item must not be created twice for the same date.

### 8.7 Savings goals
Name, target amount, target date, linked savings account, progress and the monthly amount needed. If several goals share one account, the total allocated cannot exceed its balance.

### 8.8 Dashboard
Total balance in the main currency, balance per account, this month's income/expense/net, budget progress, category chart, last 6 months trend, upcoming bills, dues summary, latest 5 transactions, and a hide-amounts (eye) button.
Net worth = accounts + receivables − payables − credit card dues.

### 8.9 Reports
Daily, monthly, yearly and custom range. Income by source, expense by category, comparison with the previous period, account statement with running balance, person-wise statement. Tapping any number opens the transactions behind it. Export CSV and a print-friendly page that prints Bangla correctly.

### 8.10 Settings and backup
Default USD rate, digit style, month start day, light/dark theme. Full JSON export of the user's own data, and restore with preview and confirmation. Restore works only into the logged-in user's account and ignores any user_id or record IDs in the file. CSV import with column mapping, preview and duplicate detection.

## 9. Admin panel
- A separate admin role, given only by a server-side script, never through sign-up or the UI.
- Admin can see total users, new sign-ups, name, email, join date, last login and status; suspend or reactivate a user; and turn new registration on or off.
- Admin can NEVER see balances, transactions, people, notes, receipts or any financial total, and cannot log in as a user.
- Log every admin action.

## 10. Public pages
- Simple Bangla landing page, login, sign-up, privacy policy and terms.
- The privacy policy must honestly say what is stored and that the database operator has technical access. Mark the policy and terms as drafts for me to review.
- Search engines may index only the landing, privacy and terms pages.

## 11. Database
Design tables for: users, auth accounts, sessions, verification and reset tokens, accounts, categories, people, transactions, loans, budgets, recurring_rules, recurring_occurrences, savings_goals, goal_allocations, attachments, tags, transaction_tags, settings, audit_log, admin_log, rate_limits.
- Use foreign keys, check constraints and indexes that start with user_id, then date, account or category.
- Every table has created_at; editable tables also have updated_at.
- audit_log keeps before/after values for a user's own edits and deletes. It is private to that user and deleted with their account.
Show me the schema and explain how each transaction type affects balances BEFORE writing the migration.

## 12. Other security and limits
- Check the session on the server in every page, action and API route.
- Hash passwords with Argon2id, scrypt or bcrypt. Store verification and reset tokens hashed.
- Secrets only in environment variables, with a .env.example. Never print or commit secrets.
- Receipt photos go to private storage and open only for their owner's logged-in session. Validate type and size.
- NEVER ask for or store bank passwords, PINs, OTPs or full card numbers.
- Errors and logs must never contain passwords, tokens, amounts or notes.
- Set per-user limits for receipt storage, file size and import rows, in one config file.
- Paginate long lists. Calculate totals in the database, not the browser.

## 13. Design
- Mobile-first from 360px, equally good on desktop.
- Mobile: bottom navigation (হোম, লেনদেন, + বাটন, রিপোর্ট, আরও). Desktop: sidebar.
- Calm, clean and modern. One accent color, clear hierarchy, large readable amounts, no decorative clutter.
- Income and expense must differ by sign and label too, not only by color.
- Every screen has loading, empty and error states, with helpful Bangla messages.
- Tap targets at least 44px, keyboard accessible, good contrast in both themes.

## 14. Weak internet
Keep pages light. If saving fails, keep the typed data on screen and let the user retry safely. Never show "saved" until the server confirms it. Full offline mode is not part of version 1.

## 15. Required tests

Money:
- Balances after income, expense, transfer, fee, edit, delete and restore
- Transfers and loan principal excluded from income/expense
- Partial repayment and overpayment of a loan
- USD income, and a USD to BDT transfer with a fee
- A transaction at 11:59 PM and at 12:01 AM Dhaka time at month end
- The same recurring item confirmed twice
- Double submit creates only one record
- Export then restore into an empty account gives identical totals
- Dashboard totals equal report totals for the same period

Privacy and access:
- User A cannot read, edit, delete or export User B's data by changing any ID in a URL or request
- User A cannot attach a transaction to User B's account, category, person or loan
- RLS blocks access even when a query forgets the user filter
- Two users using the app at the same time never see each other's data
- Receipt links do not work for another user or after logout
- Unverified and suspended users cannot use the app
- Used and expired verification/reset links fail
- An admin cannot reach financial data; a normal user cannot reach the admin panel
- Deleting one user removes all their data and leaves other users unchanged

## 16. Build phases
0. Plan only: folder structure, schema, data separation design, auth library choice, screen list, open questions. No code.
1. Project setup, database, RLS and data-access layer, registration, verification, login, password reset, layout, theme, Bangla formatting helpers
2. Accounts, categories, first-time setup, money logic with tests
3. Transactions: quick add, list, filters, edit, trash
4. Dashboard
5. Loans and dues
6. Budgets, recurring items, savings goals
7. Reports, CSV export, print
8. Receipts, backup/restore, CSV import, settings, account deletion, admin panel
9. Landing and legal pages, PWA, security review, performance, full test run, Vercel deployment

In every phase from 2 onward, add two-user separation tests for each new feature.

After each phase:
- Run type check, lint, tests and production build. Fix every failure.
- Tell me in simple Bangla: what was built, how to test it step by step, and anything that is not done.
- STOP and wait until I write "next".

## 17. Working rules
- If something is unclear and affects money, privacy or data, ask me. For small matters, choose a sensible option and tell me.
- No fake buttons, placeholder pages, TODOs or hard-coded numbers.
- Do not add features I did not ask for. Suggest them separately.
- Do not break or rewrite finished phases without telling me why.
- Never run a destructive database command without my approval.
- Keep demo data in a separate script that cannot run in production.
- Never claim something works unless you ran it.

Start with Phase 0 only.