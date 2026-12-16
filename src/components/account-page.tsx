"use client";

import Link from "next/link";
import { LoaderCircle } from "lucide-react";
import { useCurrentAccount, type ManagedAccount } from "./app-shell";
import { Dashboard } from "./dashboard";
import { Campaigns } from "./campaigns";

export function PageLoader() {
  return (
    <div className="grid min-h-[320px] place-items-center">
      <LoaderCircle className="animate-spin text-[#238bd0]" />
    </div>
  );
}

/** Renders an account page once the account of the URL is known, or says it does not exist. */
export function WithAccount({ children }: { children: (account: ManagedAccount) => React.ReactNode }) {
  const account = useCurrentAccount();
  if (account === undefined) return <PageLoader />;
  if (account === null)
    return (
      <div className="grid min-h-[320px] place-items-center border border-dashed border-[#cfd5dd] bg-white px-6 text-center text-sm text-[#687386]">
        <div>
          <b>Compte introuvable</b>
          <p className="mt-1">
            Ce compte n’existe plus ou a été supprimé.{" "}
            <Link href="/" className="font-semibold text-[#238bd0] underline">
              Revenir à tous les comptes
            </Link>
          </p>
        </div>
      </div>
    );
  return <>{children(account)}</>;
}

export function AccountStatistics() {
  return <WithAccount>{(account) => <Dashboard key={account.id} accountId={account.id} />}</WithAccount>;
}

export function AccountReports() {
  return <WithAccount>{(account) => <Campaigns key={account.id} account={account} />}</WithAccount>;
}
