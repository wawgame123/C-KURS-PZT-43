import { extractSortMinutes, normalizeText, stripReplacementTeachers } from "./parser";
import type { ScheduleLesson } from "./types";

const CELL_SPLIT_RE = new RegExp(
  "\\n+|" +
    "(?<=\\s)[/\\u2215\\u2044\\uFF0F\\\\]|" +
    "[/\\u2215\\u2044\\uFF0F\\\\](?=\\s)|" +
    "[/\\u2215\\u2044\\uFF0F\\\\](?=\\s*\\p{Lu})|" +
    "(?<=\\d)[/\\u2215\\u2044\\uFF0F\\\\](?=\\d)|" +
    "(?<=\\d\\s*[чЧ][аА][сС])\\s+(?=\\p{Lu})|" +
    "(?<=\\d\\s*[пП]\\s*/\\s*[гГ][рР]\\.?)\\s+(?=\\p{Lu})|" +
    "(?<=\\d\\s*[пП]/[гГ][рР]\\.?)\\s+(?=\\p{Lu})|" +
    "(?<=\\d\\s*[гГ][рР]\\.?)\\s+(?=\\p{Lu})",
  "u",
);

function keepBreaks(value: string): string {
  return value
    .replace(/[^\S\n]+/g, " ")
    .replace(/\n+/g, "\n")
    .trim();
}

function isJunkPart(part: string): boolean {
  return /^(?:п\/)?гр\.?\/?$/i.test(part);
}

function isGroupHourMarker(part: string): boolean {
  return /^\d+\s*(?:п\s*\/\s*гр\.?|час)\s*\/?$/i.test(part.trim());
}

function isContinuationPart(part: string): boolean {
  const trimmed = part.trim();
  if (!trimmed) return false;
  if (isGroupHourMarker(trimmed)) return true;
  if (/^[(\[]/.test(trimmed)) return true;
  if (/^[\p{Ll}]/u.test(trimmed)) return true;
  return false;
}

function stripTrailingDelimiter(part: string): string {
  return normalizeText(part.replace(/(?:\s*\/)+\s*$/g, ""));
}

function mergeContinuationParts(parts: string[]): string[] {
  const merged: string[] = [];
  for (const part of parts) {
    if (merged.length > 0 && isContinuationPart(part)) {
      merged[merged.length - 1] = normalizeText(`${merged[merged.length - 1]} ${part}`);
    } else {
      merged.push(part);
    }
  }
  return merged.map(stripTrailingDelimiter).filter((part) => part.length > 0 && !isJunkPart(part));
}

function joinMarkerLines(value: string): string {
  const lines = value.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const joined: string[] = [];
  for (const line of lines) {
    if (joined.length > 0 && isContinuationPart(line)) {
      joined[joined.length - 1] = `${joined[joined.length - 1]} ${line}`;
    } else {
      joined.push(line);
    }
  }
  return joined.join("\n");
}

export function splitCellParts(value: string): string[] {
  const normalized = joinMarkerLines(keepBreaks(value));
  if (!normalized) return [];
  const parts = normalized
    .split(CELL_SPLIT_RE)
    .map((part) => stripTrailingDelimiter(part))
    .filter((part) => part.length > 0 && !isJunkPart(part));
  return mergeContinuationParts(parts);
}

const TEACHER_NAME_RE =
  /[А-ЯA-ZЁІЇЄҐ][А-Яа-яA-Zёіїєґ\-']+\s+[А-ЯA-ZЁІЇЄҐ]\.\s*[А-ЯA-ZЁІЇЄҐ]\.?/gu;

// Нестрогий вариант для поиска ФИО в тексте ячейки: между инициалами и после них
// допускаются опечатки — запятая, точка с запятой, двоеточие, лишние/пропущенные точки и пробелы.
const LOOSE_TEACHER_NAME_RE =
  /[А-ЯA-ZЁІЇЄҐ][А-Яа-яA-Zёіїєґ\-'’]+[\s.,;:]+[А-ЯA-ZЁІЇЄҐ]\s*[.,;:]\s*[А-ЯA-ZЁІЇЄҐ](?![А-Яа-яA-Zёіїєґ])[.,;:]*/gu;

const LOOSE_TEACHER_FULL_RE =
  /^([А-ЯA-ZЁІЇЄҐ][А-Яа-яA-Zёіїєґ\-'’]+)[\s.,;:]+([А-ЯA-ZЁІЇЄҐ])\s*[.,;:]\s*([А-ЯA-ZЁІЇЄҐ])[.,;:\s]*$/u;

// Латинские буквы, внешне совпадающие с кириллицей (часто попадают при наборе).
const LATIN_TO_CYRILLIC: Record<string, string> = {
  A: "А", B: "В", C: "С", E: "Е", H: "Н", K: "К", M: "М", O: "О", P: "Р", T: "Т", X: "Х", Y: "У",
  a: "а", c: "с", e: "е", o: "о", p: "р", x: "х", y: "у",
};

function fixLatinLookalikes(value: string): string {
  if (!/[А-Яа-яЁё]/u.test(value)) return value;
  return value.replace(/[ABCEHKMOPTXYaceopxy]/g, (ch) => LATIN_TO_CYRILLIC[ch] ?? ch);
}

/**
 * Приводит ФИО преподавателя к виду «Фамилия И.О.», исправляя типичные опечатки:
 * «Иванов И.А,», «Иванов И,А.», «Иванов И.А», «Иванов И. А.», «Иванов,И.А.», «Иванов И.А.;».
 * Если строка не похожа на ФИО, возвращает её без изменений (после нормализации пробелов).
 */
export function canonicalTeacherName(value: string): string {
  const normalized = normalizeText(value);
  if (!normalized) return "";
  const fixed = fixLatinLookalikes(normalized);
  const match = LOOSE_TEACHER_FULL_RE.exec(fixed);
  if (!match) return normalized;
  const [, surname, first, middle] = match;
  return `${surname} ${first}.${middle}.`;
}

function looksLikeTeacherName(value: string): boolean {
  const normalized = normalizeText(value);
  if (!normalized || normalized.toUpperCase().includes("СМГ")) return false;
  return new RegExp(`^${TEACHER_NAME_RE.source}$`, "u").test(normalized);
}

export function extractTeacherNames(value: string): string[] {
  if (!value.trim()) return [];
  const unique: string[] = [];
  const add = (name: string) => {
    const normalized = canonicalTeacherName(stripReplacementTeachers(name));
    if (!normalized || !looksLikeTeacherName(normalized)) return;
    if (unique.some((item) => item.toLowerCase() === normalized.toLowerCase())) return;
    unique.push(normalized);
  };

  const chunks = keepBreaks(value).split(/[/\u2215\u2044\uFF0F\n]+/);
  for (const chunk of chunks) add(chunk);

  if (unique.length > 0) return unique;
  for (const match of keepBreaks(value).matchAll(LOOSE_TEACHER_NAME_RE)) {
    add(match[0] ?? "");
  }
  return unique;
}

export function splitTeachers(teacherCell: string): string[] {
  return extractTeacherNames(teacherCell);
}

export function normalizeTeacherKey(teacher: string): string {
  return canonicalTeacherName(teacher).toUpperCase().replace(/[.,;:\s]/g, "");
}

function normalizeSubjectKey(subject: string): string {
  return normalizeText(subject).toUpperCase();
}

export function getTeacherPartIndex(teacherCell: string, selectedTeacher: string): number {
  const selected = normalizeTeacherKey(selectedTeacher);
  if (!selected) return -1;
  const parts = extractTeacherNames(teacherCell);
  const exact = parts.findIndex((part) => normalizeTeacherKey(part) === selected);
  if (exact >= 0) return exact;
  if (selected.length >= 5) {
    const contained = parts.findIndex((part) =>
      normalizeTeacherKey(part).includes(selected) || selected.includes(normalizeTeacherKey(part)),
    );
    if (contained >= 0) return contained;
  }
  const whole = normalizeTeacherKey(teacherCell);
  return whole.includes(selected) ? 0 : -1;
}

export function teacherMatches(teacherCell: string, selectedTeacher: string): boolean {
  return getTeacherPartIndex(teacherCell, selectedTeacher) >= 0;
}

function isOneHourSubject(subject: string): boolean {
  return /(^|\s)\d+\s*час/i.test(normalizeText(subject));
}

function extractSubjectHourNumber(subject: string): number | null {
  const match = /(^|\s)(\d+)\s*час/i.exec(normalizeText(subject));
  if (!match) return null;
  const hourNumber = Number(match[2]);
  return Number.isFinite(hourNumber) ? hourNumber : null;
}

function formatTimeIntervals(intervals: string[], fallback: string): string {
  return intervals.length > 0 ? intervals.join("\n") : fallback;
}

export function pickLessonTime(
  time: string,
  subject: string,
  subjectPartIndex: number,
  subjectWasSplit: boolean,
): string {
  const normalizedTime = normalizeText(time);
  const intervals = [
    ...normalizedTime.matchAll(/\d{1,2}[.:]\d{2}\s*-\s*\d{1,2}[.:]\d{2}/g),
  ].map((match) => normalizeText(match[0]));

  if (intervals.length === 0) return normalizedTime;

  if (
    subjectWasSplit &&
    isOneHourSubject(subject) &&
    subjectPartIndex >= 0 &&
    subjectPartIndex < intervals.length
  ) {
    return intervals[subjectPartIndex] ?? normalizedTime;
  }

  const hourNumber = extractSubjectHourNumber(subject);
  if (hourNumber != null && hourNumber >= 1 && hourNumber <= intervals.length) {
    return intervals[hourNumber - 1] ?? normalizedTime;
  }

  return formatTimeIntervals(intervals, normalizedTime);
}

export function pickParallelPart(
  value: string,
  partIndex: number,
  expectedPartCount: number,
  preferredPartKeys: Set<string> | null,
): { value: string; partIndex: number; wasSplit: boolean } {
  const parts = splitCellParts(value);
  if (parts.length === expectedPartCount && partIndex < parts.length) {
    return { value: parts[partIndex] ?? "", partIndex, wasSplit: true };
  }
  if (preferredPartKeys && parts.length > 1) {
    for (let i = 0; i < parts.length; i += 1) {
      if (preferredPartKeys.has(normalizeSubjectKey(parts[i] ?? ""))) {
        return { value: parts[i] ?? "", partIndex: i, wasSplit: true };
      }
    }
  }
  if (preferredPartKeys && expectedPartCount > 1 && partIndex < parts.length) {
    return { value: parts[partIndex] ?? "", partIndex, wasSplit: true };
  }
  if (
    preferredPartKeys &&
    expectedPartCount === 1 &&
    partIndex === 0 &&
    parts.length > 1
  ) {
    return {
      value: parts[parts.length - 1] ?? "",
      partIndex: parts.length - 1,
      wasSplit: true,
    };
  }
  return { value: normalizeText(value), partIndex: -1, wasSplit: false };
}

export function expandParallelLessons(lesson: ScheduleLesson): ScheduleLesson[] {
  const subjects = splitCellParts(lesson.subject);
  const teachers = extractTeacherNames(lesson.teacher);
  const rooms = splitCellParts(lesson.classroom);
  const subject = subjects.length > 0 ? subjects.join("\n") : normalizeText(lesson.subject);
  const teacher =
    teachers.length > 0
      ? teachers.join(" / ")
      : stripReplacementTeachers(lesson.teacher);
  const classroom =
    rooms.length > 0 ? rooms.join("/") : normalizeText(lesson.classroom);
  const time = pickLessonTime(
    lesson.time,
    subjects.length > 1 ? "" : subject,
    -1,
    false,
  );

  return [
    {
      ...lesson,
      subject,
      teacher,
      classroom,
      time,
      sortMinutes: extractSortMinutes(time) ?? lesson.sortMinutes,
    },
  ];
}

export function buildTeacherSubjectKeys(
  days: { lessons: ScheduleLesson[] }[],
  selectedTeacher: string,
): Set<string> {
  const result = new Set<string>();
  for (const lesson of days.flatMap((day) => day.lessons)) {
    if (!teacherMatches(lesson.teacher, selectedTeacher)) continue;
    const subjectParts = splitCellParts(lesson.subject);
    const teacherParts = extractTeacherNames(lesson.teacher);
    const teacherIndex = getTeacherPartIndex(lesson.teacher, selectedTeacher);
    if (teacherIndex < 0) continue;
    if (subjectParts.length === teacherParts.length && teacherIndex < subjectParts.length) {
      result.add(normalizeSubjectKey(subjectParts[teacherIndex] ?? ""));
    } else if (subjectParts.length === 1) {
      result.add(normalizeSubjectKey(subjectParts[0] ?? ""));
    }
  }
  return result;
}

export function createTeacherSpecificLesson(
  lesson: ScheduleLesson,
  selectedTeacher: string,
  selectedTeacherSubjectKeys: Set<string>,
): ScheduleLesson | null {
  if (!lesson.teacher.trim()) return null;
  const teacherParts = extractTeacherNames(lesson.teacher);
  const teacherIndex = getTeacherPartIndex(lesson.teacher, selectedTeacher);
  if (teacherIndex < 0 || teacherIndex >= teacherParts.length) return null;

  const subjectSelection = pickParallelPart(
    lesson.subject,
    teacherIndex,
    teacherParts.length,
    selectedTeacherSubjectKeys,
  );
  const classroomSelection = pickParallelPart(
    lesson.classroom,
    teacherIndex,
    teacherParts.length,
    null,
  );
  const selectedTime = pickLessonTime(
    lesson.time,
    subjectSelection.value,
    subjectSelection.partIndex,
    subjectSelection.wasSplit,
  );

  return {
    lessonNumber: lesson.lessonNumber,
    time: selectedTime,
    subject: subjectSelection.value,
    teacher: teacherParts[teacherIndex] ?? selectedTeacher,
    classroom: classroomSelection.value,
    groupName: lesson.groupName,
    sortMinutes: extractSortMinutes(selectedTime) ?? lesson.sortMinutes,
  };
}
