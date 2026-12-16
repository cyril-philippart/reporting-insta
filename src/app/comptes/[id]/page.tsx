import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountOverview } from "@/components/account-overview";
import { PageLoader } from "@/components/account-page";

export const metadata: Metadata = { title: "Vue d’ensemble · CYNES Reporting" };

export default function AccountOverviewPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <AccountOverview />
    </Suspense>
  );
}
