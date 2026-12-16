import { AppShell } from "@/components/app-shell";

/** Every page of the tool: login, sidebar and account context. Public pages (privacy policy) live outside. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
