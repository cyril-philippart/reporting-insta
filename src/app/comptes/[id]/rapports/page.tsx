import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountReports, PageLoader } from "@/components/account-page";

export const metadata: Metadata = { title: "Rapports · CYNES Reporting" };

export default function AccountReportsPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <AccountReports />
    </Suspense>
  );
}
