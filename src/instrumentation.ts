export async function register() {
  // Background jobs need Node.js (SQLite, timers); skip the Edge runtime.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { scheduleTokenRefresh } = await import("@/lib/instagram/token-refresh");
  scheduleTokenRefresh();
  const { scheduleMonthlyPreparation } = await import("@/lib/campaigns/schedule");
  scheduleMonthlyPreparation();
  const { scheduleAlertScans } = await import("@/lib/alerts/scan");
  scheduleAlertScans();
}
