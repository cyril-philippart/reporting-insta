import type { Metadata } from "next";
import { Campaigns } from "@/components/campaigns";

export const metadata: Metadata = { title: "Rapports · CYNES Reporting" };

export default function EnvoisPage() {
  return <Campaigns />;
}
