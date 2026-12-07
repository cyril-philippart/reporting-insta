import { NextRequest, NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth/session";
import { getCampaignItem, updateDraft } from "@/lib/campaigns/store";
import { CampaignError, regenerateAnalysis } from "@/lib/campaigns/service";
import { EMAIL_PATTERN } from "@/lib/email/report-mail";
import { generateReportPdf } from "@/lib/pdf/generate";

const unauthorized = () => NextResponse.json({ error: "Votre session a expiré : reconnectez-vous." }, { status: 401 });

/** PDF of a prepared report, exactly as it will be sent. */
export async function GET(request: NextRequest) {
  if (!(await isAuthenticated())) return unauthorized();
  const month = request.nextUrl.searchParams.get("month") ?? "";
  const accountId = request.nextUrl.searchParams.get("accountId") ?? "";
  const item = getCampaignItem(month, accountId);
  if (!item?.report) return NextResponse.json({ error: "Rapport introuvable." }, { status: 404 });
  try {
    const pdf = await generateReportPdf(item.report, item.analysis);
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="cynes-instagram-${item.username}-${month}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "Le rapport PDF n’a pas pu être généré." }, { status: 500 });
  }
}

/** { month, accountId, analysis?, recipient?, subject?, message? } saves edits; { regenerate: true } returns a new AI analysis. */
export async function PATCH(request: Request) {
  if (!(await isAuthenticated())) return unauthorized();
  try {
    const payload = (await request.json()) as Record<string, unknown>;
    const month = String(payload.month ?? "");
    const accountId = String(payload.accountId ?? "");
    if (payload.regenerate === true)
      return NextResponse.json({ analysis: await regenerateAnalysis(month, accountId) });
    const analysis = typeof payload.analysis === "string" ? payload.analysis.trim().slice(0, 1400) : undefined;
    const recipient = typeof payload.recipient === "string" ? payload.recipient.trim().toLowerCase() : undefined;
    const subject = typeof payload.subject === "string" ? payload.subject.trim().slice(0, 180) : undefined;
    const message = typeof payload.message === "string" ? payload.message.trim().slice(0, 3000) : undefined;
    if (recipient !== undefined && !EMAIL_PATTERN.test(recipient))
      return NextResponse.json({ error: "Adresse e-mail invalide." }, { status: 400 });
    if (subject === "") return NextResponse.json({ error: "L’objet du message est obligatoire." }, { status: 400 });
    if (message === "") return NextResponse.json({ error: "Le message est obligatoire." }, { status: 400 });
    if (analysis === "") return NextResponse.json({ error: "L’analyse est obligatoire." }, { status: 400 });
    if (!updateDraft(month, accountId, { analysis, recipient, subject, message }))
      return NextResponse.json({ error: "Ce rapport n’est plus modifiable." }, { status: 409 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Modification impossible.";
    return NextResponse.json({ error: message }, { status: error instanceof CampaignError ? 400 : 502 });
  }
}
