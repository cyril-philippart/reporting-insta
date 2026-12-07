import type { Metadata } from "next";
import { Campaigns } from "@/components/campaigns";

export const metadata: Metadata = { title: "Envoi des rapports · CYNES Reporting" };

export default function EnvoisPage() {
  return <Campaigns />;
}
