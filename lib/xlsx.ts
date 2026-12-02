// Minimal .xlsx reader: cell values (as text or numbers) and cell hyperlinks for every sheet.
// An .xlsx file is a zip of XML parts; this reads just the parts we need with node:zlib,
// so the Google Sheets import needs no extra dependency. Not a general-purpose parser:
// no styles, formulas are read as their cached values, dates come back as Excel serial numbers.
import { inflateRawSync } from "node:zlib";

export type CellValue = string | number | null;
export interface Sheet {
  name: string;
  /** rows[r][c], 0-based; missing cells are null */
  rows: CellValue[][];
  /** "r,c" (0-based) -> external URL for cells with a hyperlink */
  links: Map<string, string>;
}

function readZip(buf: Buffer): Map<string, Buffer> {
  // End of central directory record: signature 0x06054b50, within the last 64 KB
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("Not a zip/xlsx file");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = new Map<string, Buffer>();
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("Bad zip central directory");
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    // Local header has its own name/extra lengths
    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const start = localOffset + 30 + lNameLen + lExtraLen;
    const data = buf.subarray(start, start + compSize);
    if (method === 0) files.set(name, Buffer.from(data));
    else if (method === 8) files.set(name, inflateRawSync(data));
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
function decodeXml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) => {
    if (e[0] === "#") return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENTITIES[e.toLowerCase()] ?? _;
  });
}
/** All <t> text inside a fragment (shared strings and inline strings may be split into rich-text runs) */
function textOf(fragment: string): string {
  let out = "";
  for (const m of fragment.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) out += m[1];
  return decodeXml(out);
}
function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`));
  return m ? decodeXml(m[1]) : null;
}
/** "BC12" -> [row 11, col 54] (0-based) */
function cellRef(ref: string): [number, number] {
  const m = ref.match(/^([A-Z]+)(\d+)$/);
  if (!m) return [-1, -1];
  let col = 0;
  for (const ch of m[1]) col = col * 26 + (ch.charCodeAt(0) - 64);
  return [Number(m[2]) - 1, col - 1];
}
function rels(xml: string | undefined): Map<string, string> {
  const map = new Map<string, string>();
  if (!xml) return map;
  for (const m of xml.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attr(m[0], "Id"), target = attr(m[0], "Target");
    if (id && target) map.set(id, target);
  }
  return map;
}

export function readXlsx(buf: Buffer): Sheet[] {
  const files = readZip(buf);
  const str = (path: string) => files.get(path)?.toString("utf8");

  const shared: string[] = [];
  const sst = str("xl/sharedStrings.xml");
  if (sst) for (const m of sst.matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(textOf(m[1]));

  const wbRels = rels(str("xl/_rels/workbook.xml.rels"));
  const workbook = str("xl/workbook.xml") ?? "";
  const sheets: Sheet[] = [];

  for (const m of workbook.matchAll(/<sheet\b[^>]*\/?>/g)) {
    const name = attr(m[0], "name") ?? "";
    const rid = attr(m[0], "r:id");
    const target = rid ? wbRels.get(rid) : null;
    if (!target) continue;
    const path = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
    const xml = str(path);
    if (!xml) continue;

    const rows: CellValue[][] = [];
    for (const c of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const tag = `<c${c[1]}>`;
      const ref = attr(tag, "r");
      if (!ref) continue;
      const [r, col] = cellRef(ref);
      if (r < 0) continue;
      const body = c[2] ?? "";
      const type = attr(tag, "t");
      const v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      let value: CellValue = null;
      if (type === "s" && v !== undefined) value = shared[Number(v)] ?? null;
      else if (type === "inlineStr") value = textOf(body);
      else if (type === "str" || type === "e") value = v !== undefined ? decodeXml(v) : null;
      else if (type === "b") value = v === "1" ? "TRUE" : "FALSE";
      else if (v !== undefined) value = Number(v);
      if (value === null || value === "") continue;
      (rows[r] ??= [])[col] = value;
    }
    // Fill holes so callers can index freely
    for (let r = 0; r < rows.length; r++) {
      rows[r] ??= [];
      for (let c = 0; c < rows[r].length; c++) if (rows[r][c] === undefined) rows[r][c] = null;
    }

    const links = new Map<string, string>();
    const relPath = path.replace(/([^/]+)$/, "_rels/$1.rels");
    const sheetRels = rels(str(relPath));
    for (const h of xml.matchAll(/<hyperlink\b[^>]*\/?>/g)) {
      const ref = attr(h[0], "ref");
      const id = attr(h[0], "r:id");
      const url = id ? sheetRels.get(id) : null;
      if (!ref || !url || !/^https?:\/\//i.test(url)) continue;
      const [r, col] = cellRef(ref.split(":")[0]);
      links.set(`${r},${col}`, url);
    }
    sheets.push({ name, rows, links });
  }
  return sheets;
}

/** Excel serial day number -> JS Date (UTC midnight). Excel's day 1 = 1900-01-01, with the 1900 leap-year bug. */
export function excelDate(serial: number): Date {
  return new Date(Date.UTC(1899, 11, 30) + Math.round(serial * 86400000));
}
