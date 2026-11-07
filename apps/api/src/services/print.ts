import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { SCAN_SOURCE_PARAMS } from '@tapreview/shared';

const A6 = { width: 297.64, height: 419.53 };
const BRAND_BLUE = '#0058bd';
const INK = '#111c2d';
const MUTED = '#424753';

/** The URL written to a stand's NFC tag (`nfc`) or printed as its QR code (`qr`). */
export function standUrl(publicBaseUrl: string, standId: string, source: 'nfc' | 'qr'): string {
  return `${publicBaseUrl}/r/${standId}?s=${SCAN_SOURCE_PARAMS.get(source) ?? 'q'}`;
}

export function qrPng(url: string): Promise<Buffer> {
  return QRCode.toBuffer(url, { type: 'png', errorCorrectionLevel: 'M', margin: 2, width: 600, color: { dark: INK, light: '#ffffff' } });
}

export interface StandInsert {
  readonly standId: string;
  readonly merchantName: string | null;
  readonly qrUrl: string;
}

function collectPdf(document: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    document.on('data', (chunk: Buffer) => chunks.push(chunk));
    document.on('end', () => resolve(Buffer.concat(chunks)));
    document.on('error', reject);
    document.end();
  });
}

/** Print-ready A6 card that slides into the acrylic stand. */
export async function standInsertPdf({ standId, merchantName, qrUrl }: StandInsert): Promise<Buffer> {
  const qr = await qrPng(qrUrl);
  // Zero page margins: every block is placed explicitly, so text near the bottom never spills onto a second page.
  const document = new PDFDocument({ size: [A6.width, A6.height], margin: 0, info: { Title: `${standId} insert`, Author: 'TapReview Dhoraji' } });
  const contentWidth = A6.width - 48;
  const qrSize = 170;

  document.rect(0, 0, A6.width, 8).fill(BRAND_BLUE);
  document.fillColor(MUTED).font('Helvetica-Bold').fontSize(9).text('TAP YOUR PHONE OR SCAN', 24, 30, { width: contentWidth, align: 'center', characterSpacing: 1.2 });
  document.fillColor(INK).font('Helvetica-Bold').fontSize(20).text('How was your visit?', 24, 48, { width: contentWidth, align: 'center' });
  // One line only: a long name must not run into the QR code below it.
  if (merchantName) {
    document.fillColor(MUTED).font('Helvetica').fontSize(11).text(merchantName, 24, 76, { width: contentWidth, align: 'center', lineBreak: false, ellipsis: true, height: 14 });
  }

  document.image(qr, (A6.width - qrSize) / 2, 104, { width: qrSize, height: qrSize });

  document.fillColor(INK).font('Helvetica-Bold').fontSize(12).text('Rate us in 5 seconds', 24, 290, { width: contentWidth, align: 'center' });
  document.fillColor(MUTED).font('Helvetica').fontSize(9).text('No app needed · Tap the stand with your phone or point your camera at the code', 24, 308, {
    width: contentWidth,
    align: 'center',
  });
  document.fillColor(BRAND_BLUE).font('Courier-Bold').fontSize(10).text(standId, 24, A6.height - 48, { width: contentWidth, align: 'center', characterSpacing: 1.5 });
  document.fillColor(MUTED).font('Helvetica').fontSize(7).text('Powered by TapReview Dhoraji', 24, A6.height - 32, { width: contentWidth, align: 'center' });

  return collectPdf(document);
}
