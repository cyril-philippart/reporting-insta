"use client";

import Link from "next/link";
import { LoaderCircle } from "lucide-react";
import { useCurrentAccount, useShell, type ManagedAccount } from "./app-shell";
import { Calendar } from "./calendar";
import { EditorialCalendar } from "./plan-board";
import { Dashboard } from "./dashboard";
import { Campaigns } from "./campaigns";
import { CommentsInbox } from "./comments-inbox";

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

/** Agency only (the editorial calendar is not part of the reviewers' access). */
function AgencyOnly({ children }: { children: React.ReactNode }) {
  const { ready, role } = useShell();
  if (!ready) return <PageLoader />;
  if (role !== "admin")
    return (
      <div className="grid min-h-[320px] place-items-center border border-dashed border-[#cfd5dd] bg-white px-6 text-center text-sm text-[#687386]">
        Cette page n’est pas disponible avec l’accès examinateur.
      </div>
    );
  return <>{children}</>;
}

export function AgencyCalendar() {
  return (
    <AgencyOnly>
      <Calendar />
    </AgencyOnly>
  );
}

/** "Publication": the account's posts to prepare, validate and publish. */
export function AccountCalendar() {
  return <AgencyOnly>{<WithAccount>{(account) => <Calendar key={account.id} account={account} />}</WithAccount>}</AgencyOnly>;
}

/** "Calendrier éditorial": the month's ideas proposed by the AI. */
export function AccountEditorial() {
  return <AgencyOnly>{<WithAccount>{(account) => <EditorialCalendar key={account.id} account={account} />}</WithAccount>}</AgencyOnly>;
}

export function AccountReports() {
  return <WithAccount>{(account) => <Campaigns key={account.id} account={account} />}</WithAccount>;
}

/** "Commentaires": open to Meta's reviewers too, it is what the comments permission is for. */
export function AccountComments() {
  return <WithAccount>{(account) => <CommentsInbox key={account.id} account={account} />}</WithAccount>;
}
