import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BN } from "@/i18n/bn";

export const metadata: Metadata = {
  title: "ব্যবহারের শর্তাবলী (খসড়া)",
  description: "আমার হিসাব অ্যাপের ব্যবহারের শর্তাবলী — খসড়া সংস্করণ।",
  robots: { index: true, follow: true },
};

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-10 sm:px-6">
      <Button asChild variant="ghost" size="sm">
        <Link href="/">
          <ArrowLeft className="h-4 w-4" />
          <span>হোমে ফিরে যান</span>
        </Link>
      </Button>

      <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-foreground">
        <strong>খসড়া (DRAFT):</strong> এই ব্যবহারের শর্তাবলীটি পর্যালোচনার
        জন্য খসড়া হিসেবে তৈরি করা হয়েছে। পাবলিক লঞ্চের আগে এটি যাচাই করে
        চূড়ান্ত করুন।
      </div>

      <article className="space-y-4 text-sm leading-relaxed text-foreground">
        <h1 className="text-2xl font-bold">
          {BN.app.name} — ব্যবহারের শর্তাবলী
        </h1>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold">১. ব্যক্তিগত ব্যবহারের জন্য</h2>
          <p className="text-muted-foreground">
            {BN.app.name} একটি ব্যক্তিগত অর্থ ব্যবস্থাপনার টুল। এটি কোনো ব্যাংক,
            আর্থিক প্রতিষ্ঠান, কর পরামর্শক বা হিসাবরক্ষণ সংস্থা নয়।
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold">২. অ্যাকাউন্টের নিরাপত্তা</h2>
          <p className="text-muted-foreground">
            আপনার পাসওয়ার্ড নিরাপদ রাখা এবং আপনার অ্যাকাউন্টের সব কার্যক্রমের
            দায়িত্ব আপনার। সন্দেহজনক কিছু দেখলে সেটিংস থেকে সাথে সাথে সব ডিভাইস
            লগআউট করে পাসওয়ার্ড পরিবর্তন করুন।
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold">৩. ব্যাকআপ ও দায়বদ্ধতা</h2>
          <p className="text-muted-foreground">
            আমরা নিয়মিত সঠিক হিসাব ও নির্ভরযোগ্য সেবা দেওয়ার সর্বোচ্চ চেষ্টা
            করি। তবুও গুরুত্বপূর্ণ হিসাবের জন্য নিয়মিত সেটিংস থেকে আপনার নিজের
            JSON ব্যাকআপ সংরক্ষণ করার পরামর্শ দেওয়া হচ্ছে।
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold">৪. অপব্যবহার ও স্থগিতাদেশ</h2>
          <p className="text-muted-foreground">
            অ্যাপের নিরাপত্তা ভাঙার চেষ্টা, স্প্যাম বা অবৈধ কার্যকলাপের কারণে
            অ্যাডমিন যেকোনো অ্যাকাউন্ট স্থগিত করার অধিকার সংরক্ষণ করে।
          </p>
        </section>
      </article>
    </div>
  );
}
