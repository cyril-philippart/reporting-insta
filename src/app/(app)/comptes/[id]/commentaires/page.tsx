import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountComments, PageLoader } from "@/components/account-page";

export const metadata: Metadata = { title: "Commentaires · CYNES Reporting" };

export default function AccountCommentsPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <AccountComments />
    </Suspense>
  );
}
