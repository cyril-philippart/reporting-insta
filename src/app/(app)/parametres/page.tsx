import type { Metadata } from "next";
import { AccountSettings } from "@/components/account-settings";

export const metadata: Metadata = { title: "Paramètres comptes · CYNES Reporting" };

export default function SettingsPage() {
  return <AccountSettings />;
}
