import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { generatePdf, pdfResponse } from "@/lib/pdf";
import { fail } from "@/lib/api";
import { format } from "date-fns";

export const runtime = "nodejs";

interface VaccinationRow {
  vaccine_name: string;
  dose: string | null;
  administered_at: string;
  batch_number: string | null;
  administered_by: string | null;
  location: string | null;
}

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const result = await query<VaccinationRow>(
      "SELECT * FROM vaccinations WHERE patient_id = $1 ORDER BY administered_at ASC",
      [session.user.id]
    );
    if (result.rows.length === 0) return fail("No vaccinations on record", 404);

    const rows = result.rows.map((v) => [
      { text: v.vaccine_name, bold: true },
      v.dose || "—",
      format(new Date(v.administered_at), "dd MMM yyyy"),
      v.batch_number || "—",
      v.location || v.administered_by || "—",
    ]);

    const buffer = await generatePdf({
      pageSize: "A4",
      pageMargins: [40, 100, 40, 70],
      header: {
        margin: [40, 30, 40, 0],
        columns: [
          { text: "eHealth", color: "#1a7a54", bold: true, fontSize: 20 },
          { text: "OFFICIAL VACCINATION CERTIFICATE", alignment: "right", fontSize: 11, bold: true, color: "#475569", margin: [0, 6, 0, 0] },
        ],
      },
      footer: (currentPage: number, pageCount: number) => ({
        margin: [40, 20, 40, 0],
        columns: [
          { text: "This certificate is issued electronically by the eHealth national patient portal.", fontSize: 7, color: "#94a3b8" },
          { text: `Page ${currentPage} of ${pageCount}`, alignment: "right", fontSize: 7, color: "#94a3b8" },
        ],
      }),
      content: [
        {
          table: {
            widths: ["auto", "*"],
            body: [
              [{ text: "Patient name", bold: true, color: "#475569" }, `${session.user.firstName} ${session.user.lastName}`],
              [{ text: "National ID", bold: true, color: "#475569" }, session.user.nationalId],
              [{ text: "Date of birth", bold: true, color: "#475569" }, format(new Date(session.user.dateOfBirth), "dd MMM yyyy")],
              [{ text: "Issued on", bold: true, color: "#475569" }, format(new Date(), "dd MMM yyyy HH:mm")],
            ],
          },
          layout: "noBorders",
          margin: [0, 0, 0, 20],
        },
        { text: "Immunization history", fontSize: 13, bold: true, margin: [0, 0, 0, 8] },
        {
          table: {
            headerRows: 1,
            widths: ["*", "auto", "auto", "auto", "*"],
            body: [
              [
                { text: "Vaccine", bold: true, fillColor: "#eef8f4" },
                { text: "Dose", bold: true, fillColor: "#eef8f4" },
                { text: "Date", bold: true, fillColor: "#eef8f4" },
                { text: "Batch no.", bold: true, fillColor: "#eef8f4" },
                { text: "Facility", bold: true, fillColor: "#eef8f4" },
              ],
              ...rows,
            ],
          },
          layout: "lightHorizontalLines",
        },
        {
          margin: [0, 50, 0, 0],
          columns: [
            { text: "" },
            {
              width: 180,
              stack: [
                { canvas: [{ type: "ellipse", x: 90, y: 30, r1: 60, r2: 30, lineColor: "#1a7a54", lineWidth: 1.5 }] },
                { text: "OFFICIAL STAMP", alignment: "center", color: "#1a7a54", fontSize: 8, margin: [0, -38, 0, 0] },
                { text: "Ministry of Health", alignment: "center", color: "#1a7a54", fontSize: 7 },
              ],
            },
          ],
        },
      ],
    });

    await logAudit(session.user.id, "DOWNLOAD_VACCINATION_CERTIFICATE", "vaccinations", null, req);
    return pdfResponse(buffer, `vaccination-certificate-${session.user.nationalId}.pdf`);
  } catch (err) {
    console.error("Vaccination certificate error:", err);
    return fail("Server error", 500);
  }
}
