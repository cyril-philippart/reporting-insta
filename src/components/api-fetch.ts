export const UNAUTHORIZED_EVENT = "cynes-reporting:unauthorized";

/** fetch for the app's API: an expired session (401) sends the user back to the login screen. */
export async function apiFetch(input: string, init?: RequestInit) {
  const response = await fetch(input, init);
  if (response.status === 401) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  return response;
}
