import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth/session";
import { isReportData } from "@/lib/pdf/generate";
import { EMAIL_PATTERN, EmailConfigurationError, sendReportEmail } from "@/lib/email/report-mail";

export async function POST(request: Request) {
  if (!await isAuthenticated()) return NextResponse.json({ error: "Votre session a expiré : reconnectez-vous." }, { status: 401 });
  try {
    const payload = await request.json() as Record<string, unknown>;
    const report = payload.report;
    const recipient = typeof payload.recipient === "string" ? payload.recipient.trim() : "";
    const subject = typeof payload.subject === "string" ? payload.subject.trim().slice(0, 180) : "";
    const message = typeof payload.message === "string" ? payload.message.trim().slice(0, 3000) : "";
    const analysis = typeof payload.analysis === "string" ? payload.analysis.slice(0, 1400) : "";
    if (!isReportData(report)) return NextResponse.json({ error: "Données de rapport invalides." }, { status: 400 });
    if (!EMAIL_PATTERN.test(recipient)) return NextResponse.json({ error: "Adresse e-mail destinataire invalide." }, { status: 400 });
    if (!subject) return NextResponse.json({ error: "L’objet du message est obligatoire." }, { status: 400 });
    const { simulated } = await sendReportEmail({ report, analysis, recipient, subject, message });
    return NextResponse.json(simulated ? { success: true, simulated: true } : { success: true });
  } catch (error) {
    if (error instanceof EmailConfigurationError) return NextResponse.json({ error: error.message }, { status: 503 });
    console.error("Report email delivery failed", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "Le rapport n’a pas pu être envoyé. Vérifiez la configuration e-mail." }, { status: 500 });
  }
}
