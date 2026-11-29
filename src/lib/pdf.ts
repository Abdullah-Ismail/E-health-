import type { TDocumentDefinitions } from "pdfmake/interfaces";

// pdfmake's server entry (PdfPrinter). Standard PDF fonts avoid shipping TTFs.
const FONTS = {
  Helvetica: {
    normal: "Helvetica",
    bold: "Helvetica-Bold",
    italics: "Helvetica-Oblique",
    bolditalics: "Helvetica-BoldOblique",
  },
};

export async function generatePdf(docDefinition: TDocumentDefinitions): Promise<Buffer> {
  const PdfPrinter = (await import("pdfmake")).default;
  const printer = new PdfPrinter(FONTS);
  const doc = printer.createPdfKitDocument({
    defaultStyle: { font: "Helvetica", fontSize: 10 },
    ...docDefinition,
  });

  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });
}

export function pdfResponse(buffer: Buffer, filename: string): Response {
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Length": String(buffer.length),
    },
  });
}
