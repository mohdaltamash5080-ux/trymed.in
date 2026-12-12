import PDFDocument = require('pdfkit');
import { join } from 'path';

const ASSETS = join(__dirname, '..', '..', 'assets');   // src/orders -> apps/api/assets (and dist/orders -> assets)
const GREEN = '#146C43', DARK = '#0D4F32', MINT = '#EAF5EE', INK = '#202420', MUTED = '#6B7280', LINE = '#E5E7EB';

export interface InvoiceData {
  invoiceNumber: string; orderNumber: string; issuedAt: Date; pharmacyName: string; pharmacyLocality?: string | null;
  deliveryAddress: string; paymentLabel: string; items: { name: string; quantity: number; unitPricePaise: number }[];
  itemsTotalPaise: number; deliveryFeePaise: number; platformFeePaise: number; totalPaise: number;
}

const rs = (paise: number) => '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Branded A4 invoice. Prices only as billed by the pharmacy: no tax breakup is invented. */
export function buildInvoicePdf(d: InvoiceData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margins: { top: 40, left: 40, right: 40, bottom: 0 }, info: { Title: d.invoiceNumber, Author: 'TRYMED', Subject: 'Order summary / invoice' } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject);
    doc.registerFont('R', join(ASSETS, 'fonts', 'Inter-Regular.otf')); doc.registerFont('B', join(ASSETS, 'fonts', 'Inter-Bold.otf'));
    const L = 40, R = doc.page.width - 40, W = R - L;

    // Brand band
    doc.rect(0, 0, doc.page.width, 84).fill(GREEN);
    // The "t" mark (cross + stem + leaf), drawn from vector paths and scaled to 52pt tall.
    doc.save().translate(L, 16).scale(52 / 645).translate(-60, -58);
    doc.path('M213 63H353V215C353 300 300 345 225 362H65V228H213Z').fill('#fff');
    doc.path('M353 292C330 335 275 364 213 376V600C213 660 250 697 310 697H490V583H415C375 583 353 555 353 510Z').fill('#fff');
    doc.path('M360 295C362 262 395 235 440 232L525 228C528 262 515 300 490 330C462 358 420 368 362 368Z').fill('#9BE0CC');
    doc.path('M388 340Q425 298 470 277').lineWidth(11).lineCap('round').strokeColor(GREEN).stroke();
    doc.restore();
    doc.fillColor('#fff').font('B').fontSize(22).text('trymed', L + 46, 24, { lineBreak: false });
    doc.font('R').fontSize(10).fillColor('#D7EDE0').text('Medicines. Minutes away.', L + 46, 50, { lineBreak: false });
    doc.font('B').fontSize(11).fillColor('#fff').text('ORDER SUMMARY / INVOICE', L, 30, { width: W, align: 'right', lineBreak: false });
    doc.font('R').fontSize(10).fillColor('#D7EDE0').text(d.invoiceNumber, L, 48, { width: W, align: 'right', lineBreak: false });

    // Meta
    let y = 108;
    const block = (x: number, w: number, label: string, lines: string[]) => {
      doc.font('B').fontSize(8).fillColor(MUTED).text(label.toUpperCase(), x, y, { width: w, characterSpacing: 0.6 });
      doc.font('R').fontSize(10).fillColor(INK).text(lines.join('\n'), x, y + 13, { width: w });
    };
    const colW = (W - 24) / 3;
    block(L, colW, 'Order', [d.orderNumber, 'Date: ' + d.issuedAt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }), 'Payment: ' + d.paymentLabel]);
    block(L + colW + 12, colW, 'Sold and fulfilled by', [d.pharmacyName + (d.pharmacyLocality ? ', ' + d.pharmacyLocality : '')]);
    block(L + 2 * (colW + 12), colW, 'Delivered to', [d.deliveryAddress]);
    y = Math.max(doc.y, y + 60) + 18;

    // Table
    const cols = { item: L + 10, qty: L + W * 0.56, price: L + W * 0.68, amt: R - 10 };
    const header = () => {
      doc.rect(L, y, W, 24).fill(MINT);
      doc.font('B').fontSize(9).fillColor(DARK);
      doc.text('Item', cols.item, y + 8, { lineBreak: false });
      doc.text('Qty', cols.qty, y + 8, { width: 40, align: 'right', lineBreak: false });
      doc.text('Price', cols.price, y + 8, { width: 70, align: 'right', lineBreak: false });
      doc.text('Amount', cols.amt - 80, y + 8, { width: 80, align: 'right', lineBreak: false });
      y += 24;
    };
    header();
    for (const it of d.items) {
      doc.font('R').fontSize(10);
      const h = Math.max(doc.heightOfString(it.name, { width: W * 0.5 }), 12) + 14;
      if (y + h > doc.page.height - 150) { doc.addPage(); y = 40; header(); }
      doc.fillColor(INK).text(it.name, cols.item, y + 7, { width: W * 0.5 });
      doc.text(String(it.quantity), cols.qty, y + 7, { width: 40, align: 'right', lineBreak: false });
      doc.text(rs(it.unitPricePaise), cols.price, y + 7, { width: 70, align: 'right', lineBreak: false });
      doc.text(rs(it.unitPricePaise * it.quantity), cols.amt - 80, y + 7, { width: 80, align: 'right', lineBreak: false });
      y += h; doc.moveTo(L, y).lineTo(R, y).lineWidth(0.5).strokeColor(LINE).stroke();
    }

    // Totals
    if (y + 110 > doc.page.height - 100) { doc.addPage(); y = 40; }
    y += 10;
    const row = (label: string, value: string, bold = false) => {
      doc.font(bold ? 'B' : 'R').fontSize(bold ? 12 : 10).fillColor(bold ? DARK : INK);
      doc.text(label, L + W * 0.5, y, { width: W * 0.28, align: 'right', lineBreak: false });
      doc.text(value, cols.amt - 80, y, { width: 80, align: 'right', lineBreak: false });
      y += bold ? 22 : 18;
    };
    row('Items', rs(d.itemsTotalPaise));
    row('Delivery fee', d.deliveryFeePaise === 0 ? 'Free' : rs(d.deliveryFeePaise));
    row('Platform fee', rs(d.platformFeePaise));
    doc.moveTo(L + W * 0.55, y).lineTo(R, y).lineWidth(1).strokeColor(GREEN).stroke(); y += 8;
    row('Total', rs(d.totalPaise), true);

    // Note + footer
    doc.font('R').fontSize(8.5).fillColor(MUTED).text("Prices are as billed by the pharmacy and include applicable taxes. A GST/tax breakup is not shown here: the pharmacy's tax invoice is the legal tax document. TRYMED is a marketplace and does not sell medicines.", L, y + 16, { width: W });
    const fy = doc.page.height - 56;
    doc.moveTo(L, fy).lineTo(R, fy).lineWidth(0.5).strokeColor(LINE).stroke();
    doc.font('R').fontSize(8.5).fillColor(MUTED).text('TRYMED · trymed.in · Generated ' + new Date().toLocaleDateString('en-IN') + '. This is a computer-generated summary and needs no signature.', L, fy + 8, { width: W, align: 'center', lineBreak: false });
    doc.end();
  });
}
