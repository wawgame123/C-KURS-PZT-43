import type { ScheduleDay, SourceCatalog } from "./types";
import { expandParallelLessons, extractTeacherNames } from "./cells";

const DAY_WORDS = [
  "Понедельник",
  "Вторник",
  "Среда",
  "Четверг",
  "Пятница",
  "Суббота",
] as const;

const GROUP_RE =
  /^([А-ЯA-ZЁІЇЄҐ]{2,8}-\d{1,3}([-/]\d{1,3})?|[А-ЯA-ZЁІЇЄҐ]{2,8})$/;
const TEACHER_RE =
  /^[А-ЯA-ZЁІЇЄҐ][А-Яа-яA-Zёіїєґ\-']+\s+[А-ЯA-ZЁІЇЄҐ]\.\s*[А-ЯA-ZЁІЇЄҐ]\.?$/u;
const TIME_RE = /(\d{1,2})[.:](\d{2})/;
const DATE_RE = /\b(\d{2})\.(\d{2})\.(\d{4})\b/;
const ROOM_HINT_RE = /(зал|спортзал|библиотек|столов|\bтир\b|общ\.?\s*\d)/i;
const ROOM_ONLY_RE =
  /^(?:\d{1,3}|общ\.?\s*\d+)(?:\s*[/,]\s*(?:\d{1,3}|общ\.?\s*\d+))*$/i;

interface TableCell {
  text: string;
  colspan: number;
  rowspan: number;
}

export function normalizeText(text: string | null | undefined): string {
  if (!text) return "";
  return text.replace(/\s+/g, " ").trim();
}

export function extractScheduleDate(dayTitle: string): string | null {
  const match = DATE_RE.exec(dayTitle ?? "");
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (!day || !month || !year) return null;
  const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const parsed = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return iso;
}

export function extractSortMinutes(text: string): number | null {
  const match = TIME_RE.exec(normalizeText(text));
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  return hours * 60 + minutes;
}

function decodeEntities(value: string): string {
  const named: Record<string, string> = {
    nbsp: " ",
    quot: '"',
    amp: "&",
    lt: "<",
    gt: ">",
    apos: "'",
  };
  return value.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (full, body: string) => {
    if (body.startsWith("#")) {
      const hex = body[1] === "x" || body[1] === "X";
      const n = hex ? Number.parseInt(body.slice(2), 16) : Number(body.slice(1));
      return Number.isInteger(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : full;
    }
    return named[body.toLowerCase()] ?? full;
  });
}

function cellText(inner: string): string {
  const withBreaks = inner.replace(/<br\s*\/?>/gi, "\n");
  const withoutTags = withBreaks.replace(/<[^>]+>/g, " ");
  return decodeEntities(withoutTags)
    .replace(/[^\S\n]+/g, " ")
    .replace(/\n+/g, "\n")
    .trim();
}

function attrInt(attrs: string, name: string): number {
  const match = new RegExp(`${name}\\s*=\\s*["']?(\\d+)`, "i").exec(attrs);
  const value = match ? Number(match[1]) : 1;
  return Number.isFinite(value) && value > 0 ? value : 1;
}

function extractTableRows(html: string): TableCell[][] {
  const cleaned = html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "");
  const rows: TableCell[][] = [];
  const trRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = trRe.exec(cleaned))) {
    const inner = rowMatch[1] ?? "";
    const cells: TableCell[] = [];
    const tdRe = /<t[dh]\b([^>]*)>([\s\S]*?)<\/t[dh]>/gi;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = tdRe.exec(inner))) {
      cells.push({
        text: cellText(cellMatch[2] ?? ""),
        colspan: attrInt(cellMatch[1] ?? "", "colspan"),
        rowspan: attrInt(cellMatch[1] ?? "", "rowspan"),
      });
    }
    if (cells.length > 0) rows.push(cells);
    else rows.push([]);
  }
  return rows;
}

function buildRowMaps(rows: TableCell[][]): Array<Record<number, string>> {
  const rowSpans = new Map<string, string>();
  const maps: Array<Record<number, string>> = [];

  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const result: Record<number, string> = {};
    let currentColumn = 0;
    const fillSpanned = () => {
      while (rowSpans.has(`${rowIndex}:${currentColumn}`)) {
        result[currentColumn] = rowSpans.get(`${rowIndex}:${currentColumn}`) ?? "";
        currentColumn += 1;
      }
    };
    for (const cell of rows[rowIndex] ?? []) {
      fillSpanned();
      const colspan = Math.max(cell.colspan, 1);
      for (let offset = 0; offset < colspan; offset += 1) {
        const colIndex = currentColumn + offset;
        result[colIndex] = cell.text;
        if (cell.rowspan > 1) {
          for (let rowOffset = 1; rowOffset < cell.rowspan; rowOffset += 1) {
            rowSpans.set(`${rowIndex + rowOffset}:${colIndex}`, cell.text);
          }
        }
      }
      currentColumn += colspan;
    }
    fillSpanned();
    maps.push(result);
  }
  return maps;
}

function rowTextsFromMap(rowMap: Record<number, string>): string[] {
  const keys = Object.keys(rowMap).map(Number);
  if (keys.length === 0) return [];
  const maxColumn = Math.max(...keys);
  const texts: string[] = [];
  for (let col = 0; col <= maxColumn; col += 1) {
    texts.push(rowMap[col] ?? "");
  }
  return texts;
}

/**
 * Ячейка с названием дня: «Среда (09.12.2026)», «СРЕДА», «Среда 09.12.2026 г.».
 * Слово дня должно стоять в начале, дальше — только дата и знаки препинания,
 * иначе предмет вроде «Информационная среда разработки» принимался бы за новый день.
 */
function isDayCell(text: string): boolean {
  const lower = normalizeText(text).toLocaleLowerCase("ru-RU");
  const word = DAY_WORDS.find((item) => lower.startsWith(item.toLocaleLowerCase("ru-RU")));
  if (!word) return false;
  const rest = lower.slice(word.length).replace(/года?\b|г\./g, "");
  return /^[\s\d().,:\-–—/]*$/.test(rest);
}

function isGroupCode(text: string): boolean {
  const normalized = normalizeText(text);
  if (!normalized) return false;
  if (ROOM_HINT_RE.test(normalized) || ROOM_ONLY_RE.test(normalized)) return false;
  return GROUP_RE.test(normalized) || GROUP_RE.test(normalized.toUpperCase());
}

function isGroupHeaderRow(rowTexts: string[]): boolean {
  if (rowTexts.length < 3) return false;
  if (/^\d+$/.test(normalizeText(rowTexts[0] ?? ""))) return false;
  const groupLike = rowTexts.filter((cell) => isGroupCode(cell)).length;
  const hasBell = rowTexts.some((cell) =>
    cell.toLowerCase().includes("расписание"),
  );
  return hasBell ? groupLike >= 1 : groupLike >= 2;
}

export function isTeacherName(value: string): boolean {
  const normalized = normalizeText(value);
  if (!normalized) return false;
  if (normalized.toUpperCase().includes("СМГ")) return false;
  return TEACHER_RE.test(normalized);
}

export function stripReplacementTeachers(value: string): string {
  return normalizeText(value.replace(/\([^()]*\)/g, " "));
}

function isTeacherCell(value: string): boolean {
  const parts = extractTeacherNames(value);
  return parts.length > 0 && parts.every(isTeacherName);
}

function isClassroomValue(value: string): boolean {
  const normalized = normalizeText(value);
  if (!normalized) return false;
  if (isTeacherCell(normalized)) return false;
  return ROOM_HINT_RE.test(normalized) || ROOM_ONLY_RE.test(normalized);
}

function resolveTeacherAndClassroom(
  teacher: string,
  classroom: string,
): { teacher: string; classroom: string } {
  let nextTeacher = stripReplacementTeachers(teacher);
  let nextClassroom = normalizeText(classroom);

  if (isClassroomValue(nextTeacher) && !isTeacherCell(nextTeacher)) {
    if (!nextClassroom || nextClassroom === nextTeacher || isTeacherCell(nextClassroom)) {
      nextClassroom = nextTeacher;
    }
    nextTeacher = "";
  }

  if (isTeacherCell(nextClassroom) && !isClassroomValue(nextClassroom)) {
    if (!nextTeacher) nextTeacher = stripReplacementTeachers(nextClassroom);
    nextClassroom = "";
  }

  if (nextClassroom.toUpperCase().includes("СМГ")) nextClassroom = "";
  return { teacher: nextTeacher, classroom: nextClassroom };
}

function parseStrictLessonNumber(text: string): number | null {
  const normalized = normalizeText(text);
  if (!/^\d{1,2}$/.test(normalized)) return null;
  const value = Number.parseInt(normalized, 10);
  if (!Number.isInteger(value) || value < 0 || value > 9) return null;
  return value;
}

function lessonStartTime(rowTexts: string[]): string {
  const first = normalizeText(rowTexts[0] ?? "");
  const second = normalizeText(rowTexts[1] ?? "");
  if (parseStrictLessonNumber(first) != null) return second;
  if (extractSortMinutes(second) != null) return second;
  return first;
}

function pairStartFromRow(rowTexts: string[]): { number: number; time: string } | null {
  const num = parseStrictLessonNumber(rowTexts[0] ?? "");
  const time = normalizeText(lessonStartTime(rowTexts));
  if (num == null || extractSortMinutes(time) == null) return null;
  return { number: num, time };
}

function unnumberedStartFromRow(rowTexts: string[]): { time: string } | null {
  if (parseStrictLessonNumber(rowTexts[0] ?? "") != null) return null;
  const time = normalizeText(lessonStartTime(rowTexts));
  if (extractSortMinutes(time) == null) return null;
  return { time };
}


function emitPairBlock(
  currentDay: ScheduleDay,
  headers: Record<number, string>,
  lessonNumber: number,
  time: string,
  subjectMap: Record<number, string>,
  teacherMap: Record<number, string>,
  classroomMap: Record<number, string>,
) {
  const rowTexts = rowTextsFromMap(subjectMap);
  for (let col = 2; col < rowTexts.length; col += 1) {
    if (!(col in headers)) continue;
    const subject = rowTexts[col] ?? "";
    if (!normalizeText(subject)) continue;
    const resolved = resolveTeacherAndClassroom(
      teacherMap[col] ?? "",
      classroomMap[col] ?? "",
    );
    if (lessonNumber < 0 && !resolved.teacher && !resolved.classroom) continue;
    currentDay.lessons.push(
      ...expandParallelLessons({
        lessonNumber,
        time,
        subject,
        teacher: resolved.teacher,
        classroom: resolved.classroom,
        groupName: headers[col] ?? "",
        sortMinutes: extractSortMinutes(time),
      }),
    );
  }
}

function collectTeachersFromRow(
  teacherMap: Record<number, string>,
  headers: Record<number, string>,
  teacherSet: Set<string>,
) {
  for (const key of Object.keys(headers)) {
    const col = Number(key);
    const resolved = resolveTeacherAndClassroom(
      teacherMap[col] ?? "",
      "",
    );
    for (const teacher of extractTeacherNames(resolved.teacher)) {
      if (isTeacherName(teacher)) teacherSet.add(teacher);
    }
  }
}

export function parseWebsite(html: string): ScheduleDay[] {
  const maps = buildRowMaps(extractTableRows(html));
  const result: ScheduleDay[] = [];
  const headers: Record<number, string> = {};
  let currentDay: ScheduleDay | null = null;
  let block: {
    number: number;
    time: string;
    subjectMap: Record<number, string>;
    extraMaps: Array<Record<number, string>>;
  } | null = null;

  const flushBlock = () => {
    if (!block || !currentDay) {
      block = null;
      return;
    }
    emitPairBlock(
      currentDay,
      headers,
      block.number,
      block.time,
      block.subjectMap,
      block.extraMaps[0] ?? {},
      block.extraMaps[1] ?? {},
    );
    block = null;
  };

  for (let rowIndex = 0; rowIndex < maps.length; rowIndex += 1) {
    const rowMap = maps[rowIndex] ?? {};
    const rowTexts = rowTextsFromMap(rowMap);
    if (rowTexts.length === 0) continue;
    const normalized = rowTexts.map((cell) => normalizeText(cell));

    if (normalized.some(isDayCell)) {
      flushBlock();
      const dayCell = normalized.find(isDayCell) ?? normalized.join(" ");
      currentDay = {
        dayTitle: dayCell,
        date: extractScheduleDate(dayCell),
        lessons: [],
      };
      result.push(currentDay);
      continue;
    }

    if (isGroupHeaderRow(rowTexts)) {
      flushBlock();
      for (const key of Object.keys(headers)) delete headers[Number(key)];
      for (let col = 2; col < rowTexts.length; col += 1) {
        if (normalizeText(rowTexts[col]).length > 0) {
          headers[col] = normalizeText(rowTexts[col]);
        }
      }
      continue;
    }

    if (!currentDay || rowTexts.length < 2) continue;

    const start = pairStartFromRow(rowTexts);
    if (
      start &&
      (!block || start.number !== block.number || start.time !== block.time)
    ) {
      flushBlock();
      block = {
        number: start.number,
        time: start.time,
        subjectMap: rowMap,
        extraMaps: [],
      };
      continue;
    }

    const unnumbered = unnumberedStartFromRow(rowTexts);
    if (unnumbered && (!block || unnumbered.time !== block.time)) {
      flushBlock();
      block = {
        number: -1,
        time: unnumbered.time,
        subjectMap: rowMap,
        extraMaps: [],
      };
      continue;
    }

    if (block) {
      block.extraMaps.push(rowMap);
    }
  }
  flushBlock();

  for (const day of result) {
    day.lessons.sort((a, b) => {
      const aTime = a.sortMinutes ?? (a.lessonNumber + 7) * 60;
      const bTime = b.sortMinutes ?? (b.lessonNumber + 7) * 60;
      if (aTime !== bTime) return aTime - bTime;
      return a.groupName.localeCompare(b.groupName, "ru");
    });
  }

  return result.filter((day) => day.lessons.length > 0);
}

export function parseCatalog(html: string): SourceCatalog {
  const maps = buildRowMaps(extractTableRows(html));
  const headers: Record<number, string> = {};
  const groups = new Set<string>();
  const teacherSet = new Set<string>();

  for (let rowIndex = 0; rowIndex < maps.length; rowIndex += 1) {
    const rowTexts = rowTextsFromMap(maps[rowIndex] ?? {}).map((cell) =>
      normalizeText(cell),
    );
    if (rowTexts.length === 0) continue;

    if (isGroupHeaderRow(rowTexts)) {
      for (const key of Object.keys(headers)) delete headers[Number(key)];
      for (let col = 2; col < rowTexts.length; col += 1) {
        if (isGroupCode(rowTexts[col] ?? "")) {
          headers[col] = rowTexts[col] ?? "";
          groups.add(rowTexts[col] ?? "");
        }
      }
      continue;
    }

    const start = pairStartFromRow(rowTexts);
    const unnumbered = unnumberedStartFromRow(rowTexts);
    if (!start && !unnumbered) continue;
    if (rowIndex + 1 < maps.length) {
      collectTeachersFromRow(maps[rowIndex + 1] ?? {}, headers, teacherSet);
    }
    const currentNumber = start?.number ?? null;
    const currentTime = start?.time ?? unnumbered?.time ?? "";
    while (rowIndex + 1 < maps.length) {
      const nextTexts = rowTextsFromMap(maps[rowIndex + 1] ?? {});
      const nextStart = pairStartFromRow(nextTexts);
      const nextUnnumbered = unnumberedStartFromRow(nextTexts);
      if (nextStart && nextStart.number !== currentNumber) break;
      if (
        nextUnnumbered &&
        nextUnnumbered.time !== currentTime &&
        !nextStart
      ) {
        break;
      }
      rowIndex += 1;
    }
  }

  return {
    groups: [...groups].sort((a, b) => b.localeCompare(a, "ru")),
    teachers: [...teacherSet].sort((a, b) => a.localeCompare(b, "ru")),
  };
}

/** Один и тот же день в разных файлах: по дате, а без даты — по названию без учёта регистра («СРЕДА» = «Среда»). */
function isSameDay(a: ScheduleDay, b: ScheduleDay): boolean {
  if (a.date && b.date) return a.date === b.date;
  return (
    normalizeText(a.dayTitle).toLocaleLowerCase("ru-RU") ===
    normalizeText(b.dayTitle).toLocaleLowerCase("ru-RU")
  );
}

export function mergeDays(target: ScheduleDay[], source: ScheduleDay[]): ScheduleDay[] {
  for (const day of source) {
    let existing = target.find((item) => isSameDay(item, day));
    if (!existing) {
      existing = {
        dayTitle: day.dayTitle,
        date: day.date,
        lessons: [],
      };
      target.push(existing);
    }
    existing.lessons.push(...day.lessons);
  }
  return target;
}

export function weekdayName(isoDate: string | null): string | null {
  if (!isoDate) return null;
  // Полдень по UTC: в Минске это 15:00 того же дня, поэтому часовой пояс устройства не сдвигает дату.
  const date = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("ru-RU", {
    weekday: "long",
    timeZone: "Europe/Minsk",
  });
}

export function todayIso(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Minsk",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function currentMinutes(now = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Minsk",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? 0);
  return hour * 60 + minute;
}

export function lessonTimeRange(time: string): { start: number; end: number } | null {
  const matches = [...normalizeText(time).matchAll(/(\d{1,2})[.:](\d{2})/g)];
  if (matches.length === 0) return null;
  const toMin = (match: RegExpMatchArray) =>
    Number(match[1]) * 60 + Number(match[2]);
  const start = toMin(matches[0]);
  const end = matches.length > 1 ? toMin(matches[matches.length - 1]) : start + 45;
  return { start, end };
}
