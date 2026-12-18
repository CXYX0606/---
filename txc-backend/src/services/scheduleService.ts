// services/scheduleService.ts —— 课表设置 / 课程导入 / 接单状态 / 顺路推荐
// 所有判断都在服务端完成：前端只展示结果，多设备读取同一份数据。

import { query, withTx } from "../db/pool.js";
import { toCamelCase } from "../db/mask.js";
import { ApiError } from "../utils/response.js";
import { assertIntRange, optStr, ValidationError } from "../utils/validate.js";
import { areaDistance, isCampusArea, matchCampusArea } from "../config/campusAreas.js";
import { parsePdfTimetable } from "./pdfTimetableParser.js";

export interface ScheduleSettings {
  semesterStart: string | null;
  acceptMode: "auto" | "available" | "dnd";
  homeArea: string;
  timetableImageUrl: string;
}

export interface CourseInput {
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

interface ParsedCourse extends CourseInput {
  source: "manual" | "csv" | "ics" | "pdf";
}

export interface ScheduleDecision {
  mode: string;
  status: string;
  message: string;
  course: Record<string, unknown> | null;
}

export interface ScheduleNowClass {
  status: "in_class" | "break";
  message: string;
  course: Record<string, unknown> | null;
  serverTime: string;
  weekday: number;
}

interface RecommendationItem {
  id: string;
  title: string;
  price: number;
  deadline: number | null;
  urgent: boolean;
  category: string;
  pickupArea: string;
  dropoffArea: string;
  dropoffDetail: string;
  distance: number;
  reason: string;
}

const ACCEPT_MODES = ["auto", "available", "dnd"];
const MAX_IMAGE_LENGTH = 600000;

const DEFAULT_SETTINGS: ScheduleSettings = {
  semesterStart: null,
  acceptMode: "auto",
  homeArea: "",
  timetableImageUrl: "",
};

function dateStr(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const text = String(value);
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : null;
}

function settingsDto(row: Record<string, unknown>): ScheduleSettings {
  const mode = String(row.accept_mode ?? "auto");
  return {
    semesterStart: dateStr(row.semester_start),
    acceptMode: (ACCEPT_MODES.includes(mode) ? mode : "auto") as ScheduleSettings["acceptMode"],
    homeArea: String(row.home_area ?? ""),
    timetableImageUrl: String(row.timetable_image_url ?? ""),
  };
}

function courseDto(row: Record<string, unknown>): Record<string, unknown> {
  const dto = toCamelCase(row);
  dto.weekday = Number(dto.weekday) || 1;
  dto.startWeek = Number(dto.startWeek) || 1;
  dto.endWeek = Number(dto.endWeek) || 16;
  dto.startTime = String(dto.startTime ?? "").slice(0, 5);
  dto.endTime = String(dto.endTime ?? "").slice(0, 5);
  dto.locationArea = String(dto.locationArea ?? "");
  dto.locationDetail = String(dto.locationDetail ?? "");
  dto.weeks = String(dto.weeks ?? "");
  dto.source = String(dto.source ?? "manual");
  return dto;
}

export async function getSettings(userId: string): Promise<ScheduleSettings> {
  const result = await query<Record<string, unknown>>(
    "SELECT semester_start, accept_mode, home_area, timetable_image_url FROM student_schedules WHERE user_id = $1",
    [userId],
  );
  return result.rows[0] ? settingsDto(result.rows[0]) : { ...DEFAULT_SETTINGS };
}

export async function listCourses(userId: string): Promise<Record<string, unknown>[]> {
  const result = await query<Record<string, unknown>>(
    `SELECT id, name, weekday, start_time, end_time, location_area, location_detail,
            start_week, end_week, weeks, source, created_at
     FROM schedule_courses
     WHERE user_id = $1
     ORDER BY weekday ASC, start_time ASC, created_at ASC`,
    [userId],
  );
  return result.rows.map(courseDto);
}

export function computeCurrentWeek(semesterStart: string | null, nowDate?: Date): number | null {
  if (!semesterStart) return null;
  const start = Date.parse(`${semesterStart}T00:00:00+08:00`);
  if (!Number.isFinite(start)) return null;
  const now = shanghaiNow(nowDate);
  const today = Date.parse(`${now.date}T00:00:00+08:00`);
  if (!Number.isFinite(today)) return null;
  const days = Math.floor((today - start) / 86400000);
  return Math.max(1, Math.min(30, Math.floor(days / 7) + 1));
}

function shanghaiNow(date = new Date()): { date: string; time: string; minutes: number; weekday: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const map: Record<string, string> = {};
  parts.forEach((part) => {
    if (part.type !== "literal") map[part.type] = part.value;
  });
  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const hour = Number(map.hour);
  const minute = Number(map.minute);
  const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return {
    date: `${map.year}-${map.month}-${map.day}`,
    time: `${map.hour}:${map.minute}`,
    minutes: hour * 60 + minute,
    weekday: dow === 0 ? 7 : dow,
  };
}

function timeToMinutes(value: string): number {
  const match = /^(\d{1,2}):(\d{2})/.exec(value);
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

function normalizeTime(value: unknown, field: string): string {
  const text = String(value ?? "").trim();
  const match = /^(\d{1,2}):(\d{2})$/.exec(text);
  if (!match) throw new ValidationError(`${field}需为 HH:mm 格式`);
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) throw new ValidationError(`${field}不合法`);
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function buildCourseInput(input: Record<string, unknown>): CourseInput {
  const name = optStr(input.name, 60, "课程名称");
  if (!name) throw new ValidationError("课程名称不能为空");
  const weekday = assertIntRange(input.weekday, 1, 7, "星期");
  const startTime = normalizeTime(input.startTime, "开始时间");
  const endTime = normalizeTime(input.endTime, "结束时间");
  if (timeToMinutes(endTime) <= timeToMinutes(startTime)) throw new ValidationError("结束时间需晚于开始时间");
  const locationArea = optStr(input.locationArea, 20, "教学楼区域");
  if (locationArea && !isCampusArea(locationArea)) throw new ValidationError("教学楼区域不在校园区域配置内");
  const locationDetail = optStr(input.locationDetail, 60, "上课地点");
  const startWeek = assertIntRange(input.startWeek ?? 1, 1, 30, "起始周");
  const endWeek = assertIntRange(input.endWeek ?? 16, 1, 30, "结束周");
  if (endWeek < startWeek) throw new ValidationError("结束周不能早于起始周");
  const weeks = optStr(input.weeks, 120, "周次");
  return { name, weekday, startTime, endTime, locationArea, locationDetail, startWeek, endWeek, weeks };
}

export async function saveSettings(userId: string, patch: Record<string, unknown>): Promise<ScheduleSettings> {
  const current = await getSettings(userId);
  const next: ScheduleSettings = { ...current };

  if ("semesterStart" in patch) {
    const raw = patch.semesterStart;
    if (raw === null || raw === "") {
      next.semesterStart = null;
    } else {
      const text = String(raw).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || !Number.isFinite(Date.parse(`${text}T00:00:00+08:00`))) {
        throw new ValidationError("开学日期格式需为 YYYY-MM-DD");
      }
      next.semesterStart = text;
    }
  }

  if ("acceptMode" in patch) {
    const mode = String(patch.acceptMode ?? "");
    if (!ACCEPT_MODES.includes(mode)) throw new ValidationError("接单状态取值不合法");
    next.acceptMode = mode as ScheduleSettings["acceptMode"];
  }

  if ("homeArea" in patch) {
    const area = String(patch.homeArea ?? "").trim();
    if (area && !isCampusArea(area)) throw new ValidationError("常用区域不在校园区域配置内");
    next.homeArea = area;
  }

  if ("timetableImageUrl" in patch) {
    const url = String(patch.timetableImageUrl ?? "");
    if (url.length > MAX_IMAGE_LENGTH) throw new ValidationError("课表图片过大，请压缩后重试");
    if (url && !/^data:image\//i.test(url) && !/^https?:\/\//i.test(url)) {
      throw new ValidationError("课表图片格式不合法");
    }
    next.timetableImageUrl = url;
  }

  await query(
    `INSERT INTO student_schedules (user_id, semester_start, accept_mode, home_area, timetable_image_url)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (user_id) DO UPDATE SET
       semester_start = EXCLUDED.semester_start,
       accept_mode = EXCLUDED.accept_mode,
       home_area = EXCLUDED.home_area,
       timetable_image_url = EXCLUDED.timetable_image_url,
       updated_at = now()`,
    [userId, next.semesterStart, next.acceptMode, next.homeArea, next.timetableImageUrl],
  );

  return next;
}

export async function createCourse(userId: string, input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const course = buildCourseInput(input);
  const result = await query<Record<string, unknown>>(
    `INSERT INTO schedule_courses
       (user_id, name, weekday, start_time, end_time, location_area, location_detail, start_week, end_week, weeks, source)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'manual')
     RETURNING *`,
    [
      userId,
      course.name,
      course.weekday,
      course.startTime,
      course.endTime,
      course.locationArea,
      course.locationDetail,
      course.startWeek,
      course.endWeek,
      course.weeks,
    ],
  );
  return courseDto(result.rows[0]);
}

export async function deleteCourse(userId: string, courseId: string): Promise<void> {
  const result = await query("DELETE FROM schedule_courses WHERE id = $1 AND user_id = $2", [courseId, userId]);
  if (result.rowCount === 0) throw new ApiError("NOT_FOUND", "课程不存在或无权删除", 404);
}

/* ============ 文件导入（CSV / ICS） ============ */

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ",") {
      out.push(current);
      current = "";
    } else current += ch;
  }
  out.push(current);
  return out.map((item) => item.trim());
}

function parseWeekday(value: string): number {
  const text = value.trim();
  const map: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 };
  const cn = /^(?:周|星期)([一二三四五六日天])/.exec(text);
  if (cn) return map[cn[1]] ?? 0;
  const num = Number(text);
  if (Number.isInteger(num) && num >= 1 && num <= 7) return num;
  const en: Record<string, number> = {
    monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6, sunday: 7,
    mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, sun: 7,
  };
  return en[text.toLowerCase()] ?? 0;
}

function parseWeeks(value: string, fallback: number): number {
  const match = /(\d{1,2})/.exec(value);
  if (!match) return fallback;
  const num = Number(match[1]);
  return num >= 1 && num <= 30 ? num : fallback;
}

function normalizeWeekRange(value: string): [number, number] {
  const match = /(\d{1,2})\s*[-~至]\s*(\d{1,2})/.exec(value);
  if (match) return [Number(match[1]), Number(match[2])];
  return [1, 16];
}

function parseCsv(content: string): ParsedCourse[] {
  const lines = content.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim() !== "");
  if (!lines.length) return [];

  const header = parseCsvLine(lines[0]);
  const normalized = header.map((h) => h.toLowerCase().replace(/\s+/g, ""));
  const find = (...keys: string[]): number =>
    normalized.findIndex((h) => keys.some((key) => h.includes(key)));
  const nameIdx = find("课程名称", "课程", "name", "course");
  const weekdayIdx = find("星期", "周几", "weekday", "day");
  const startIdx = find("开始时间", "开始", "start");
  const endIdx = find("结束时间", "结束", "end");
  const locationIdx = find("上课地点", "地点", "location", "教室");
  const startWeekIdx = find("起始周", "开始周", "startweek");
  const endWeekIdx = find("结束周", "endweek");

  const hasHeader = nameIdx >= 0 && weekdayIdx >= 0 && startIdx >= 0 && endIdx >= 0;
  const rows = hasHeader ? lines.slice(1) : lines;
  const out: ParsedCourse[] = [];

  rows.forEach((line) => {
    const cells = parseCsvLine(line);
    if (!cells.length) return;
    const name = (hasHeader ? cells[nameIdx] : cells[0]) ?? "";
    const weekdayText = (hasHeader ? cells[weekdayIdx] : cells[1]) ?? "";
    const startText = (hasHeader ? cells[startIdx] : cells[2]) ?? "";
    const endText = (hasHeader ? cells[endIdx] : cells[3]) ?? "";
    if (!name || !startText || !endText) return;
    const weekday = parseWeekday(weekdayText);
    if (!weekday) return;
    const locationText = (hasHeader && locationIdx >= 0 ? cells[locationIdx] : cells[4]) ?? "";
    const startWeekText = (hasHeader && startWeekIdx >= 0 ? cells[startWeekIdx] : cells[5]) ?? "";
    const endWeekText = (hasHeader && endWeekIdx >= 0 ? cells[endWeekIdx] : cells[6]) ?? "";
    const range = normalizeWeekRange(`${startWeekText}-${endWeekText}`);
    out.push({
      name: name.slice(0, 60),
      weekday,
      startTime: startText,
      endTime: endText,
      locationArea: matchCampusArea(locationText),
      locationDetail: locationText.slice(0, 60),
      startWeek: parseWeeks(startWeekText, range[0]),
      endWeek: parseWeeks(endWeekText, range[1]),
      weeks: "",
      source: "csv",
    });
  });
  return out;
}

function unescapeIcs(value: string): string {
  return value.replace(/\\n/gi, " ").replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\\\/g, "\\");
}

function parseIcs(content: string): ParsedCourse[] {
  const unfolded = content.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "");
  const blocks = unfolded.split("BEGIN:VEVENT").slice(1);
  const out: ParsedCourse[] = [];
  for (const block of blocks) {
    const body = block.split("END:VEVENT")[0];
    const props: Record<string, string> = {};
    body.split("\n").forEach((line) => {
      const match = /^([A-Za-z0-9-]+)(;[^:]*)?:(.*)$/.exec(line.trim());
      if (!match) return;
      props[match[1].toUpperCase()] = match[3].trim();
    });
    const name = unescapeIcs(props.SUMMARY ?? "").trim();
    const dtStart = props.DTSTART ?? "";
    const dtEnd = props.DTEND ?? "";
    const start = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})/.exec(dtStart);
    if (!name || !start) continue;
    const year = Number(start[1]);
    const month = Number(start[2]);
    const day = Number(start[3]);
    const startTime = `${start[4]}:${start[5]}`;
    let endTime = "";
    const end = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})/.exec(dtEnd);
    if (end) endTime = `${end[4]}:${end[5]}`;
    if (!endTime) {
      const minutes = timeToMinutes(startTime) + 90;
      endTime = `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
    }
    const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    const location = unescapeIcs(props.LOCATION ?? "");
    out.push({
      name: name.slice(0, 60),
      weekday: dow === 0 ? 7 : dow,
      startTime,
      endTime,
      locationArea: matchCampusArea(location),
      locationDetail: location.slice(0, 60),
      startWeek: 1,
      endWeek: 16,
      weeks: "",
      source: "ics",
    });
  }
  return out;
}

export async function importCourses(
  userId: string,
  format: string,
  content: string,
): Promise<{ imported: number; skipped: number; warning: string; courses: Record<string, unknown>[] }> {
  if (format !== "csv" && format !== "ics" && format !== "pdf") {
    throw new ApiError("VALIDATION_ERROR", "仅支持 CSV / ICS / PDF 文件", 400);
  }

  let parsed: ParsedCourse[] = [];
  let warning = "";

  if (format === "pdf") {
    const maxBase64 = 8 * 1024 * 1024;
    const maxBytes = 5 * 1024 * 1024;
    if (!content) throw new ApiError("VALIDATION_ERROR", "PDF 文件为空", 400);
    if (content.length > maxBase64) throw new ApiError("VALIDATION_ERROR", "PDF 超过 5MB，请压缩后重试", 400);
    const buffer = Buffer.from(content, "base64");
    if (buffer.length > maxBytes) throw new ApiError("VALIDATION_ERROR", "PDF 超过 5MB，请压缩后重试", 400);
    if (buffer.length < 8 || !buffer.subarray(0, Math.min(buffer.length, 1024)).toString("latin1").includes("%PDF-")) {
      throw new ApiError("VALIDATION_ERROR", "文件不是有效的 PDF", 400);
    }
    try {
      const result = parsePdfTimetable(buffer);
      parsed = result.courses.map((course) => ({ ...course, source: "pdf" as const }));
      warning = result.warnings.join("；");
    } catch (err) {
      const reason = err instanceof Error ? err.message : "无法读取 PDF";
      throw new ApiError("VALIDATION_ERROR", `PDF 解析失败：${reason}。请改用手动录入`, 400);
    }
  } else {
    if (!content || content.length > 2 * 1024 * 1024) {
      throw new ApiError("VALIDATION_ERROR", "文件为空或超过 2MB", 400);
    }
    parsed = format === "ics" ? parseIcs(content) : parseCsv(content);
  }

  if (!parsed.length) {
    throw new ApiError(
      "VALIDATION_ERROR",
      format === "pdf"
        ? "未从 PDF 识别到课程，可能是扫描件或版式不支持。请改用手动录入"
        : "未解析到有效课程，请检查文件格式",
      400,
    );
  }

  const valid: ParsedCourse[] = [];
  let skipped = 0;
  for (const row of parsed) {
    try {
      const course = buildCourseInput(row as unknown as Record<string, unknown>);
      valid.push({ ...course, weeks: course.weeks || row.weeks || "", source: row.source });
    } catch (err) {
      skipped += 1;
    }
  }
  if (!valid.length) throw new ApiError("VALIDATION_ERROR", "课程字段不完整，未导入任何数据", 400);
  if (valid.length > 200) throw new ApiError("VALIDATION_ERROR", "单次最多导入 200 门课程", 400);

  await withTx(async (client) => {
    await client.query("DELETE FROM schedule_courses WHERE user_id = $1 AND source = $2", [userId, format]);
    for (const course of valid) {
      await client.query(
        `INSERT INTO schedule_courses
           (user_id, name, weekday, start_time, end_time, location_area, location_detail, start_week, end_week, weeks, source)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          userId,
          course.name,
          course.weekday,
          course.startTime,
          course.endTime,
          course.locationArea,
          course.locationDetail,
          course.startWeek,
          course.endWeek,
          course.weeks,
          course.source,
        ],
      );
    }
  });

  return { imported: valid.length, skipped, warning, courses: await listCourses(userId) };
}

/* ============ 顺路推荐 ============ */

interface RecommendationResult {
  decision: ScheduleDecision;
  recommendations: RecommendationItem[];
  nowClass: ScheduleNowClass;
}

function commissionItem(row: Record<string, unknown>, reason: string, targetArea: string): RecommendationItem {
  const dropoffArea = String(row.dropoff_area ?? "");
  const deadlineRaw = row.deadline;
  const deadline = deadlineRaw instanceof Date
    ? deadlineRaw.getTime()
    : (typeof deadlineRaw === "string" && deadlineRaw ? Date.parse(deadlineRaw) : null);
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    price: Number(row.price) || 0,
    deadline: Number.isFinite(deadline as number) ? (deadline as number) : null,
    urgent: !!row.urgent,
    category: String(row.category ?? ""),
    pickupArea: String(row.pickup_area ?? ""),
    dropoffArea,
    dropoffDetail: String(row.dropoff_detail ?? ""),
    distance: areaDistance(dropoffArea, targetArea),
    reason,
  };
}

export function isCourseActiveInWeek(course: Record<string, unknown>, week: number | null): boolean {
  if (week === null) return true;
  const weeksText = String(course.weeks ?? "").trim();
  if (weeksText) {
    for (const part of weeksText.split(",")) {
      const match = /^(\d{1,2})(?:-(\d{1,2}))?$/.exec(part.trim());
      if (!match) continue;
      const start = Number(match[1]);
      const end = match[2] ? Number(match[2]) : start;
      if (week >= start && week <= end) return true;
    }
    return false;
  }
  return Number(course.startWeek) <= week && week <= Number(course.endWeek);
}

export function buildNowClass(
  todayCourses: Record<string, unknown>[],
  now: { date: string; time: string; minutes: number; weekday: number },
): ScheduleNowClass {
  const serverTime = `${now.date} ${now.time}`;
  const inClass = todayCourses.find((course) => {
    const start = timeToMinutes(String(course.startTime));
    const end = timeToMinutes(String(course.endTime));
    return now.minutes >= start && now.minutes < end;
  });
  if (inClass) {
    const location = String(inClass.locationDetail || inClass.locationArea || "");
    const suffix = location ? ` · ${location}` : "";
    return {
      status: "in_class",
      message: `上课中：${String(inClass.name)} ${String(inClass.startTime)}-${String(inClass.endTime)}${suffix}`,
      course: inClass,
      serverTime,
      weekday: now.weekday,
    };
  }
  const next = todayCourses
    .filter((course) => timeToMinutes(String(course.startTime)) > now.minutes)
    .sort((a, b) => timeToMinutes(String(a.startTime)) - timeToMinutes(String(b.startTime)))[0];
  let message = "休息中";
  if (next) {
    message += ` · 下一节 ${String(next.name)} ${String(next.startTime)}-${String(next.endTime)}`;
  } else if (todayCourses.length) {
    message += " · 今日课程已结束";
  } else {
    message += " · 今天没有课";
  }
  return { status: "break", message, course: null, serverTime, weekday: now.weekday };
}

export function evaluateAutoWindow(
  todayCourses: Record<string, unknown>[],
  now: { minutes: number },
): { status: "before_end" | "in_class" | "free"; course: Record<string, unknown> | null } {
  const soon = todayCourses.find((course) => {
    const start = timeToMinutes(String(course.startTime));
    const end = timeToMinutes(String(course.endTime));
    return now.minutes >= start && now.minutes >= end - 10 && now.minutes < end;
  });
  if (soon) return { status: "before_end", course: soon };
  const inClass = todayCourses.find((course) => {
    const start = timeToMinutes(String(course.startTime));
    const end = timeToMinutes(String(course.endTime));
    return now.minutes >= start && now.minutes < end;
  });
  return inClass ? { status: "in_class", course: inClass } : { status: "free", course: null };
}

async function buildRecommendations(
  userId: string,
  settings: ScheduleSettings,
  courses: Record<string, unknown>[],
  nowDate?: Date,
): Promise<RecommendationResult> {
  const now = shanghaiNow(nowDate);
  const week = computeCurrentWeek(settings.semesterStart, nowDate);
  const todayCourses = courses.filter((course) => {
    if (Number(course.weekday) !== now.weekday) return false;
    return isCourseActiveInWeek(course, week);
  });
  const nowClass = buildNowClass(todayCourses, now);

  const mode = settings.acceptMode;
  if (mode === "dnd") {
    return {
      decision: { mode, status: "dnd", message: "今天别打扰：已暂停课表推荐与提醒", course: null },
      recommendations: [],
      nowClass,
    };
  }

  let targetArea = "";
  let reason = "";
  let decision: ScheduleDecision;

  if (mode === "available") {
    targetArea = settings.homeArea;
    reason = targetArea ? "我现在有空 · 按常用区域排序" : "我现在有空";
    decision = { mode, status: "available", message: "我现在有空：为你推荐当前可接的委托", course: null };
  } else {
    const autoWindow = evaluateAutoWindow(todayCourses, now);
    if (autoWindow.status === "in_class") {
      const inClass = autoWindow.course as Record<string, unknown>;
      return {
        decision: {
          mode,
          status: "in_class",
          message: `上课中（${String(inClass.name)}），按设置不推送委托`,
          course: inClass,
        },
        recommendations: [],
        nowClass,
      };
    }
    if (autoWindow.status === "free") {
      return {
        decision: {
          mode,
          status: "free",
          message: todayCourses.length
            ? "当前不在下课前 10 分钟窗口，暂不推送顺路委托"
            : "今天没有排课，自动模式暂不推送",
          course: null,
        },
        recommendations: [],
        nowClass,
      };
    }
    const soon = autoWindow.course as Record<string, unknown>;
    const courseArea = String(soon.locationArea ?? "");
    if (!courseArea) {
      return {
        decision: {
          mode,
          status: "before_end",
          message: `《${String(soon.name)}》下课前 10 分钟，但课程未设置教学楼区域，暂无法匹配顺路委托`,
          course: soon,
        },
        recommendations: [],
        nowClass,
      };
    }
    targetArea = courseArea;
    reason = `下课前 10 分钟 · 顺路到 ${String(soon.name)}`;
    decision = {
      mode,
      status: "before_end",
      message: `《${String(soon.name)}》下课前 10 分钟，优先推荐送达该教学楼或相邻区域的委托`,
      course: soon,
    };
  }

  const rows = await query<Record<string, unknown>>(
    `SELECT id, title, price, deadline, urgent, category, pickup_area, dropoff_area, dropoff_detail
     FROM commissions
     WHERE status = '待接单' AND (deadline IS NULL OR deadline > now())
     ORDER BY urgent DESC, deadline ASC NULLS LAST
     LIMIT 50`,
  );

  let items = rows.rows.map((row) => commissionItem(row, reason, targetArea));
  if (mode === "auto") items = items.filter((item) => item.distance <= 1);
  items.sort((a, b) => {
    if (a.distance !== b.distance) return a.distance - b.distance;
    if (a.urgent !== b.urgent) return a.urgent ? -1 : 1;
    return (a.deadline ?? Number.MAX_SAFE_INTEGER) - (b.deadline ?? Number.MAX_SAFE_INTEGER);
  });
  items = items.slice(0, 6);

  if (mode === "auto" && decision.status === "before_end" && items.length > 0 && decision.course) {
    try {
      await query(
        `INSERT INTO notifications (user_id, type, content, ref_type, ref_id, is_read, dedupe_key)
         VALUES ($1, '系统', $2, 'commission', $3, false, $4)
         ON CONFLICT (dedupe_key) DO NOTHING`,
        [
          userId,
          `《${String(decision.course.name)}》下课前 10 分钟，有 ${items.length} 个顺路委托可接`,
          items[0].id,
          `schedule_push:${String(decision.course.id)}:${now.date}`,
        ],
      );
    } catch (err) {
      console.warn("[schedule] 推荐通知写入失败", err instanceof Error ? err.message : String(err));
    }
  }

  return { decision, recommendations: items, nowClass };
}

// courses 里没有 user_id，通知接收人由调用方显式传入
export async function getRecommendations(userId: string, nowDate?: Date): Promise<RecommendationResult> {
  const settings = await getSettings(userId);
  const courses = await listCourses(userId);
  return buildRecommendations(userId, settings, courses, nowDate);
}

export async function getScheduleBundle(userId: string, nowDate?: Date): Promise<Record<string, unknown>> {
  const settings = await getSettings(userId);
  const courses = await listCourses(userId);
  const result = await buildRecommendations(userId, settings, courses, nowDate);
  return {
    settings,
    courses,
    currentWeek: computeCurrentWeek(settings.semesterStart, nowDate),
    nowClass: result.nowClass,
    decision: result.decision,
    recommendations: result.recommendations,
  };
}
