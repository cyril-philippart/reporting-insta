import type { Metadata } from "next";
import { Today } from "@/components/today";

export const metadata: Metadata = { title: "Accueil · CYNES Reporting" };

export default function HomePage() {
  return <Today />;
}
