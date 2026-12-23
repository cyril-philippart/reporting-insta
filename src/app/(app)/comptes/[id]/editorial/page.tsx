import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountEditorial, PageLoader } from "@/components/account-page";

export const metadata: Metadata = { title: "Calendrier éditorial · CYNES Reporting" };

export default function AccountEditorialPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <AccountEditorial />
    </Suspense>
  );
}
