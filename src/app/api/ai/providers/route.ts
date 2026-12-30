import { NextResponse } from "next/server";
import { configuredProviders } from "@/lib/ai/provider";
import { requireAdmin } from "@/lib/auth/access";

/** GET — which AIs have their key set, and their models, for the switch next to Dicter. */
export async function GET() {
  const access = await requireAdmin();
  if (access.response) return access.response;
  return NextResponse.json(configuredProviders());
}
