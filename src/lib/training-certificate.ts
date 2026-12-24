import { jsPDF } from 'jspdf';
import { bidiRuns, loadFonts, loadLogo, startsRtl } from '@/lib/pdf-export';
import { generateQRDataURL } from '@/lib/qr';

/** One certificate on an A4 page, with the QR code that opens its check page. */
export interface CertificateSheet { name: string; course: string; number: string; issued: string; expires: string; signedBy: string; trainer: string; checkUrl: string; words?: { title: string; above: string; below: string; number: string; right: string; scan: string } }
const TRAINING = { title: 'Certificate of training', above: 'This is to certify that', below: 'has completed and passed', number: 'Certificate number', right: 'Trainer', scan: 'Scan to check this certificate' };

const [OCEAN, INK, MUTE, LINE] = [[0, 81, 114], [39, 37, 31], [92, 88, 78], [216, 212, 200]] as [number, number, number][];

export async function downloadCertificate(sheet: CertificateSheet): Promise<void> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const [fonts, logo, qr] = await Promise.all([loadFonts(), loadLogo(), sheet.checkUrl ? generateQRDataURL(sheet.checkUrl, 300) : '']);
  if (fonts) {
    doc.addFileToVFS('Almarai-Regular.ttf', fonts.regular); doc.addFont('Almarai-Regular.ttf', 'Almarai', 'normal');
    doc.addFileToVFS('Almarai-Bold.ttf', fonts.bold); doc.addFont('Almarai-Bold.ttf', 'Almarai', 'bold');
  }
  const width = doc.internal.pageSize.width;
  const height = doc.internal.pageSize.height;
  /** A centred line. Arabic names are placed run by run, right to left. */
  const line = (value: string, x: number, y: number, size: number, bold = false, color = INK) => {
    doc.setFont(fonts ? 'Almarai' : 'helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const most = x === width / 2 ? width - 160 : 230;
    const wide = doc.getTextWidth(value);
    if (wide > most) doc.setFontSize(size * most / wide);
    const runs = bidiRuns(value);
    if (startsRtl(value)) runs.reverse();
    let at = x - runs.reduce((sum, run) => sum + doc.getTextWidth(run.text), 0) / 2;
    for (const run of runs) { doc.text(run.text, at, y); at += doc.getTextWidth(run.text); }
  };
  const words = sheet.words || TRAINING;
  doc.setFillColor(...OCEAN); doc.rect(0, 0, width, 96, 'F');
  if (logo) doc.addImage(logo, 'PNG', width / 2 - 87, 10, 174, 76);
  doc.setDrawColor(...LINE); doc.setLineWidth(1); doc.rect(24, 112, width - 48, height - 136);
  line(words.title, width / 2, 166, 26, true, OCEAN);
  line(words.above, width / 2, 204, 13, false, MUTE);
  line(sheet.name, width / 2, 246, 30, true);
  line(words.below, width / 2, 280, 13, false, MUTE);
  line(sheet.course, width / 2, 318, 22, true, OCEAN);
  line([`Issued ${sheet.issued}`, sheet.expires ? `Valid until ${sheet.expires}` : 'No expiry date'].join('   ·   '), width / 2, 350, 13);
  line(`${words.number} ${sheet.number}`, width / 2, 374, 13, true);
  const foot = height - 96;
  for (const [x, name, label] of [[170, sheet.signedBy, 'Signed by'], [width - 170, sheet.trainer, words.right]] as [number, string, string][]) {
    if (!name) continue;
    doc.line(x - 105, foot, x + 105, foot);
    line(name, x, foot + 18, 13, true);
    line(label, x, foot + 35, 11, false, MUTE);
  }
  if (qr) { doc.addImage(qr, 'PNG', width / 2 - 46, foot - 62, 92, 92); line(words.scan, width / 2, foot + 46, 11, false, MUTE); }
  doc.setProperties({ title: `${words.title} ${sheet.number}`, author: 'Fujairah Adventures Centre' });
  doc.save(`${sheet.number}.pdf`);
}
