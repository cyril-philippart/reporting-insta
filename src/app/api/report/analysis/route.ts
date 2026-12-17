import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/access";
import { generateReportAnalysis } from "@/lib/ai/analysis";
import type { ReportData } from "@/lib/reporting/types";

export async function POST(request: Request) {
  // Open to the reviewers: works only on the report data the browser already has.
  const access = await requireSession();
  if (access.response) return access.response;
  try {
    const report = await request.json() as ReportData;
    return NextResponse.json({ analysis: await generateReportAnalysis(report) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "L’analyse IA est indisponible." }, { status: 502 });
  }
}
