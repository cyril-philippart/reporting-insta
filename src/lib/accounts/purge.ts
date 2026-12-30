import { deleteAccount, listAccounts } from "./store";
import { pruneAlerts } from "../alerts/store";
import { deleteAccountPlans } from "../calendar/plans";
import { deleteAccountPlannedPosts } from "../calendar/store";
import { deleteAccountCampaigns } from "../campaigns/store";
import { deleteAccountCommentReads } from "../comments/store";
import { deleteMonthlyHistory } from "../history/store";

/**
 * Removes an account and everything kept about it: token, reports, monthly history, alerts,
 * overview, when its comments were last seen, planned posts with their pictures and videos, and the AI plan proposed. This is what the privacy policy
 * promises when a client leaves or asks for deletion.
 */
export function purgeAccount(id: string) {
  deleteAccount(id);
  deleteAccountCampaigns(id);
  deleteMonthlyHistory(id);
  deleteAccountPlannedPosts(id);
  deleteAccountPlans(id);
  deleteAccountCommentReads(id);
  pruneAlerts(listAccounts().map((account) => account.id));
}
