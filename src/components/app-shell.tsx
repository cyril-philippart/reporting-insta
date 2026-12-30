"use client";

import { createContext, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Building2,
  CalendarDays,
  Check,
  ChevronsUpDown,
  FileText,
  House,
  KeyRound,
  LayoutDashboard,
  MessageCircle,
  Send,
  Settings,
  X,
  type LucideIcon,
} from "lucide-react";
import { AccountAvatar } from "./account-avatar";
import { apiFetch, UNAUTHORIZED_EVENT } from "./api-fetch";
import { formatPeriodLabel } from "@/lib/reporting/dates";

export type ManagedAccount = { id: string; username: string; clientEmail: string | null; reviewer?: boolean };
export type Role = "admin" | "reviewer";
type AlertSummary = Array<{ accountId: string; tone: string }>;

type ShellContextValue = {
  accounts: ManagedAccount[];
  /** False until the session and the client list are known: pages wait before showing an empty state. */
  ready: boolean;
  refreshAccounts: () => Promise<void>;
  /** "reviewer": Meta's App Review access, limited to its own test accounts and without e-mails or campaigns. */
  role: Role;
  /** Pages that load alerts pass them on, to keep the badges in step. */
  setAlertSummary: (alerts: AlertSummary) => void;
};

const ShellContext = createContext<ShellContextValue | null>(null);

export function useShell() {
  const value = useContext(ShellContext);
  if (!value) throw new Error("useShell must be used inside AppShell.");
  return value;
}

/** Account of the current /comptes/[id] page: undefined while loading, null when unknown. */
export function useCurrentAccount(): ManagedAccount | null | undefined {
  const { accounts, ready } = useShell();
  const params = useParams<{ id?: string }>();
  if (!ready) return undefined;
  return accounts.find((account) => account.id === params.id) ?? null;
}

type NavItem = { href: string; label: string; short: string; icon: LucideIcon; badge?: number; exact?: boolean };

const SETTINGS: NavItem = { href: "/parametres", label: "Paramètres comptes", short: "Paramètres", icon: Settings };

function accountIdFrom(pathname: string) {
  const match = /^\/comptes\/([^/]+)/.exec(pathname);
  return match ? decodeURIComponent(match[1]) : null;
}

/** Agency mode works across every account; account mode is about one client. */
function navItems(pathname: string, counts: Record<string, number>, role: Role): NavItem[] {
  const accountId = accountIdFrom(pathname);
  // Calendar and reports are the agency's work: hidden from Meta's reviewers.
  const agency = role === "admin";
  if (!accountId)
    return [
      { href: "/", label: "Accueil", short: "Accueil", icon: House, badge: counts.total, exact: true },
      ...(agency
        ? [
            { href: "/calendrier", label: "Calendrier", short: "Calendrier", icon: CalendarDays },
            { href: "/envois", label: "Rapports", short: "Rapports", icon: FileText },
          ]
        : []),
    ];
  const base = `/comptes/${encodeURIComponent(accountId)}`;
  return [
    { href: base, label: "Vue d’ensemble", short: "Aperçu", icon: LayoutDashboard, badge: counts[accountId], exact: true },
    { href: `${base}/statistiques`, label: "Statistiques", short: "Stats", icon: BarChart3 },
    { href: `${base}/commentaires`, label: "Commentaires", short: "Coms", icon: MessageCircle },
    ...(agency
      ? [
          { href: `${base}/editorial`, label: "Calendrier éditorial", short: "Éditorial", icon: CalendarDays },
          { href: `${base}/publication`, label: "Publication", short: "Publication", icon: Send },
          { href: `${base}/rapports`, label: "Rapports", short: "Rapports", icon: FileText },
        ]
      : []),
  ];
}

function isActive(pathname: string, item: NavItem) {
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

type TokenRefreshNotice = { id: string; username: string; refreshedAt: string; expiresAt: string | null };
type CampaignSummary = {
  month: string;
  period: { start: string; end: string };
  items: Array<{ status: string; issue: string | null; recipient: string | null; analysis: string }>;
};
type PendingReports = { month: string; label: string; ready: number; toCheck: number; errors: number; total: number };

const REPORTS_POPUP_KEY = "cynes-reporting:reports-popup-later";

/**
 * Frame of every page: login, account switcher, navigation (sidebar on large screens, tab bar
 * on mobile), the client list shared by the pages, and the notices that can show up anywhere.
 * Whatever reads the URL sits in <Suspense>: /comptes/[id] is only known at request time.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [role, setRole] = useState<Role>("admin");
  const [accounts, setAccounts] = useState<ManagedAccount[]>([]);
  const [alerts, setAlerts] = useState<AlertSummary>([]);
  const [tokenNotices, setTokenNotices] = useState<TokenRefreshNotice[]>([]);
  const [pendingReports, setPendingReports] = useState<PendingReports | null>(null);

  const refreshAccounts = useCallback(async () => {
    const [session, response] = await Promise.all([apiFetch("/api/auth/session"), apiFetch("/api/accounts")]);
    if (session.status === 401 || response.status === 401) {
      setAuthenticated(false);
      return;
    }
    setRole(((await session.json()) as { role: Role }).role);
    setAccounts(await response.json());
    setAuthenticated(true);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void refreshAccounts(), 0);
    return () => window.clearTimeout(timer);
  }, [refreshAccounts]);

  // Session cookie expired mid-use: back to the login screen.
  useEffect(() => {
    const onUnauthorized = () => setAuthenticated(false);
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  // Badges: alerts needing attention (good news excluded), per account and in total.
  useEffect(() => {
    if (!authenticated) return;
    apiFetch("/api/alerts")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { alerts: AlertSummary } | null) => {
        if (data) setAlerts(data.alerts);
      })
      .catch(() => {
        /* The badges are informative only. */
      });
  }, [authenticated]);

  // Tokens renewed in the background since the last visit (see lib/instagram/token-refresh).
  useEffect(() => {
    if (!authenticated || role !== "admin") return;
    apiFetch("/api/accounts/token-refresh")
      .then((r) => (r.ok ? r.json() : []))
      .then((data: TokenRefreshNotice[]) => setTokenNotices(data))
      .catch(() => {
        /* The notice is informative only. */
      });
  }, [authenticated, role]);

  // Monthly reports prepared (on the 2nd, or by hand) but not all sent yet: point to the sending page.
  useEffect(() => {
    if (!authenticated || role !== "admin") return;
    apiFetch("/api/campaigns")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: CampaignSummary | null) => {
        if (!data) return;
        const pending = data.items.filter((item) => item.status !== "sent");
        if (!pending.length) return;
        // "Later" hides it until the next browser session, for this month only.
        try {
          if (sessionStorage.getItem(`${REPORTS_POPUP_KEY}:${data.month}`)) return;
        } catch {
          /* Storage unavailable: show it. */
        }
        const ready = (item: CampaignSummary["items"][number]) =>
          item.status === "ready" && !item.issue && Boolean(item.recipient) && Boolean(item.analysis.trim());
        setPendingReports({
          month: data.month,
          label: formatPeriodLabel(data.period.start, data.period.end),
          ready: pending.filter(ready).length,
          toCheck: pending.filter((item) => item.status === "ready" && !ready(item)).length,
          errors: pending.filter((item) => item.status === "error").length,
          total: pending.length,
        });
      })
      .catch(() => {
        /* The popup is informative only. */
      });
  }, [authenticated, role]);

  const counts = useMemo(() => {
    const result: Record<string, number> = { total: 0 };
    for (const alert of alerts) {
      if (alert.tone === "positive") continue;
      result.total += 1;
      result[alert.accountId] = (result[alert.accountId] ?? 0) + 1;
    }
    return result;
  }, [alerts]);

  function dismissTokenNotices() {
    const ids = tokenNotices.map((notice) => notice.id);
    setTokenNotices([]);
    void apiFetch("/api/accounts/token-refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
  }

  function reportsLater() {
    if (!pendingReports) return;
    try {
      sessionStorage.setItem(`${REPORTS_POPUP_KEY}:${pendingReports.month}`, "1");
    } catch {
      /* Storage unavailable: it will show again next time. */
    }
    setPendingReports(null);
  }

  if (authenticated === false) return <LoginScreen onLoggedIn={refreshAccounts} />;

  const context: ShellContextValue = { accounts, ready: authenticated === true, refreshAccounts, role, setAlertSummary: setAlerts };

  return (
    <ShellContext.Provider value={context}>
      <div className="min-h-screen bg-[#f4f6f8] text-[#172033]">
        {/* Large screens: fixed sidebar. */}
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-[#dfe3e8] bg-white lg:flex">
          <Brand className="px-5 pb-4 pt-5" />
          {role === "reviewer" && <ReviewerBadge className="mx-3 mb-3" />}
          <Suspense fallback={<div className="mx-3 h-12 rounded-[6px] border border-[#dfe3e8]" />}>
            <Sidebar accounts={accounts} counts={counts} role={role} />
          </Suspense>
        </aside>

        {/* Mobile: brand and switcher on top, tabs at the bottom. */}
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-[#dfe3e8] bg-white/95 px-4 py-2.5 backdrop-blur lg:hidden">
          <Suspense fallback={<div className="h-11 flex-1 rounded-[6px] border border-[#dfe3e8]" />}>
            <MobileHeader accounts={accounts} counts={counts} />
          </Suspense>
        </header>

        <main className="pb-24 lg:pb-0 lg:pl-64">
          <div className="mx-auto max-w-[2400px] px-5 py-6 sm:px-8 sm:py-8 2xl:px-12 2xl:py-6">{children}</div>
        </main>

        <Suspense fallback={null}>
          <MobileTabs counts={counts} role={role} />
        </Suspense>
      </div>

      {pendingReports && (
        <Suspense fallback={null}>
          <ReportsReadyGate reports={pendingReports} onLater={reportsLater} />
        </Suspense>
      )}
      {tokenNotices.length > 0 && <TokenRefreshToast notices={tokenNotices} onClose={dismissTokenNotices} />}
    </ShellContext.Provider>
  );
}

function Brand({ className }: { className: string }) {
  return (
    <Link href="/" className={`flex items-center gap-3 ${className}`}>
      <div className="grid size-9 shrink-0 place-items-center rounded-md bg-[#172033] text-sm font-bold text-white">C</div>
      <span className="text-base font-bold">CYNES Reporting</span>
    </Link>
  );
}

function Badge({ count }: { count: number }) {
  return (
    <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[#d4553c] px-1.5 text-[11px] font-bold leading-none text-white">
      {count > 99 ? "99+" : count}
    </span>
  );
}

/** Inside an account, the logo gives way to a way back to the agency home. */
function MobileHeader({ accounts, counts }: { accounts: ManagedAccount[]; counts: Record<string, number> }) {
  const inAccount = accountIdFrom(usePathname()) !== null;
  return (
    <>
      {inAccount ? (
        <Link
          href="/"
          aria-label="Retour à l’accueil"
          className="grid size-12 shrink-0 place-items-center rounded-[6px] border border-[#dfe3e8] bg-white text-[#172033] hover:bg-[#f8f9fb]"
        >
          <ArrowLeft size={18} />
        </Link>
      ) : (
        <Link href="/" aria-label="CYNES Reporting" className="grid size-12 shrink-0 place-items-center rounded-[6px] bg-[#172033] text-base font-bold text-white">
          C
        </Link>
      )}
      <AccountSwitcher accounts={accounts} counts={counts} className="flex-1" />
    </>
  );
}

/** Meta's reviewers see which access they are using, and can sign out (the agency has no such button). */
function ReviewerBadge({ className }: { className: string }) {
  return (
    <div className={`flex items-center justify-between gap-2 rounded-[6px] bg-[#fff4e5] px-3 py-2 text-xs font-semibold text-[#8a4b00] ${className}`}>
      <span>Meta App Review access</span>
      <button
        type="button"
        onClick={() => void fetch("/api/auth/session", { method: "DELETE" }).then(() => window.location.reload())}
        className="underline hover:no-underline"
      >
        Log out
      </button>
    </div>
  );
}

function Sidebar({ accounts, counts, role }: { accounts: ManagedAccount[]; counts: Record<string, number>; role: Role }) {
  const pathname = usePathname();
  const items = navItems(pathname, counts, role);
  return (
    <>
      {accountIdFrom(pathname) !== null && (
        <Link
          href="/"
          className="mx-3 mb-2 flex h-9 items-center gap-2 rounded-[6px] px-3 text-sm font-semibold text-[#5b6472] hover:bg-[#f5f7f9] hover:text-[#172033]"
        >
          <ArrowLeft size={16} />
          Retour à l’accueil
        </Link>
      )}
      <AccountSwitcher accounts={accounts} counts={counts} className="mx-3" />
      <nav className="mt-4 flex flex-1 flex-col gap-1 px-3">
        {items.map((item) => (
          <SidebarLink key={item.href} item={item} active={isActive(pathname, item)} />
        ))}
      </nav>
      <div className="border-t border-[#e5e9ef] px-3 py-3">
        <SidebarLink item={SETTINGS} active={isActive(pathname, SETTINGS)} />
      </div>
    </>
  );
}

function SidebarLink({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`flex h-10 items-center gap-3 rounded-[6px] px-3 text-sm font-semibold transition-colors ${
        active ? "bg-[#eef1f5] text-[#172033]" : "text-[#5b6472] hover:bg-[#f5f7f9] hover:text-[#172033]"
      }`}
    >
      <Icon size={18} className={active ? "text-[#238bd0]" : ""} />
      <span className="flex-1">{item.label}</span>
      {item.badge ? <Badge count={item.badge} /> : null}
    </Link>
  );
}

function MobileTabs({ counts, role }: { counts: Record<string, number>; role: Role }) {
  const pathname = usePathname();
  // Settings belong to the agency view: inside an account the tabs are about that client.
  const items = [...navItems(pathname, counts, role), ...(accountIdFrom(pathname) === null ? [SETTINGS] : [])];
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 grid border-t border-[#dfe3e8] bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((item) => {
        const active = isActive(pathname, item);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
              active ? "text-[#172033]" : "text-[#7a8494]"
            }`}
          >
            {active && <span className="absolute inset-x-6 top-0 h-0.5 rounded-full bg-[#238bd0]" />}
            <span className="relative">
              <Icon size={21} className={active ? "text-[#238bd0]" : ""} />
              {item.badge ? (
                <span className="absolute -right-2.5 -top-1.5">
                  <Badge count={item.badge} />
                </span>
              ) : null}
            </span>
            {item.short}
          </Link>
        );
      })}
    </nav>
  );
}

/** Switches between every account (agency mode) and one client (account mode), keeping the current tab. */
function AccountSwitcher({
  accounts,
  counts,
  className,
}: {
  accounts: ManagedAccount[];
  counts: Record<string, number>;
  className: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const currentId = accountIdFrom(pathname);
  const current = accounts.find((account) => account.id === currentId);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  function choose(id: string | null) {
    setOpen(false);
    if (!id) return router.push("/");
    // Same tab for another client (statistiques, rapports), or the overview.
    const tab = currentId ? pathname.slice(`/comptes/${encodeURIComponent(currentId)}`.length) : "";
    router.push(`/comptes/${encodeURIComponent(id)}${tab}`);
  }

  return (
    <div ref={container} className={`relative ${className}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={`flex h-12 w-full items-center gap-3 rounded-[6px] border bg-white px-2.5 text-left outline-none transition-colors hover:bg-[#f8f9fb] lg:h-14 ${
          open ? "border-[#238bd0] ring-1 ring-[#238bd0]" : "border-[#dfe3e8]"
        }`}
      >
        {current ? (
          <AccountAvatar accountId={current.id} className="size-8" iconSize={16} />
        ) : (
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#eef1f5] text-[#172033]">
            <Building2 size={16} />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-semibold uppercase tracking-wide text-[#7a8494]">
            {current ? "Compte" : "Vue agence"}
          </span>
          <span className="block truncate text-sm font-bold">{current ? `@${current.username}` : "Tous les comptes"}</span>
        </span>
        <ChevronsUpDown size={16} className="shrink-0 text-[#7a8494]" />
      </button>
      {open && (
        <div
          role="listbox"
          className="absolute left-0 top-[calc(100%+6px)] z-50 max-h-[60vh] w-full min-w-72 overflow-y-auto rounded-[6px] border border-[#dfe3e8] bg-white p-1 shadow-[0_12px_30px_rgba(23,32,51,0.16)]"
        >
          <SwitcherOption selected={!current} onClick={() => choose(null)} icon={<Building2 size={15} />} label="Tous les comptes" count={counts.total} agency />
          {accounts.length > 0 && <div className="my-1 border-t border-[#eef1f4]" />}
          {accounts.map((account) => (
            <SwitcherOption
              key={account.id}
              selected={account.id === current?.id}
              onClick={() => choose(account.id)}
              icon={<AccountAvatar accountId={account.id} className="size-7" iconSize={14} />}
              label={`@${account.username}`}
              count={counts[account.id]}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function SwitcherOption({
  selected,
  onClick,
  icon,
  label,
  count,
  agency,
}: {
  selected: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  count?: number;
  agency?: boolean;
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-[4px] px-2.5 py-2.5 text-left text-sm ${selected ? "bg-[#eef5fa] font-semibold" : "hover:bg-[#f5f7f9]"}`}
    >
      {agency ? <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#eef1f5] text-[#172033]">{icon}</span> : icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count ? <Badge count={count} /> : null}
      {selected && <Check size={16} className="shrink-0 text-[#178153]" />}
    </button>
  );
}

function ReportsReadyGate({ reports, onLater }: { reports: PendingReports; onLater: () => void }) {
  const pathname = usePathname();
  if (pathname === "/envois" || pathname.endsWith("/rapports")) return null;
  return <ReportsReadyDialog reports={reports} onLater={onLater} />;
}

function LoginScreen({ onLoggedIn }: { onLoggedIn: () => Promise<void> }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function login(event: React.FormEvent) {
    event.preventDefault();
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (response.ok) {
      setError("");
      await onLoggedIn();
    } else setError("Mot de passe incorrect.");
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#f4f6f8] px-5 text-[#172033]">
      <form
        onSubmit={login}
        className="w-full max-w-[390px] rounded-[6px] border border-[#dfe3e8] bg-white p-8 shadow-[0_8px_30px_rgba(23,32,51,0.08)]"
      >
        <div className="mb-7 flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded bg-[#172033] font-bold text-white">C</div>
          <div>
            <h1 className="text-lg font-bold">CYNES Reporting</h1>
            <p className="text-xs text-[#687386]">Espace d’administration</p>
          </div>
        </div>
        <label className="text-xs font-semibold uppercase text-[#687386]">
          Mot de passe
          <div className="relative mt-2">
            <KeyRound className="absolute left-3 top-3 text-[#687386]" size={18} />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-11 w-full border border-[#cfd5dd] pl-10 pr-3 outline-none focus:border-[#238bd0]"
              autoFocus
              required
            />
          </div>
        </label>
        <button className="mt-4 h-11 w-full bg-[#172033] font-semibold text-white hover:bg-[#273550]">Se connecter</button>
        {error && <p className="mt-4 border-l-2 border-red-500 pl-3 text-sm text-red-700">{error}</p>}
      </form>
    </main>
  );
}

function ReportsReadyDialog({ reports, onLater }: { reports: PendingReports; onLater: () => void }) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") onLater();
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [onLater]);
  const month = reports.label.toLowerCase();
  const stats = [
    { value: reports.ready, label: reports.ready > 1 ? "Prêts" : "Prêt", color: "#178153" },
    { value: reports.toCheck, label: "À vérifier", color: "#b26a00" },
    { value: reports.errors, label: reports.errors > 1 ? "Erreurs" : "Erreur", color: "#a82c35" },
  ];
  return (
    // Closed only with the cross, "Later" or Escape: a click beside it does nothing.
    <div className="fixed inset-0 z-50 grid place-items-center bg-[#172033]/45 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="reports-ready-title" className="relative w-full max-w-md overflow-hidden rounded-[8px] bg-white shadow-2xl">
        <div className="h-1 bg-[#45a7ee]" />
        <button
          type="button"
          onClick={onLater}
          aria-label="Fermer"
          className="absolute right-3 top-4 grid size-9 place-items-center text-[#687386] hover:bg-[#f1f3f5] hover:text-[#172033]"
        >
          <X size={19} />
        </button>
        <div className="p-6 sm:p-7">
          <div className="grid size-12 place-items-center rounded-full bg-[#eef5fa] text-[#238bd0]">
            <Send size={22} />
          </div>
          <h2 id="reports-ready-title" className="mt-4 text-xl font-bold">
            {reports.total > 1 ? `Vos ${reports.total} rapports` : "Votre rapport"} de {month}{" "}
            {reports.total > 1 ? "sont prêts" : "est prêt"}
          </h2>
          <p className="mt-2 text-sm leading-6 text-[#5b6472]">
            {reports.total > 1 ? "Relisez-les puis envoyez-les" : "Relisez-le puis envoyez-le"} à vos clients. Rien n’est
            parti sans votre validation.
          </p>
          <div className="mt-5 grid grid-cols-3 gap-2">
            {stats.map((stat) => (
              <div key={stat.label} className="rounded-[6px] border border-[#e5e9ef] bg-[#fafbfc] px-2 py-3 text-center">
                <div className="text-2xl font-bold" style={{ color: stat.value ? stat.color : "#a3abb8" }}>
                  {stat.value}
                </div>
                <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#687386]">{stat.label}</div>
              </div>
            ))}
          </div>
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={onLater} className="h-11 px-4 text-sm font-semibold text-[#536074] hover:bg-[#f1f3f5]">
              Plus tard
            </button>
            <Link
              href="/envois"
              autoFocus
              onClick={onLater}
              className="flex h-11 items-center justify-center gap-2 bg-[#172033] px-5 text-sm font-semibold text-white hover:bg-[#273550]"
            >
              Voir les rapports
              <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

function TokenRefreshToast({ notices, onClose }: { notices: TokenRefreshNotice[]; onClose: () => void }) {
  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-20 z-50 border border-[#cfe8d8] bg-white p-4 shadow-lg sm:inset-x-auto sm:right-6 sm:w-[320px] lg:bottom-6"
    >
      <div className="flex items-start gap-3">
        <div className="grid size-8 shrink-0 place-items-center rounded-full bg-[#e7f6ec] text-[#1f8a4c]">
          <KeyRound size={16} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold">{notices.length > 1 ? "Tokens Instagram renouvelés" : "Token Instagram renouvelé"}</p>
          <ul className="mt-1 space-y-1 text-sm text-[#5b6472]">
            {notices.map((notice) => (
              <li key={notice.id}>
                <span className="font-semibold text-[#172033]">@{notice.username}</span>
              </li>
            ))}
          </ul>
        </div>
        <button onClick={onClose} aria-label="Fermer" className="grid size-7 shrink-0 place-items-center text-[#7a8494] hover:text-[#172033]">
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
