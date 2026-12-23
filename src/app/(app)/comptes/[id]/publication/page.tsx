import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountCalendar, PageLoader } from "@/components/account-page";

export const metadata: Metadata = { title: "Publication · CYNES Reporting" };

export default function AccountPublicationPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <AccountCalendar />
    </Suspense>
  );
}
