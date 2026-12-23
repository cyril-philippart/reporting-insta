import type { Metadata } from "next";
import { Suspense } from "react";
import { AgencyCalendar, PageLoader } from "@/components/account-page";

export const metadata: Metadata = { title: "Calendrier · CYNES Reporting" };

export default function CalendarPage() {
  return (
    // The calendar reads its tab from the URL.
    <Suspense fallback={<PageLoader />}>
      <AgencyCalendar />
    </Suspense>
  );
}
