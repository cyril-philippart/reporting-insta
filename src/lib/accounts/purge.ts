import { deleteAccount, listAccounts } from "./store";
import { pruneAlerts } from "../alerts/store";
import { deleteAccountCampaigns } from "../campaigns/store";
import { deleteMonthlyHistory } from "../history/store";

/**
 * Removes an account and everything kept about it: token, reports, monthly history, alerts and
 * overview. This is what the privacy policy promises when a client leaves or asks for deletion.
 */
export function purgeAccount(id: string) {
  deleteAccount(id);
  deleteAccountCampaigns(id);
  deleteMonthlyHistory(id);
  pruneAlerts(listAccounts().map((account) => account.id));
}
