import { CLASSROOMS } from "./classrooms";
import {
  createTeacherSpecificLesson,
  extractTeacherNames,
  normalizeTeacherKey,
} from "./cells";
import { createClassroomSpecificLesson, extractClassroomKeys } from "./occupancy";
import { lessonTimeRange, normalizeText } from "./parser";
import type { ScheduleDay, ScheduleLesson } from "./types";

export type ConflictKind = "teacher" | "classroom";

export interface ScheduleConflict {
  id: string;
  kind: ConflictKind;
  dayTitle: string;
  date: string | null;
  lessonNumber: number;
  /** Преподаватель или кабинет, из-за которого возник конфликт. */
  resource: string;
  /** Занятия, которые накладываются друг на друга (минимум два). */
  lessons: ScheduleLesson[];
}

const CLASSROOM_LABELS = new Map(
  CLASSROOMS.map((room) => [room.key, `${room.buildingName}, каб. ${room.number}`]),
);

const MIN_OVERLAP_MINUTES = 20;

function lessonsOverlap(a: ScheduleLesson, b: ScheduleLesson): boolean {
  const ra = lessonTimeRange(a.time);
  const rb = lessonTimeRange(b.time);
  // Сверяем по реальному времени: у разных отделений звонки могут не совпадать с номером пары.
  // Короткие «стыки» (звонки соседних занятий пересекаются на 10 минут) конфликтом не считаем.
  if (ra && rb) return Math.min(ra.end, rb.end) - Math.max(ra.start, rb.start) >= MIN_OVERLAP_MINUTES;
  return a.lessonNumber === b.lessonNumber;
}

function norm(value: string): string {
  return normalizeText(value).toUpperCase();
}

/** Предмет без пометок «1 п/гр», «2 п/гр» — чтобы сравнивать названия. */
function subjectKey(value: string): string {
  return norm(value.replace(/\s*\d+\s*п\s*\/\s*гр\.?/gi, ""));
}

function sessionKey(lesson: ScheduleLesson): string {
  return [subjectKey(lesson.subject), norm(lesson.classroom), norm(lesson.teacher)].join("|");
}

function sameGroup(a: ScheduleLesson, b: ScheduleLesson): boolean {
  return a.groupName.trim().toLowerCase() === b.groupName.trim().toLowerCase();
}

/**
 * Две записи — «одно общее занятие» (поток, лекция, СМГ для нескольких групп):
 *  - для преподавателя: тот же предмет, а кабинеты совпадают или один из них не указан;
 *  - для кабинета: тот же предмет, кабинет и преподаватель.
 */
function isSameSession(a: ScheduleLesson, b: ScheduleLesson, forTeacher: boolean): boolean {
  if (subjectKey(a.subject) !== subjectKey(b.subject)) return false;
  if (!forTeacher) return norm(a.teacher) === norm(b.teacher);
  const ra = norm(a.classroom);
  const rb = norm(b.classroom);
  return !ra || !rb || ra === rb;
}

/**
 * Занятие, по которому нельзя однозначно сказать, когда и где оно проходит:
 * в ячейке несколько предметов сразу или указана часть пары («1 час», «1 час на 13.30»).
 * Такие записи пропускаем, чтобы не плодить ложные конфликты.
 */
/** Нулевая пара СМГ и немецкого языка в конфликтах не учитывается. */
function isIgnoredZeroPair(lesson: ScheduleLesson): boolean {
  return lesson.lessonNumber === 0 && /смг|немецк/i.test(lesson.subject);
}

function isAmbiguous(lesson: ScheduleLesson): boolean {
  if (/\d+\s*час/i.test(lesson.subject)) return true;
  if (!lesson.subject.includes("\n")) return false;
  // Несколько строк в названии при одном преподавателе и одном кабинете — это одно занятие
  // (например, «Экзамен по предмету / "Название" на 10.00»), а не параллельные предметы.
  const teachers = extractTeacherNames(lesson.teacher).length;
  const rooms = normalizeText(lesson.classroom).split(/\s*[/,;]\s*/).filter(Boolean).length;
  return teachers > 1 || rooms > 1;
}

/** Разбивает занятия одного ресурса на группы реально конфликтующих. */
function clashingClusters(
  entries: ScheduleLesson[],
  forTeacher: boolean,
): ScheduleLesson[][] {
  const clusters: ScheduleLesson[][] = [];
  const used = new Set<number>();
  for (let i = 0; i < entries.length; i += 1) {
    if (used.has(i)) continue;
    const cluster = [entries[i]];
    const members = new Set([i]);
    for (let j = i + 1; j < entries.length; j += 1) {
      if (used.has(j)) continue;
      const candidate = entries[j];
      const clashes = cluster.some(
        (item) =>
          lessonsOverlap(item, candidate) &&
          !sameGroup(item, candidate) &&
          !isSameSession(item, candidate, forTeacher),
      );
      if (clashes) {
        cluster.push(candidate);
        members.add(j);
      }
    }
    if (cluster.length > 1) {
      for (const index of members) used.add(index);
      // К конфликтующим добавляем и «общие» копии (та же пара у другой группы потока).
      for (let k = 0; k < entries.length; k += 1) {
        if (members.has(k) || used.has(k)) continue;
        if (cluster.some((item) => lessonsOverlap(item, entries[k]) && isSameSession(item, entries[k], forTeacher))) {
          cluster.push(entries[k]);
          used.add(k);
        }
      }
      clusters.push(cluster);
    }
  }
  return clusters;
}

function dedupe(lessons: ScheduleLesson[]): ScheduleLesson[] {
  const seen = new Set<string>();
  return lessons.filter((lesson) => {
    const key = `${lesson.groupName}|${lesson.lessonNumber}|${lesson.time}|${sessionKey(lesson)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function teacherConflicts(day: ScheduleDay): ScheduleConflict[] {
  const byTeacher = new Map<string, { name: string; lessons: ScheduleLesson[] }>();
  for (const lesson of day.lessons) {
    if (isIgnoredZeroPair(lesson)) continue;
    for (const name of extractTeacherNames(lesson.teacher)) {
      const key = normalizeTeacherKey(name);
      if (!key) continue;
      const specific = createTeacherSpecificLesson(lesson, name, new Set()) ?? lesson;
      const entry = byTeacher.get(key) ?? { name, lessons: [] };
      if (!isAmbiguous(specific)) entry.lessons.push(specific);
      byTeacher.set(key, entry);
    }
  }
  const result: ScheduleConflict[] = [];
  for (const [key, { name, lessons }] of byTeacher) {
    for (const cluster of clashingClusters(dedupe(lessons), true)) {
      result.push({
        id: `teacher:${day.dayTitle}:${key}:${cluster[0].lessonNumber}:${cluster[0].groupName}`,
        kind: "teacher",
        dayTitle: day.dayTitle,
        date: day.date,
        lessonNumber: cluster[0].lessonNumber,
        resource: name,
        lessons: cluster,
      });
    }
  }
  return result;
}

function classroomConflicts(day: ScheduleDay): ScheduleConflict[] {
  const byRoom = new Map<string, ScheduleLesson[]>();
  for (const lesson of day.lessons) {
    if (isIgnoredZeroPair(lesson)) continue;
    for (const key of extractClassroomKeys(lesson.classroom)) {
      const list = byRoom.get(key) ?? [];
      const specific = createClassroomSpecificLesson(lesson, key);
      if (!isAmbiguous(specific)) list.push(specific);
      byRoom.set(key, list);
    }
  }
  const result: ScheduleConflict[] = [];
  for (const [key, lessons] of byRoom) {
    for (const cluster of clashingClusters(dedupe(lessons), false)) {
      result.push({
        id: `classroom:${day.dayTitle}:${key}:${cluster[0].lessonNumber}:${cluster[0].groupName}`,
        kind: "classroom",
        dayTitle: day.dayTitle,
        date: day.date,
        lessonNumber: cluster[0].lessonNumber,
        resource: CLASSROOM_LABELS.get(key) ?? key,
        lessons: cluster,
      });
    }
  }
  return result;
}

/**
 * Ищет накладки в расписании:
 *  - преподаватель ведёт две разные пары у разных групп в одно время;
 *  - в одном кабинете одновременно проходят разные занятия разных групп.
 * Общие занятия потока (тот же предмет, кабинет и преподаватель у нескольких групп) конфликтом не считаются.
 */
export function findConflicts(days: ScheduleDay[]): ScheduleConflict[] {
  const result: ScheduleConflict[] = [];
  for (const day of days) {
    result.push(...teacherConflicts(day), ...classroomConflicts(day));
  }
  return result.sort((a, b) => {
    if (a.date && b.date && a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.dayTitle !== b.dayTitle) return a.dayTitle.localeCompare(b.dayTitle, "ru");
    if (a.lessonNumber !== b.lessonNumber) return a.lessonNumber - b.lessonNumber;
    if (a.kind !== b.kind) return a.kind.localeCompare(b.kind);
    return a.resource.localeCompare(b.resource, "ru");
  });
}

export const CONFLICT_KIND_LABEL: Record<ConflictKind, string> = {
  teacher: "Преподаватель",
  classroom: "Кабинет",
};
