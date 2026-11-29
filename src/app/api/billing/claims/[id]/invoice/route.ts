import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { generatePdf, pdfResponse } from "@/lib/pdf";
import { fail } from "@/lib/api";
import { format } from "date-fns";

export const runtime = "nodejs";

interface ClaimRow {
  id: string; patient_id: string; amount: string; covered_amount: string; copay: string;
  currency: string; status: string; submitted_at: string; insurance_provider: string | null;
  policy_number: string | null; description: string | null;
  appointment_date: string | null; doctor_first_name: string | null; doctor_last_name: string | null;
  specialization: string | null; hospital: string | null;
}

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const result = await query<ClaimRow>(
      `SELECT c.*, a.scheduled_at AS appointment_date,
              u.first_name AS doctor_first_name, u.last_name AS doctor_last_name,
              d.specialization, d.hospital
       FROM insurance_claims c
       LEFT JOIN appointments a ON c.appointment_id = a.id
       LEFT JOIN doctors d ON a.doctor_id = d.id
       LEFT JOIN users u ON d.user_id = u.id
       WHERE c.id = $1`,
      [params.id]
    );
    const claim = result.rows[0];
    if (!claim) return fail("Claim not found", 404);
    if (claim.patient_id !== session.user.id) return fail("Forbidden", 403);

    const money = (v: string | number) => `${parseFloat(String(v)).toFixed(2)} ${claim.currency || "USD"}`;
    const copay = parseFloat(claim.copay) || Math.max(0, parseFloat(claim.amount) - parseFloat(claim.covered_amount));

    const buffer = await generatePdf({
      pageSize: "A4",
      pageMargins: [40, 100, 40, 70],
      header: {
        margin: [40, 30, 40, 0],
        columns: [
          { text: "eHealth", color: "#1a7a54", bold: true, fontSize: 20 },
          { text: "INVOICE", alignment: "right", fontSize: 16, bold: true, color: "#475569", margin: [0, 4, 0, 0] },
        ],
      },
      footer: {
        margin: [40, 20, 40, 0],
        stack: [
          { canvas: [{ type: "line", x1: 0, y1: 0, x2: 515, y2: 0, lineColor: "#e2e8f0" }] },
          { text: "eHealth National Patient Portal · billing@ehealth.example · +962 6 000 0000", fontSize: 7, color: "#94a3b8", margin: [0, 6, 0, 0] },
        ],
      },
      content: [
        {
          columns: [
            {
              stack: [
                { text: "BILLED TO", fontSize: 8, bold: true, color: "#94a3b8" },
                { text: `${session.user.firstName} ${session.user.lastName}`, fontSize: 11, bold: true, margin: [0, 2, 0, 2] },
                { text: `National ID: ${session.user.nationalId}`, fontSize: 9, color: "#475569" },
                { text: claim.insurance_provider ? `Insurance: ${claim.insurance_provider} (policy ${claim.policy_number || "—"})` : "", fontSize: 9, color: "#475569" },
              ],
            },
            {
              stack: [
                { text: "INVOICE DETAILS", fontSize: 8, bold: true, color: "#94a3b8" },
                { text: `Claim ID: ${claim.id.slice(0, 8).toUpperCase()}`, fontSize: 9, margin: [0, 2, 0, 1] },
                { text: `Date: ${format(new Date(claim.submitted_at), "dd MMM yyyy")}`, fontSize: 9 },
                { text: `Status: ${claim.status.toUpperCase()}`, fontSize: 9, bold: true, color: claim.status === "paid" ? "#1a7a54" : "#b45309" },
              ],
              alignment: "right",
            },
          ],
          margin: [0, 0, 0, 20],
        },
        {
          table: {
            headerRows: 1,
            widths: ["*", "auto"],
            body: [
              [
                { text: "Service", bold: true, fillColor: "#eef8f4" },
                { text: "Amount", bold: true, fillColor: "#eef8f4", alignment: "right" },
              ],
              [
                {
                  stack: [
                    { text: claim.description || "Medical consultation", bold: true },
                    {
                      text: [
                        claim.doctor_first_name ? `Dr. ${claim.doctor_first_name} ${claim.doctor_last_name}` : "",
                        claim.specialization ? ` · ${claim.specialization}` : "",
                        claim.hospital ? ` · ${claim.hospital}` : "",
                        claim.appointment_date ? ` · ${format(new Date(claim.appointment_date), "dd MMM yyyy")}` : "",
                      ].join(""),
                      fontSize: 8, color: "#64748b", margin: [0, 2, 0, 0],
                    },
                  ],
                },
                { text: money(claim.amount), alignment: "right" },
              ],
            ],
          },
          layout: "lightHorizontalLines",
          margin: [0, 0, 0, 16],
        },
        {
          columns: [
            { text: "" },
            {
              width: 220,
              table: {
                widths: ["*", "auto"],
                body: [
                  ["Total", { text: money(claim.amount), alignment: "right" }],
                  [{ text: "Covered by insurance", color: "#475569" }, { text: `− ${money(claim.covered_amount)}`, alignment: "right", color: "#1a7a54" }],
                  [{ text: "Patient copay", bold: true }, { text: money(copay), alignment: "right", bold: true }],
                ],
              },
              layout: "noBorders",
            },
          ],
        },
      ],
    });

    await logAudit(session.user.id, "DOWNLOAD_INVOICE", "insurance_claims", claim.id, req);
    return pdfResponse(buffer, `invoice-${claim.id.slice(0, 8)}.pdf`);
  } catch (err) {
    console.error("Invoice error:", err);
    return fail("Server error", 500);
  }
}
