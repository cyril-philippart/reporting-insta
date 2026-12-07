import Link from "next/link";

const LINKS = [
  { href: "/", label: "Tableau de bord", short: "Tableau" },
  { href: "/envois", label: "Envoi des rapports", short: "Envois" },
] as const;

/** Shared top bar: brand, navigation between the dashboard and the monthly sending page, page actions. */
export function AppHeader({ active, children }: { active: "/" | "/envois"; children?: React.ReactNode }) {
  return (
    <header className="border-b border-[#dfe3e8] bg-white">
      <div className="mx-auto flex max-w-[2400px] items-center justify-between gap-3 px-5 py-4 sm:px-8 2xl:px-12 2xl:py-3">
        <div className="flex min-w-0 items-center gap-3 sm:gap-6">
          <Link href="/" className="flex items-center gap-3">
            <div className="grid size-9 shrink-0 place-items-center rounded-md bg-[#172033] text-sm font-bold text-white">
              C
            </div>
            <span className="hidden text-lg font-bold md:inline">CYNES Reporting</span>
          </Link>
          <nav className="flex gap-1">
            {LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active === link.href ? "page" : undefined}
                className={`flex h-9 items-center px-3 text-sm font-semibold ${
                  active === link.href
                    ? "bg-[#eef1f5] text-[#172033]"
                    : "text-[#687386] hover:bg-[#f5f7f9] hover:text-[#172033]"
                }`}
              >
                <span className="sm:hidden">{link.short}</span>
                <span className="hidden sm:inline">{link.label}</span>
              </Link>
            ))}
          </nav>
        </div>
        {children}
      </div>
    </header>
  );
}
