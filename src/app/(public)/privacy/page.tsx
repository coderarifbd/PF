import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BN } from "@/i18n/bn";

export const metadata: Metadata = {
  title: "গোপনীয়তা নীতি (খসড়া)",
  description: "আমার হিসাব অ্যাপের গোপনীয়তা নীতি — খসড়া সংস্করণ।",
  robots: { index: true, follow: true },
};

export default function PrivacyPolicyPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-10 sm:px-6">
      <Button asChild variant="ghost" size="sm">
        <Link href="/">
          <ArrowLeft className="h-4 w-4" />
          <span>হোমে ফিরে যান</span>
        </Link>
      </Button>

      <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-foreground">
        <strong>খসড়া (DRAFT):</strong> এই গোপনীয়তা নীতিটি পর্যালোচনার জন্য
        খসড়া হিসেবে তৈরি করা হয়েছে। পাবলিক লঞ্চের আগে মালিকের যোগাযোগের তথ্য ও
        আইনি বিবরণ যাচাই করে চূড়ান্ত করুন।
      </div>

      <article className="space-y-4 text-sm leading-relaxed text-foreground">
        <h1 className="text-2xl font-bold">{BN.app.name} — গোপনীয়তা নীতি</h1>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold">১. আমরা কী তথ্য সংরক্ষণ করি</h2>
          <p className="text-muted-foreground">
            অ্যাপটি ব্যবহার করার জন্য আমরা আপনার নাম, ইমেইল ঠিকানা, এনক্রিপ্ট/হ্যাশ
            করা পাসওয়ার্ড এবং আপনি নিজে যেসব আর্থিক তথ্য যোগ করেন (অ্যাকাউন্টের
            নাম, আয়-ব্যয়ের হিসাব, ক্যাটাগরি, দেনা-পাওনার নাম, বাজেট, সঞ্চয়
            লক্ষ্য, নোট এবং আপনি আপলোড করলে রশিদের ছবি) সংরক্ষণ করি।
          </p>
          <p className="text-muted-foreground">
            <strong>আমরা কখনোই</strong> আপনার ব্যাংকের পাসওয়ার্ড, পিন, ওটিপি
            (OTP) বা সম্পূর্ণ কার্ড নম্বর চাই না এবং সংরক্ষণ করি না।
          </p>
          <p className="text-muted-foreground">
            আপনি SMS পেস্ট বা শেয়ার করলে তা আপনার ফোনেই পড়া হয়, পুরো SMS
            আমাদের সার্ভারে আসে না। ইন্টারনেট না থাকলে জমা রাখা খসড়া শুধু
            আপনার ফোনে থাকে এবং লগআউট করলে মুছে যায়।
          </p>
          <p className="text-muted-foreground">
            আপনি রিমাইন্ডার চালু করলে নোটিফিকেশন পাঠানোর জন্য আপনার ব্রাউজারের
            একটি ঠিকানা রাখা হয়। নোটিফিকেশন ব্রাউজার কোম্পানির সার্ভার (যেমন
            Google, Mozilla, Apple) হয়ে এনক্রিপ্ট করা অবস্থায় যায়। রিমাইন্ডার
            বন্ধ বা লগআউট করলে ঠিকানাটি মুছে যায়।
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold">
            ২. ব্যবহারকারীদের মধ্যে তথ্য পৃথকীকরণ
          </h2>
          <p className="text-muted-foreground">
            প্রতিটি ব্যবহারকারীর ডেটা সম্পূর্ণ আলাদা। কোনো ব্যবহারকারী কখনোই
            অন্য ব্যবহারকারীর হিসাব, লেনদেন বা রশিদ দেখতে পারবেন না। সার্ভার
            সেশন যাচাই ও PostgreSQL Row Level Security (RLS)-এর মাধ্যমে এই
            সুরক্ষা নিশ্চিত করা হয়।
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold">
            ৩. ডেটাবেস অপারেটরের কারিগরি প্রবেশাধিকার (সততা ও স্বচ্ছতা)
          </h2>
          <p className="text-muted-foreground">
            অ্যাপের অ্যাডমিন প্যানেলে কোনো ব্যবহারকারীর ব্যালেন্স, লেনদেন, নোট
            বা রশিদ দেখা যায় না। তবে যেহেতু আপনার আর্থিক তথ্য ক্লাউড ডেটাবেস
            (Neon PostgreSQL) ও প্রাইভেট অবজেক্ট স্টোরেজে (Cloudflare R2)
            সংরক্ষিত থাকে, তাই কারিগরিভাবে ডেটাবেস ও অবকাঠামো পরিচালনাকারী
            (database operator)-এর ডেটাবেস স্তরে প্রবেশাধিকার থাকে। আমরা আপনার
            ব্যক্তিগত আর্থিক তথ্য কখনো বিক্রি করি না বা তৃতীয় পক্ষের সাথে
            বিজ্ঞাপনের জন্য শেয়ার করি না।
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold">
            ৪. আপনার ডেটা এক্সপোর্ট ও মুছে ফেলা
          </h2>
          <p className="text-muted-foreground">
            আপনি যেকোনো সময় সেটিংস থেকে আপনার সম্পূর্ণ ডেটা JSON বা CSV আকারে
            ডাউনলোড করতে পারবেন। আপনি অ্যাকাউন্ট মুছে ফেলার অনুরোধ করলে ৭ দিন পর
            আপনার সব আর্থিক তথ্য, অডিট লগ ও রশিদের ছবি স্থায়ীভাবে মুছে ফেলা
            হবে। এর আগে আবার লগইন করে অনুরোধটি বাতিল করা যাবে।
          </p>
        </section>
      </article>
    </div>
  );
}
