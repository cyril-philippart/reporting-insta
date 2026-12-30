import { chromium } from "playwright";
import type { ReportData } from "@/lib/reporting/types";
import { renderReportHtml } from "./template";

export async function generateReportPdf(data: ReportData, analysis: string) {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(renderReportHtml(data, analysis), { waitUntil: "load" });
    return await page.pdf({ format: "A4", landscape: false, printBackground: true });
  } finally {
    await browser.close();
  }
}
