import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { generatePdf, pdfResponse } from "@/lib/pdf";
import { fail } from "@/lib/api";
import { format } from "date-fns";
import type { TableCell } from "pdfmake/interfaces";

export const runtime = "nodejs";

interface RxRow {
  id: string;
  patient_id: string;
  issued_at: string;
  valid_until: string;
  status: string;
  doctor_first_name: string | null;
  doctor_last_name: string | null;
  license_number: string | null;
  specialization: string | null;
  medications: { name: string; dosage: string; frequency: string; duration: string | null; quantity: number | null; instructions: string | null }[];
}

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const result = await query<RxRow>(
      `SELECT p.id, p.patient_id, p.issued_at, p.valid_until, p.status,
              u.first_name AS doctor_first_name, u.last_name AS doctor_last_name,
              d.license_number, d.specialization,
              COALESCE(json_agg(json_build_object(
                'name', pm.name, 'dosage', pm.dosage, 'frequency', pm.frequency,
                'duration', pm.duration, 'quantity', pm.quantity, 'instructions', pm.instructions
              ) ORDER BY pm.name) FILTER (WHERE pm.id IS NOT NULL), '[]') AS medications
       FROM prescriptions p
       LEFT JOIN users u ON p.doctor_id = u.id
       LEFT JOIN doctors d ON d.user_id = u.id
       LEFT JOIN prescription_medications pm ON pm.prescription_id = p.id
       WHERE p.id = $1
       GROUP BY p.id, u.first_name, u.last_name, d.license_number, d.specialization`,
      [params.id]
    );

    const rx = result.rows[0];
    if (!rx) return fail("Prescription not found", 404);
    if (rx.patient_id !== session.user.id) return fail("Forbidden", 403);

    const medRows: TableCell[][] = rx.medications.map((m, i) => [
      { text: String(i + 1), color: "#94a3b8" },
      { stack: [{ text: m.name, bold: true }, { text: m.instructions || "", fontSize: 8, color: "#64748b", margin: [0, 2, 0, 0] }] },
      m.dosage,
      m.frequency,
      m.duration || "—",
      m.quantity != null ? String(m.quantity) : "—",
    ]);

    const buffer = await generatePdf({
      pageSize: "A4",
      pageMargins: [40, 100, 40, 80],
      header: {
        margin: [40, 30, 40, 0],
        columns: [
          { text: "eHealth", color: "#1a7a54", bold: true, fontSize: 20 },
          { text: "MEDICAL PRESCRIPTION", alignment: "right", fontSize: 12, bold: true, color: "#475569", margin: [0, 6, 0, 0] },
        ],
      },
      footer: {
        margin: [40, 20, 40, 0],
        stack: [
          { canvas: [{ type: "line", x1: 0, y1: 0, x2: 515, y2: 0, lineColor: "#e2e8f0" }] },
          { text: "This prescription was issued electronically via the eHealth patient portal and is valid without a handwritten signature.", fontSize: 7, color: "#94a3b8", margin: [0, 6, 0, 0] },
          { text: `Prescription ID: ${rx.id}`, fontSize: 7, color: "#94a3b8" },
        ],
      },
      content: [
        {
          columns: [
            {
              stack: [
                { text: "PATIENT", fontSize: 8, bold: true, color: "#94a3b8" },
                { text: `${session.user.firstName} ${session.user.lastName}`, fontSize: 12, bold: true, margin: [0, 2, 0, 2] },
                { text: `National ID: ${session.user.nationalId}`, fontSize: 9, color: "#475569" },
                { text: `Date of birth: ${format(new Date(session.user.dateOfBirth), "dd MMM yyyy")}`, fontSize: 9, color: "#475569" },
              ],
            },
            {
              stack: [
                { text: "PRESCRIBER", fontSize: 8, bold: true, color: "#94a3b8" },
                { text: rx.doctor_first_name ? `Dr. ${rx.doctor_first_name} ${rx.doctor_last_name}` : "—", fontSize: 12, bold: true, margin: [0, 2, 0, 2] },
                { text: rx.specialization || "", fontSize: 9, color: "#475569" },
                { text: rx.license_number ? `License no: ${rx.license_number}` : "", fontSize: 9, color: "#475569" },
              ],
              alignment: "right",
            },
          ],
          margin: [0, 0, 0, 16],
        },
        {
          columns: [
            { text: [{ text: "Issued: ", color: "#94a3b8", fontSize: 9 }, { text: format(new Date(rx.issued_at), "dd MMM yyyy"), fontSize: 9 }] },
            { text: [{ text: "Valid until: ", color: "#94a3b8", fontSize: 9 }, { text: format(new Date(rx.valid_until), "dd MMM yyyy"), fontSize: 9 }], alignment: "right" },
          ],
          margin: [0, 0, 0, 14],
        },
        { text: "Rx  Medications", fontSize: 13, bold: true, margin: [0, 0, 0, 8] },
        {
          table: {
            headerRows: 1,
            widths: [16, "*", "auto", "auto", "auto", "auto"],
            body: [
              [
                { text: "#", bold: true, fillColor: "#eef8f4" },
                { text: "Medication", bold: true, fillColor: "#eef8f4" },
                { text: "Dosage", bold: true, fillColor: "#eef8f4" },
                { text: "Frequency", bold: true, fillColor: "#eef8f4" },
                { text: "Duration", bold: true, fillColor: "#eef8f4" },
                { text: "Qty", bold: true, fillColor: "#eef8f4" },
              ],
              ...medRows,
            ],
          },
          layout: "lightHorizontalLines",
        },
        {
          // Same payload as the QR in the patient portal, so a printed copy can be scanned at a pharmacy
          stack: [
            { qr: JSON.stringify({ prescriptionId: rx.id, nationalId: session.user.nationalId }), fit: 110, alignment: "center" },
            { text: "Scan at any pharmacy to dispense", fontSize: 8, color: "#94a3b8", alignment: "center", margin: [0, 6, 0, 0] },
          ],
          margin: [0, 28, 0, 0],
          unbreakable: true,
        },
      ],
    });

    await logAudit(session.user.id, "DOWNLOAD_PRESCRIPTION_PDF", "prescriptions", rx.id, req);
    return pdfResponse(buffer, `prescription-${rx.id.slice(0, 8)}.pdf`);
  } catch (err) {
    console.error("Prescription PDF error:", err);
    return fail("Server error", 500);
  }
}
