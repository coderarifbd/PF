# আমার হিসাব (PF)

বাংলাদেশের সাধারণ মানুষ ও ফ্রিল্যান্সারদের জন্য ব্যক্তিগত আয়, ব্যয়, দেনা-পাওনা, বাজেট ও সঞ্চয়ের ওয়েব অ্যাপ।

## Tech Stack
- **Framework**: Next.js 15 (App Router, TypeScript strict mode)
- **Styling & Charts**: Tailwind CSS v4, Radix UI primitives, Recharts, Hind Siliguri font
- **Database**: Neon PostgreSQL + Drizzle ORM + PostgreSQL Row Level Security (RLS)
- **Auth**: Better Auth (revocable DB sessions, email verification, password reset, Google OAuth)
- **Email & Storage**: Resend (dev console logger locally) + Cloudflare R2 (private receipts)
- **Testing**: Vitest (unit & two-user RLS integration tests) + Playwright (E2E)

## Local Setup
1. Copy `.env.example` to `.env.local` and fill in your Neon database URLs and secrets.
2. Install dependencies: `pnpm install`
3. Apply database migrations: `pnpm db:migrate`
4. Run `scripts/setup-db-roles.sql` once in Neon SQL Editor to create `app_user` (`NOBYPASSRLS`) and `admin_user`.
5. Start dev server: `pnpm dev`
