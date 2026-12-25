import { strToU8, zipSync } from 'fflate';

/*
 * A small Word (.docx) writer for right-to-left reports: paragraphs, headings,
 * bullets, tables, pictures, a running head and page numbers. Arabic and Latin
 * pieces of one line become separate runs, so numbers, dates and references
 * always read in the right order.
 */

/** The ERP font. The file carries it, so it shows on a computer that does not have it. */
const FONT = 'Almarai';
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
export const heading = (value: unknown, level: 1 | 2 = 1, look: ParaLook = {}) =>
  `<w:p>${paraLook({ after: 0, keepNext: true, ...look }, `Heading${level}`)}${runs(value, { size: level === 1 ? 15 : 13, bold: true, color: '005172', ...look })}</w:p>`;
export const title = (value: unknown, look: ParaLook = {}) => `<w:p>${paraLook({ after: 160, line: 340, ...look }, 'Title')}${runs(value, { size: 26, bold: true, color: '005172', ...look })}</w:p>`;

export type Side = 'top' | 'left' | 'bottom' | 'right';
export interface Cell extends Look {
  text?: unknown; center?: boolean; fill?: string; /** Ready paragraphs, for example a picture or an inner table. */ inner?: string;
  /** Line width in eighths of a point, and its colour. */ border?: Partial<Record<Side, [number, string]>>;
  /** Space inside, in twentieths of a point: top, left, bottom, right. */ pad?: number[]; span?: number; top?: boolean;
}
export type CellIn = Cell | string | number;
const LINE = 'E8E6DD';
const [RULE, SOFT] = ['D8D2C4', 'F6F4EE'];
const SIDES: Side[] = ['top', 'left', 'bottom', 'right'];
/** The thin frame of a card, with an optional coloured edge on the right. */
export const frame = (accent?: string): Cell['border'] => ({ top: [4, LINE], left: [4, LINE], bottom: [4, LINE], right: accent ? [24, accent] : [4, LINE] });

/** An empty line, `before` high. */
export const gap = (before = 120) => para('', { size: 1, before, after: 0, line: 20 });
const share = (widths: number[], whole: number) => { const total = widths.reduce((sum, n) => sum + n, 0); const cols = widths.map(n => Math.floor(n / total * whole)); cols[cols.length - 1] += whole - cols.reduce((sum, n) => sum + n, 0); return cols; };

export interface GridLook { size?: number; pad?: number[]; /** Repeat the first row on every page. */ head?: boolean; /** Row heights: exact, or at least when negative. */ heights?: number[]; keep?: boolean }
/** A bare table that reads from the right. `widths` are shares of `whole`. */
export function grid(rows: CellIn[][], widths: number[], whole = PAGE_WIDTH, { size = 10, pad = [80, 110, 80, 110], head, heights = [], keep }: GridLook = {}): string {
  const cols = share(widths, whole);
  const space = (tag: string, values: number[]) => `<w:${tag}>${SIDES.map((side, i) => `<w:${side} w:w="${values[i]}" w:type="dxa"/>`).join('')}</w:${tag}>`;
  const row = (cells: CellIn[], at: number) => {
    let col = 0;
    const high = heights[at];
    return `<w:tr><w:trPr><w:cantSplit/>${high ? `<w:trHeight w:val="${Math.abs(high)}" w:hRule="${high < 0 ? 'atLeast' : 'exact'}"/>` : ''}${head && !at ? '<w:tblHeader/>' : ''}</w:trPr>${cells.map(value => {
      const item: Cell = typeof value === 'object' ? value : { text: value };
      const span = item.span || 1;
      const width = cols.slice(col, col += span).reduce((sum, n) => sum + n, 0);
      const inner = item.inner ?? para(item.text, { size, ...item, after: 0, line: 260, keepNext: keep || (head && !at) });
      // Word needs a paragraph after a table inside a cell.
      return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}${item.border ? `<w:tcBorders>${SIDES.filter(side => item.border![side]).map(side => `<w:${side} w:val="single" w:sz="${item.border![side]![0]}" w:space="0" w:color="${item.border![side]![1]}"/>`).join('')}</w:tcBorders>` : ''}${item.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${item.fill}"/>` : ''}${item.pad ? space('tcMar', item.pad) : ''}<w:vAlign w:val="${item.top ? 'top' : 'center'}"/></w:tcPr>${inner}${inner.endsWith('</w:tbl>') ? gap(0) : ''}</w:tc>`;
    }).join('')}</w:tr>`;
  };
  return `<w:tbl><w:tblPr><w:bidiVisual/><w:tblW w:w="${whole}" w:type="dxa"/><w:tblLayout w:type="fixed"/>${space('tblCellMar', pad)}</w:tblPr><w:tblGrid>${cols.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${rows.map(row).join('')}</w:tbl>`;
}

/** A table in the look of the ERP lists: a light head and a thin line under each row. */
export function table(head: string[], rows: CellIn[][], widths: number[], { size = 9 }: { size?: number } = {}): string {
  const line = (value: CellIn): Cell => ({ border: { bottom: [4, LINE] }, ...(typeof value === 'object' ? value : { text: value }) });
  // A heading stands the way the cells under it do.
  const middle = (at: number) => { const first = rows[0]?.[at]; return typeof first === 'object' && !!(first.center || first.inner); };
  return grid([head.map((text, at): Cell => ({ text, bold: true, center: middle(at), fill: SOFT, border: { bottom: [8, RULE] } })), ...rows.map(cells => cells.map(line))], widths, PAGE_WIDTH, { size, head: true, pad: [80, 70, 80, 70] }) + gap(140);
}

/** A small coloured label, such as a status. */
export const chip = (value: string, color: string, fill: string, look: ParaLook = {}) => para(`\u00a0\u00a0${value}\u00a0\u00a0`, { size: 9, bold: true, center: true, after: 0, line: 260, ...look, color }).replace(/(<w:szCs [^>]*\/>)/g, `$1<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>`);

/** A progress bar: `part` of 1. */
export function bar(part: number, width: number, color: string): string {
  const done = Math.round(width * Math.max(0, Math.min(1, part)));
  const [full, empty] = [{ inner: gap(0), fill: color }, { inner: gap(0), fill: 'EDEBE3' }];
  const look = { heights: [120], pad: [0, 0, 0, 0] };
  return done < 40 ? grid([[empty]], [1], width, look) : width - done < 40 ? grid([[full]], [1], width, look) : grid([[full, empty]], [done, width - done], width, look);
}

/** Keeps every line of a block on one page with what follows it. */
export const together = (block: string) => block.replace(/(?:<w:keepNext\/>)?<w:keepLines\/>/g, '<w:keepNext/><w:keepLines/>');

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/** One document. Pictures are added to it first, then placed with the text they return. */
export class WordFile {
  private pictures: { bytes: Uint8Array; type: 'png' | 'jpeg' }[] = [];
  private placed = 0;
  constructor(private meta: { title: string; /** The line at the top of every page but the first. */ top: string; mark?: string; foot: string; /** TrueType files of the font. */ fonts?: { regular: Uint8Array; bold: Uint8Array } }) {}

  /** A picture fitted inside a box, in pixels at 96 per inch. */
  picture(bytes: Uint8Array, type: 'png' | 'jpeg', size: { width: number; height: number }, box: { width: number; height: number }, alt: string, look: ParaLook = {}): string {
    // An icon used many times is stored once.
    const file = this.pictures.findIndex(item => item.bytes === bytes) + 1 || this.pictures.push({ bytes, type });
    const id = ++this.placed;
    const scale = Math.min(box.width / size.width, box.height / size.height);
    const [cx, cy] = [Math.max(1, Math.round(size.width * scale)) * EMU, Math.max(1, Math.round(size.height * scale)) * EMU];
    return `<w:p>${paraLook({ after: 60, line: 240, ...look })}<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Picture ${id}" descr="${xml(alt)}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="Picture ${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="img${file}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
  }

  build(body: string[]): Uint8Array {
    const { title: name, top, mark, foot, fonts } = this.meta;
    const field = (code: string) => `<w:r>${runLook({ size: 9 }, false)}<w:fldChar w:fldCharType="begin"/></w:r><w:r>${runLook({ size: 9 }, false)}<w:instrText xml:space="preserve"> ${code} </w:instrText></w:r><w:r>${runLook({ size: 9 }, false)}<w:fldChar w:fldCharType="separate"/></w:r><w:r>${runLook({ size: 9 }, false)}<w:t>1</w:t></w:r><w:r>${runLook({ size: 9 }, false)}<w:fldChar w:fldCharType="end"/></w:r>`;
    const small = { size: 9 };
    const headXml = `${HEAD}<w:hdr ${NS}><w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="4" w:color="005172"/></w:pBdr><w:bidi/><w:jc w:val="start"/></w:pPr>${runs(top, small)}${mark ? runs(` · ${mark}`, { size: 9, bold: true, color: '8E2A22' }) : ''}</w:p></w:hdr>`;
    const footXml = `${HEAD}<w:ftr ${NS}><w:p><w:pPr><w:bidi/><w:jc w:val="center"/></w:pPr>${runs(`${foot} `, small)}${field('PAGE')}${runs(' من ', small)}${field('NUMPAGES')}</w:p></w:ftr>`;
    const style = (id: string, label: string, size: number, level: string) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${label}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:bidi/><w:spacing w:before="240" w:after="140"/>${level}</w:pPr>${runLook({ size, bold: true, color: '005172' }, true)}</w:style>`;
    const files: Record<string, Uint8Array> = {
      '[Content_Types].xml': strToU8(`${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="odttf" ContentType="application/vnd.openxmlformats-officedocument.obfuscatedFont"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>${[['styles', 'styles'], ['numbering', 'numbering'], ['settings', 'settings'], ['header1', 'header'], ['footer1', 'footer'], ['fontTable', 'fontTable']].map(([part, kind]) => `<Override PartName="/word/${part}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${kind}+xml"/>`).join('')}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`),
      '_rels/.rels': strToU8(`${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="${REL}/officeDocument" Target="word/document.xml"/><Relationship Id="r2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`),
      'docProps/core.xml': strToU8(`${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(name)}</dc:title><dc:creator>FAC 360 ERP</dc:creator><dc:language>ar-AE</dc:language></cp:coreProperties>`),
      'word/_rels/document.xml.rels': strToU8(`${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${[['styles', 'styles'], ['numbering', 'numbering'], ['settings', 'settings'], ['header', 'header1'], ['footer', 'footer1'], ['fontTable', 'fontTable']].map(([kind, part]) => `<Relationship Id="${part}" Type="${REL}/${kind}" Target="${part}.xml"/>`).join('')}${this.pictures.map((item, i) => `<Relationship Id="img${i + 1}" Type="${REL}/image" Target="media/image${i + 1}.${item.type}"/>`).join('')}</Relationships>`),
      'word/styles.xml': strToU8(`${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:cs="${FONT}"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-GB" w:bidi="ar-AE"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${style('Title', 'Title', 26, '')}${style('Heading1', 'heading 1', 15, '<w:outlineLvl w:val="0"/>')}${style('Heading2', 'heading 2', 13, '<w:outlineLvl w:val="1"/>')}</w:styles>`),
      'word/numbering.xml': strToU8(`${HEAD}<w:numbering ${NS}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="425" w:hanging="283"/></w:pPr><w:rPr><w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:cs="${FONT}"/></w:rPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`),
      'word/settings.xml': strToU8(`${HEAD}<w:settings ${NS}>${fonts ? '<w:embedTrueTypeFonts/>' : ''}<w:defaultTabStop w:val="720"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`),
      'word/header1.xml': strToU8(headXml),
      'word/footer1.xml': strToU8(footXml),
      'word/document.xml': strToU8(`${HEAD}<w:document ${NS}><w:body>${body.join('')}<w:sectPr><w:headerReference w:type="default" r:id="header1"/><w:footerReference w:type="default" r:id="footer1"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/><w:titlePg/><w:bidi/></w:sectPr></w:body></w:document>`),
    };
    // Word stores a font with its first 32 bytes mixed with a key.
    const carried = fonts ? ([['Regular', fonts.regular], ['Bold', fonts.bold]] as const).map(([face, bytes], i) => {
      const key = `0FAC360${i + 1}-0FAC-4360-8360-0FAC36000000`;
      const mix = key.replace(/-/g, '').match(/../g)!.map(pair => parseInt(pair, 16)).reverse();
      files[`word/fonts/font${i + 1}.odttf`] = bytes.map((byte, at) => at < 32 ? byte ^ mix[at % 16] : byte);
      return { face, id: `font${i + 1}`, key };
    }) : [];
    files['word/fontTable.xml'] = strToU8(`${HEAD}<w:fonts ${NS}><w:font w:name="${FONT}"><w:charset w:val="B2"/><w:family w:val="auto"/><w:pitch w:val="variable"/>${carried.map(font => `<w:embed${font.face} r:id="${font.id}" w:fontKey="{${font.key}}"/>`).join('')}</w:font></w:fonts>`);
    if (carried.length) files['word/_rels/fontTable.xml.rels'] = strToU8(`${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${carried.map(font => `<Relationship Id="${font.id}" Type="${REL}/font" Target="fonts/${font.id}.odttf"/>`).join('')}</Relationships>`);
    this.pictures.forEach((item, i) => { files[`word/media/image${i + 1}.${item.type}`] = item.bytes; });
    return zipSync(files, { level: 6 });
  }
}
