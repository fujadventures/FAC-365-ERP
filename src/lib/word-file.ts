import { strToU8, zipSync } from 'fflate';

/*
 * A small Word (.docx) writer for right-to-left reports: paragraphs, headings,
 * bullets, tables, pictures, a running head and page numbers. Arabic and Latin
 * pieces of one line become separate runs, so numbers, dates and references
 * always read in the right order.
 */

const FONT = 'Arial';
/** Width of the text area in twentieths of a point (A4 with 2 cm margins). */
export const PAGE_WIDTH = 9638;
const EMU = 9525;

/* Word refuses a file that holds a control character or half a surrogate pair. */
const safe = (value: unknown) => String(value ?? '').toWellFormed().replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '');
const xml = (value: unknown) => safe(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export interface Look { size?: number; bold?: boolean; color?: string }
export interface ParaLook extends Look { before?: number; after?: number; center?: boolean; end?: boolean; keepNext?: boolean; newPage?: boolean; line?: number; bullet?: boolean }

const ARABIC = /[\u0590-\u08ff\ufb1d-\ufefc]/;
/** Splits a line into right-to-left and left-to-right pieces. */
export function pieces(value: string): { text: string; rtl: boolean }[] {
  if (!ARABIC.test(value)) return value ? [{ text: value, rtl: false }] : [];
  const out: { text: string; rtl: boolean }[] = [];
  let at = 0;
  for (const match of value.matchAll(/[A-Za-z0-9\u2212+#](?:[A-Za-z0-9 .,/:@_\-%+&#'’–×]*[A-Za-z0-9%])?/g)) {
    if (match.index > at) out.push({ text: value.slice(at, match.index), rtl: true });
    out.push({ text: match[0], rtl: false });
    at = match.index + match[0].length;
  }
  if (at < value.length) out.push({ text: value.slice(at), rtl: true });
  return out;
}

const runLook = ({ size = 11, bold, color = '27251F' }: Look, rtl: boolean) =>
  `<w:rPr><w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:cs="${FONT}"/>${bold ? '<w:b/><w:bCs/>' : ''}<w:color w:val="${color}"/><w:sz w:val="${size * 2}"/><w:szCs w:val="${size * 2}"/>${rtl ? '<w:rtl/>' : ''}</w:rPr>`;
const runs = (value: unknown, look: Look) => pieces(safe(value).replace(/\s*\n\s*/g, ' ')).map(piece => `<w:r>${runLook(look, piece.rtl)}<w:t xml:space="preserve">${xml(piece.text)}</w:t></w:r>`).join('');
const paraLook = ({ before = 0, after = 120, center, end, keepNext, newPage, line = 300, bullet }: ParaLook, style = '', level = '') =>
  `<w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${keepNext ? '<w:keepNext/>' : ''}<w:keepLines/>${newPage ? '<w:pageBreakBefore/>' : ''}${bullet ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : ''}<w:bidi/><w:spacing w:before="${before}" w:after="${after}" w:line="${line}" w:lineRule="auto"/><w:jc w:val="${center ? 'center' : end ? 'end' : 'start'}"/>${level}</w:pPr>`;

export const para = (value: unknown, look: ParaLook = {}) => `<w:p>${paraLook(look)}${runs(value, look)}</w:p>`;
export const bullet = (value: unknown, look: ParaLook = {}) => para(value, { after: 60, ...look, bullet: true });
export const heading = (value: unknown, level: 1 | 2 = 1, newPage = false) =>
  `<w:p>${paraLook({ before: level === 1 ? 320 : 240, after: 140, keepNext: true, newPage }, `Heading${level}`)}${runs(value, { size: level === 1 ? 15 : 13, bold: true, color: '005172' })}</w:p>`;
export const title = (value: unknown) => `<w:p>${paraLook({ after: 160, line: 320 }, 'Title')}${runs(value, { size: 26, bold: true, color: '005172' })}</w:p>`;

export interface Cell extends Look { text?: unknown; center?: boolean; fill?: string; /** Ready paragraphs, for example a picture. */ inner?: string }
export type CellIn = Cell | string | number;
const BORDER = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'];

/** A table that reads from the right. `widths` are shares; they are fitted to the page. */
export function table(head: string[] | null, rows: CellIn[][], widths: number[], { size = 10, plain = false }: { size?: number; plain?: boolean } = {}): string {
  const total = widths.reduce((sum, n) => sum + n, 0);
  const cols = widths.map(n => Math.floor(n / total * PAGE_WIDTH));
  cols[cols.length - 1] += PAGE_WIDTH - cols.reduce((sum, n) => sum + n, 0);
  const cell = (value: CellIn, at: number) => {
    const item: Cell = typeof value === 'object' ? value : { text: value };
    return `<w:tc><w:tcPr><w:tcW w:w="${cols[at]}" w:type="dxa"/>${item.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${item.fill}"/>` : ''}<w:vAlign w:val="center"/></w:tcPr>${item.inner || para(item.text, { size, ...item, after: 0, line: 260 })}</w:tc>`;
  };
  const row = (cells: CellIn[], top = false) => `<w:tr><w:trPr><w:cantSplit/>${top ? '<w:tblHeader/>' : ''}</w:trPr>${cells.map(cell).join('')}</w:tr>`;
  const borders = BORDER.map(side => plain ? `<w:${side} w:val="nil"/>` : `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="D8D2C4"/>`).join('');
  return `<w:tbl><w:tblPr><w:bidiVisual/><w:tblW w:w="${PAGE_WIDTH}" w:type="dxa"/><w:tblBorders>${borders}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="70" w:type="dxa"/><w:left w:w="90" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${cols.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${head ? row(head.map((text): Cell => ({ text, bold: true, color: 'FFFFFF', fill: '005172', center: true })), true) : ''}${rows.map(cells => row(cells)).join('')}</w:tbl>${para('', { after: 60, size: 4, line: 240 })}`;
}

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/** One document. Pictures are added to it first, then placed with the text they return. */
export class WordFile {
  private pictures: { bytes: Uint8Array; type: 'png' | 'jpeg' }[] = [];
  constructor(private meta: { title: string; /** The line at the top of every page but the first. */ top: string; mark?: string; foot: string }) {}

  /** A picture fitted inside a box, in pixels at 96 per inch. */
  picture(bytes: Uint8Array, type: 'png' | 'jpeg', size: { width: number; height: number }, box: { width: number; height: number }, alt: string, look: ParaLook = {}): string {
    this.pictures.push({ bytes, type });
    const id = this.pictures.length;
    const scale = Math.min(box.width / size.width, box.height / size.height);
    const [cx, cy] = [Math.max(1, Math.round(size.width * scale)) * EMU, Math.max(1, Math.round(size.height * scale)) * EMU];
    return `<w:p>${paraLook({ after: 60, line: 240, ...look })}<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Picture ${id}" descr="${xml(alt)}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="Picture ${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="img${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
  }

  build(body: string[]): Uint8Array {
    const { title: name, top, mark, foot } = this.meta;
    const field = (code: string) => `<w:r>${runLook({ size: 9 }, false)}<w:fldChar w:fldCharType="begin"/></w:r><w:r>${runLook({ size: 9 }, false)}<w:instrText xml:space="preserve"> ${code} </w:instrText></w:r><w:r>${runLook({ size: 9 }, false)}<w:fldChar w:fldCharType="separate"/></w:r><w:r>${runLook({ size: 9 }, false)}<w:t>1</w:t></w:r><w:r>${runLook({ size: 9 }, false)}<w:fldChar w:fldCharType="end"/></w:r>`;
    const small = { size: 9 };
    const headXml = `${HEAD}<w:hdr ${NS}><w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="4" w:color="005172"/></w:pBdr><w:bidi/><w:jc w:val="start"/></w:pPr>${runs(top, small)}${mark ? runs(` · ${mark}`, { size: 9, bold: true, color: '8E2A22' }) : ''}</w:p></w:hdr>`;
    const footXml = `${HEAD}<w:ftr ${NS}><w:p><w:pPr><w:bidi/><w:jc w:val="center"/></w:pPr>${runs(`${foot} `, small)}${field('PAGE')}${runs(' من ', small)}${field('NUMPAGES')}</w:p></w:ftr>`;
    const style = (id: string, label: string, size: number, level: string) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${label}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:bidi/><w:spacing w:before="240" w:after="140"/>${level}</w:pPr>${runLook({ size, bold: true, color: '005172' }, true)}</w:style>`;
    const files: Record<string, Uint8Array> = {
      '[Content_Types].xml': strToU8(`${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>${[['styles', 'styles'], ['numbering', 'numbering'], ['settings', 'settings'], ['header1', 'header'], ['footer1', 'footer']].map(([part, kind]) => `<Override PartName="/word/${part}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${kind}+xml"/>`).join('')}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`),
      '_rels/.rels': strToU8(`${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="${REL}/officeDocument" Target="word/document.xml"/><Relationship Id="r2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`),
      'docProps/core.xml': strToU8(`${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(name)}</dc:title><dc:creator>FAC 360 ERP</dc:creator><dc:language>ar-AE</dc:language></cp:coreProperties>`),
      'word/_rels/document.xml.rels': strToU8(`${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${[['styles', 'styles'], ['numbering', 'numbering'], ['settings', 'settings'], ['header', 'header1'], ['footer', 'footer1']].map(([kind, part]) => `<Relationship Id="${part}" Type="${REL}/${kind}" Target="${part}.xml"/>`).join('')}${this.pictures.map((item, i) => `<Relationship Id="img${i + 1}" Type="${REL}/image" Target="media/image${i + 1}.${item.type}"/>`).join('')}</Relationships>`),
      'word/styles.xml': strToU8(`${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:cs="${FONT}"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-GB" w:bidi="ar-AE"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${style('Title', 'Title', 26, '')}${style('Heading1', 'heading 1', 15, '<w:outlineLvl w:val="0"/>')}${style('Heading2', 'heading 2', 13, '<w:outlineLvl w:val="1"/>')}</w:styles>`),
      'word/numbering.xml': strToU8(`${HEAD}<w:numbering ${NS}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="425" w:hanging="283"/></w:pPr><w:rPr><w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:cs="${FONT}"/></w:rPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`),
      'word/settings.xml': strToU8(`${HEAD}<w:settings ${NS}><w:defaultTabStop w:val="720"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`),
      'word/header1.xml': strToU8(headXml),
      'word/footer1.xml': strToU8(footXml),
      'word/document.xml': strToU8(`${HEAD}<w:document ${NS}><w:body>${body.join('')}<w:sectPr><w:headerReference w:type="default" r:id="header1"/><w:footerReference w:type="default" r:id="footer1"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/><w:titlePg/><w:bidi/></w:sectPr></w:body></w:document>`),
    };
    this.pictures.forEach((item, i) => { files[`word/media/image${i + 1}.${item.type}`] = item.bytes; });
    return zipSync(files, { level: 6 });
  }
}
