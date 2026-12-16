import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountStatistics, PageLoader } from "@/components/account-page";

export const metadata: Metadata = { title: "Statistiques · CYNES Reporting" };

export default function AccountStatisticsPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <AccountStatistics />
    </Suspense>
  );
}
