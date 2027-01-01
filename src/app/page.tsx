import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  HandCoins,
  Lock,
  PiggyBank,
  Smartphone,
  Wallet,
} from "lucide-react";
import { getServerUser } from "@/dal/context";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ThemeToggle } from "@/components/theme-toggle";
import { BN } from "@/i18n/bn";

export const metadata: Metadata = {
  title: `${BN.app.name} — ব্যক্তিগত আয়, ব্যয় ও সঞ্চয়ের সহজ হিসাব`,
  description:
    "বাংলাদেশের সাধারণ মানুষ ও ফ্রিল্যান্সারদের জন্য সম্পূর্ণ ব্যক্তিগত, নিরাপদ ও সহজ বাংলা আয়-ব্যয়ের ওয়েব অ্যাপ।",
  robots: { index: true, follow: true },
};

export default async function LandingPage() {
  let isLoggedIn = false;
  try {
    const user = await getServerUser();
    isLoggedIn = Boolean(
      user && user.emailVerified && user.status === "active" && !user.deletedAt,
    );
  } catch {
    isLoggedIn = false;
  }

  const features = [
    {
      icon: Smartphone,
      title: "১০ সেকেন্ডে খরচ লিখুন",
      desc: "বড় বাংলা/ইংরেজি নাম্বার প্যাড ও সাম্প্রতিক ক্যাটাগরি দিয়ে মোবাইলে মুহূর্তেই হিসাব রাখুন।",
    },
    {
      icon: Wallet,
      title: "সব অ্যাকাউন্ট এক জায়গায়",
      desc: "নগদ, ব্যাংক, বিকাশ, নগদ, রকেট, পেওনিয়ার, বাইনান্স ও ক্রেডিট কার্ডের সঠিক ব্যালেন্স।",
    },
    {
      icon: HandCoins,
      title: "দেনা-পাওনার পরিষ্কার হিসাব",
      desc: "কার কাছে কত পাওনা, কাকে কত দেনা, আংশিক পরিশোধ ও মেয়াদোত্তীর্ণ বকেয়ার তালিকা।",
    },
    {
      icon: PiggyBank,
      title: "বাজেট ও সঞ্চয় লক্ষ্য",
      desc: "মাসিক বাজেট সতর্কতা (৮০%/১০০%), প্রতিদিন নিরাপদ খরচ এবং সঞ্চয় লক্ষ্যের অগ্রগতি।",
    },
    {
      icon: BarChart3,
      title: "রিপোর্ট, CSV ও বাংলা প্রিন্ট",
      desc: "দৈনিক, মাসিক ও বার্ষিক রিপোর্ট, রানিং ব্যালেন্স স্টেটমেন্ট এবং পরিষ্কার বাংলা প্রিন্ট।",
    },
    {
      icon: Lock,
      title: "সম্পূর্ণ ব্যক্তিগত ও নিরাপদ",
      desc: "প্রতিটি ব্যবহারকারীর ডেটা আলাদা। ডেটাবেস লেভেলে Row Level Security (RLS) সুরক্ষা।",
    },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {/* Header */}
      <header className="border-b border-border bg-card/80 backdrop-blur-sm">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Wallet className="h-5 w-5" aria-hidden="true" />
            </div>
            <span className="text-lg font-bold tracking-tight">
              {BN.app.name}
            </span>
          </Link>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            {isLoggedIn ? (
              <Button asChild size="sm">
                <Link href="/dashboard">ড্যাশবোর্ডে যান</Link>
              </Button>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm">
                  <Link href="/login">{BN.auth.loginLink}</Link>
                </Button>
                <Button asChild size="sm">
                  <Link href="/signup">{BN.auth.createAccountLink}</Link>
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <main className="flex-1">
        <section className="mx-auto max-w-5xl px-4 py-14 text-center sm:px-6 sm:py-20">
          <h1 className="mx-auto max-w-2xl text-3xl font-bold tracking-tight text-foreground sm:text-5xl sm:leading-tight">
            আপনার প্রতিদিনের আয়, ব্যয় ও সঞ্চয়ের সহজ হিসাব
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-base text-muted-foreground sm:text-lg">
            এক নজরে জানুন—আপনার কাছে এখন কত টাকা আছে, এই মাসে কোথায় কত খরচ
            হলো, কার কাছে কত পাওনা এবং বাজেটের মধ্যে আছেন কিনা।
          </p>

          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            {isLoggedIn ? (
              <Button asChild size="lg">
                <Link href="/dashboard">
                  <span>ড্যাশবোর্ডে যান</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            ) : (
              <>
                <Button asChild size="lg">
                  <Link href="/signup">
                    <span>বিনামূল্যে শুরু করুন</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button asChild variant="outline" size="lg">
                  <Link href="/login">{BN.auth.loginButton}</Link>
                </Button>
              </>
            )}
          </div>
        </section>

        {/* Features Grid */}
        <section className="mx-auto max-w-5xl px-4 pb-16 sm:px-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => {
              const Icon = f.icon;
              return (
                <Card key={f.title}>
                  <CardHeader className="pb-2">
                    <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <CardTitle className="text-base">{f.title}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      {f.desc}
                    </p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-border bg-card">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-3 px-4 py-6 text-sm text-muted-foreground sm:flex-row sm:px-6">
          <p>© ২০২৭ {BN.app.name} — ব্যক্তিগত হিসাবের অ্যাপ</p>
          <div className="flex items-center gap-4">
            <Link href="/privacy" className="hover:text-foreground hover:underline">
              গোপনীয়তা নীতি (খসড়া)
            </Link>
            <Link href="/terms" className="hover:text-foreground hover:underline">
              ব্যবহারের শর্তাবলী (খসড়া)
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
