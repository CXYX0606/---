import zlib from "zlib";
import { matchCampusArea } from "../config/campusAreas.js";
import { periodRange } from "../config/periodTimes.js";

export interface PdfCourse {
  name: string;
  weekday: number;
  startTime: string;
  endTime: string;
  locationArea: string;
  locationDetail: string;
  startWeek: number;
  endWeek: number;
  weeks: string;
}

export interface PdfParseResult {
  courses: PdfCourse[];
  warnings: string[];
  detectedBlocks: number;
  uniqueNames: number;
  otherCourses: string[];
}

interface TextItem {
  x: number;
  y: number;
  text: string;
}

const WEEKDAY_NAMES = ["星期一", "星期二", "星期三", "星期四", "星期五", "星期六", "星期日"];
const FALLBACK_COLUMNS = [104.08, 207.92, 311.77, 415.62, 519.46, 623.31, 727.15];

function decodePdfString(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    const next = raw[++i];
    const map: Record<string, string> = {
      n: "\n",
      r: "\r",
      t: "\t",
      b: "\b",
      f: "\f",
      "(": "(",
      ")": ")",
      "\\": "\\",
    };
    if (map[next] !== undefined) {
      out += map[next];
    } else if (/[0-7]/.test(next || "")) {
      let oct = next;
      for (let k = 0; k < 2 && /[0-7]/.test(raw[i + 1] || ""); k++) oct += raw[++i];
      out += String.fromCharCode(parseInt(oct, 8));
    } else if (next !== undefined) {
      out += next;
    }
  }
  const bytes = Buffer.from(out, "latin1");
  if (bytes.length % 2 === 0 && bytes.length > 0) {
    const swapped = Buffer.alloc(bytes.length);
    for (let i = 0; i < bytes.length; i += 2) {
      swapped[i] = bytes[i + 1];
      swapped[i + 1] = bytes[i];
    }
    const utf16 = swapped.toString("utf16le").replace(/^\uFEFF/, "");
    if (!utf16.includes("\uFFFD")) {
      const cleaned = utf16.replace(/\u0000/g, "");
      if (/[\u4e00-\u9fff]/.test(cleaned) || bytes.includes(0)) return cleaned;
    }
  }
  return bytes.toString("latin1");
}

function extractStreams(buffer: Buffer): string[] {
  const source = buffer.toString("latin1");
  const streams: string[] = [];
  let cursor = 0;
  while (cursor < source.length) {
    const startKeyword = source.indexOf("stream", cursor);
    if (startKeyword < 0) break;
    const header = source.slice(Math.max(0, startKeyword - 400), startKeyword);
    let start = startKeyword + "stream".length;
    if (source[start] === "\r") start++;
    if (source[start] === "\n") start++;
    const endKeyword = source.indexOf("endstream", start);
    if (endKeyword < 0) break;
    const chunk = buffer.subarray(start, endKeyword);
    if (/FlateDecode/.test(header)) {
      try {
        streams.push(zlib.inflateSync(chunk).toString("latin1"));
      } catch {
        try {
          streams.push(zlib.inflateSync(chunk.subarray(0, chunk.length - 1)).toString("latin1"));
        } catch {
          // 非文本流（图片/字体）直接跳过
        }
      }
    } else {
      streams.push(chunk.toString("latin1"));
    }
    cursor = endKeyword + "endstream".length;
  }
  return streams;
}

function extractTextItems(stream: string): TextItem[] {
  const items: TextItem[] = [];
  const tokenRe =
    /([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+Tm|\(((?:\\.|[^\\)])*)\)\s*Tj|\[((?:\\.|[^\]])*)\]\s*TJ/g;
  let x = 0;
  let y = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(stream))) {
    if (match[1] !== undefined) {
      x = Number(match[5]);
      y = Number(match[6]);
    } else if (match[7] !== undefined) {
      items.push({ x, y, text: decodePdfString(match[7]) });
    } else if (match[8] !== undefined) {
      let text = "";
      const partRe = /\(((?:\\.|[^\\)])*)\)/g;
      let part: RegExpExecArray | null;
      while ((part = partRe.exec(match[8]))) text += decodePdfString(part[1]);
      if (text) items.push({ x, y, text });
    }
  }
  return items;
}

function isLayoutLabel(text: string): boolean {
  const value = text.trim();
  if (!value) return false;
  if (/^星期[一二三四五六日天]$/.test(value)) return true;
  if (/^\d{1,2}$/.test(value)) return true;
  if (/^(时间段|节次|上午|下午|晚上)$/.test(value)) return true;
  if (/^(其他课程|打印时间|课表|备注)/.test(value)) return true;
  if (/学年|学期/.test(value) && value.length < 40) return true;
  return false;
}

function nearestIndex(x: number, columns: number[], tolerance: number): number {
  let best = -1;
  let distance = Infinity;
  for (let i = 0; i < columns.length; i++) {
    const d = Math.abs(x - columns[i]);
    if (d < distance) {
      distance = d;
      best = i;
    }
  }
  return distance <= tolerance ? best : -1;
}

function parseWeeks(text: string): { weeks: string; startWeek: number; endWeek: number } | null {
  const normalized = text
    .replace(/[，、]/g, ",")
    .replace(/\s+/g, "")
    .replace(/第/g, "")
    .replace(/周/g, "");
  const ranges: Array<[number, number]> = [];
  for (const part of normalized.split(",")) {
    const match = /^(\d{1,2})(?:-(\d{1,2}))?$/.exec(part);
    if (!match) continue;
    const start = Number(match[1]);
    const end = match[2] ? Number(match[2]) : start;
    if (start >= 1 && end <= 30 && end >= start) ranges.push([start, end]);
  }
  if (!ranges.length) return null;
  return {
    weeks: ranges.map(([a, b]) => (a === b ? String(a) : `${a}-${b}`)).join(","),
    startWeek: Math.min(...ranges.map(([a]) => a)),
    endWeek: Math.max(...ranges.map(([, b]) => b)),
  };
}

function parseBlock(weekday: number, lines: string[]): PdfCourse | null {
  const cleaned = lines.map((line) => line.trim()).filter(Boolean);
  if (cleaned.length < 2) return null;
  const name = cleaned[0].replace(/\s+/g, " ").slice(0, 60);
  if (!name || isLayoutLabel(name)) return null;
  const joined = cleaned.join("");
  const periodMatch = /[（(](\d{1,2})(?:\s*-\s*(\d{1,2}))?\s*节[）)]/.exec(joined);
  if (!periodMatch) return null;
  const periodStart = Number(periodMatch[1]);
  const periodEnd = periodMatch[2] ? Number(periodMatch[2]) : periodStart;
  const times = periodRange(periodStart, periodEnd);
  if (!times) return null;

  const tail = joined.slice(periodMatch.index + periodMatch[0].length);
  const locationIndex = tail.indexOf("/场地:");
  const weekText = (locationIndex >= 0 ? tail.slice(0, locationIndex) : tail).replace(/^[）)]/, "");
  const weeks = parseWeeks(weekText);
  if (!weeks) return null;

  const locationMatch = /\/场地:([\s\S]*?)(?:\/教师:|$)/.exec(joined);
  const location = (locationMatch ? locationMatch[1] : "").replace(/\s+/g, " ").trim().slice(0, 80);

  return {
    name,
    weekday,
    startTime: times.startTime,
    endTime: times.endTime,
    locationArea: location ? matchCampusArea(location) : "",
    locationDetail: location,
    startWeek: weeks.startWeek,
    endWeek: weeks.endWeek,
    weeks: weeks.weeks,
  };
}

export function parsePdfTimetable(buffer: Buffer): PdfParseResult {
  const header = buffer.subarray(0, Math.min(buffer.length, 1024)).toString("latin1");
  if (!header.includes("%PDF-")) {
    throw new Error("文件不是有效的 PDF");
  }
  const streams = extractStreams(buffer).map(extractTextItems).filter((items) => items.length > 0);
  if (!streams.length) {
    throw new Error("PDF 中未提取到可复制文字，可能是扫描件或图片版课表");
  }

  const headerColumns = WEEKDAY_NAMES.map((name) => {
    for (const items of streams) {
      const header = items.find((item) => item.text.trim() === name);
      if (header) return header.x;
    }
    return null;
  });
  const hasHeaders = headerColumns.every((x) => x !== null);
  const columns = hasHeaders ? (headerColumns as number[]) : FALLBACK_COLUMNS;

  const otherCourses: string[] = [];
  for (const items of streams) {
    for (const item of items) {
      const text = item.text.trim();
      if (text.startsWith("其他课程")) {
        const content = text.replace(/^其他课程[：:]\s*/, "");
        for (const part of content.split(/[;；]/)) {
          if (part.trim()) otherCourses.push(part.trim());
        }
      }
    }
  }

  const courses: PdfCourse[] = [];
  const seen = new Set<string>();
  let detectedBlocks = 0;
  let skippedBlocks = 0;

  for (const items of streams) {
    const byWeekday = new Map<number, TextItem[]>();
    for (const item of items) {
      const text = item.text.trim();
      if (!text) {
        const idx = nearestIndex(item.x, columns, hasHeaders ? 80 : 30);
        if (idx >= 0) {
          const arr = byWeekday.get(idx + 1) || [];
          arr.push(item);
          byWeekday.set(idx + 1, arr);
        }
        continue;
      }
      if (isLayoutLabel(text)) continue;
      const idx = nearestIndex(item.x, columns, hasHeaders ? 80 : 30);
      if (idx < 0) continue;
      const arr = byWeekday.get(idx + 1) || [];
      arr.push(item);
      byWeekday.set(idx + 1, arr);
    }

    for (const [weekday, columnItems] of byWeekday) {
      columnItems.sort((a, b) => b.y - a.y);
      let block: TextItem[] = [];
      let lastY: number | null = null;
      const flush = () => {
        if (!block.length) return;
        const lines = block.map((item) => item.text);
        const joined = lines.join("");
        const looksLikeCourse = /[（(]\d{1,2}(?:\s*-\s*\d{1,2})?\s*节[）)]/.test(joined) || joined.includes("/场地:");
        if (!looksLikeCourse) {
          block = [];
          return;
        }
        detectedBlocks++;
        const course = parseBlock(weekday, lines);
        if (!course) {
          skippedBlocks++;
        } else {
          const key = [
            course.weekday,
            course.name,
            course.startTime,
            course.endTime,
            course.locationDetail,
            course.weeks,
          ].join("|");
          if (!seen.has(key)) {
            seen.add(key);
            courses.push(course);
          }
        }
        block = [];
      };
      for (const item of columnItems) {
        if (!item.text.trim()) {
          flush();
          lastY = null;
          continue;
        }
        if (lastY !== null && lastY - item.y > 20) flush();
        block.push(item);
        lastY = item.y;
      }
      flush();
    }
  }

  courses.sort(
    (a, b) =>
      a.weekday - b.weekday ||
      a.startTime.localeCompare(b.startTime) ||
      a.name.localeCompare(b.name, "zh-CN"),
  );

  const warnings: string[] = [];
  if (skippedBlocks > 0) warnings.push(`${skippedBlocks} 个课程块缺少节次/周次，未导入`);
  if (otherCourses.length) {
    warnings.push(`另有 ${otherCourses.length} 门其他课程无固定星期/节次，未导入：${otherCourses.join("；")}`);
  }
  if (!courses.length) {
    warnings.push("未识别到可导入的课程，可能是版式不支持或课表为图片；请改用手动录入");
  }

  return {
    courses,
    warnings,
    detectedBlocks,
    uniqueNames: new Set(courses.map((course) => course.name)).size,
    otherCourses,
  };
}
