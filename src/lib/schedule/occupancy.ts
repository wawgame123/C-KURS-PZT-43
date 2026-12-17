import { CLASSROOMS } from "./classrooms";
import { extractSortMinutes, normalizeText } from "./parser";
import { pickLessonTime, pickParallelPart } from "./filters";
import type {
  ClassroomOccupancy,
  ScheduleDay,
  ScheduleLesson,
} from "./types";

function isDormitoryClassroomNumber(number: number): boolean {
  return (number >= 1 && number <= 3) || number === 5;
}

function resolveClassroomKey(number: number, isDormitory: boolean): string {
  if (isDormitory && isDormitoryClassroomNumber(number)) {
    return `dormitory:${number}`;
  }
  if (number >= 1 && number <= 19) return `building-2:${number}`;
  const isFirstBuilding =
    (number >= 101 && number <= 109) ||
    (number >= 201 && number <= 207) ||
    (number >= 301 && number <= 313);
  return isFirstBuilding ? `building-1:${number}` : "";
}

function splitClassroomParts(classroomValue: string): string[] {
  const normalized = normalizeText(classroomValue);
  if (!normalized) return [];
  return normalized
    .split(/\s*[/,;]\s*/)
    .map((part) => normalizeText(part))
    .filter(Boolean);
}

export function extractClassroomKeys(classroomValue: string): string[] {
  const normalized = normalizeText(classroomValue).toUpperCase();
  if (!normalized) return [];

  const allNumbers = [...normalized.matchAll(/(?<!\d)\d{1,3}(?!\d)/g)].map((m) =>
    Number(m[0]),
  );
  const overallDormitory = normalized.includes("ОБЩ");
  const allNumbersAreDormitoryRange =
    allNumbers.length > 0 && allNumbers.every(isDormitoryClassroomNumber);

  const result = new Set<string>();
  const parts = normalized.split(/[/,;]/);
  for (const part of parts) {
    const isDormitory =
      part.includes("ОБЩ") || (overallDormitory && allNumbersAreDormitoryRange);
    const numbers = [...part.matchAll(/(?<!\d)\d{1,3}(?!\d)/g)].map((m) =>
      Number(m[0]),
    );
    for (const number of numbers) {
      const key = resolveClassroomKey(number, isDormitory);
      if (key) result.add(key);
    }
  }
  return [...result];
}

function pickClassroomPart(
  classroomValue: string,
  classroomKey: string,
): { value: string; partIndex: number; partCount: number; wasSplit: boolean } {
  const normalized = normalizeText(classroomValue);
  const parts = splitClassroomParts(classroomValue);
  if (parts.length <= 1) {
    return { value: normalized, partIndex: -1, partCount: parts.length, wasSplit: false };
  }
  for (let i = 0; i < parts.length; i += 1) {
    if (
      extractClassroomKeys(parts[i] ?? "").some(
        (key) => key.toLowerCase() === classroomKey.toLowerCase(),
      )
    ) {
      return {
        value: parts[i] ?? "",
        partIndex: i,
        partCount: parts.length,
        wasSplit: true,
      };
    }
  }
  return { value: normalized, partIndex: -1, partCount: parts.length, wasSplit: false };
}

export function createClassroomSpecificLesson(
  lesson: ScheduleLesson,
  classroomKey: string,
): ScheduleLesson {
  const classroomSelection = pickClassroomPart(lesson.classroom, classroomKey);
  const teacherSelection = classroomSelection.wasSplit
    ? pickParallelPart(
        lesson.teacher,
        classroomSelection.partIndex,
        classroomSelection.partCount,
        null,
      )
    : { value: normalizeText(lesson.teacher), partIndex: -1, wasSplit: false };
  const subjectSelection = classroomSelection.wasSplit
    ? pickParallelPart(
        lesson.subject,
        classroomSelection.partIndex,
        classroomSelection.partCount,
        null,
      )
    : { value: normalizeText(lesson.subject), partIndex: -1, wasSplit: false };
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
    teacher: teacherSelection.value,
    classroom: classroomSelection.value,
    groupName: lesson.groupName,
    sortMinutes: extractSortMinutes(selectedTime) ?? lesson.sortMinutes,
  };
}

function buildLessonsByClassroom(
  lessons: ScheduleLesson[],
): Map<string, ScheduleLesson[]> {
  const result = new Map<string, ScheduleLesson[]>();
  for (const lesson of lessons) {
    for (const classroomKey of extractClassroomKeys(lesson.classroom)) {
      const list = result.get(classroomKey) ?? [];
      list.push(createClassroomSpecificLesson(lesson, classroomKey));
      result.set(classroomKey, list);
    }
  }
  return result;
}

export function buildClassroomOccupancy(
  day: ScheduleDay | undefined,
  lessonNumber: number | null,
): ClassroomOccupancy[] {
  const showAll = lessonNumber === -1;
  const selectedLessons =
    day?.lessons.filter((lesson) => {
      if (lessonNumber == null) return false;
      if (showAll) return lesson.lessonNumber >= 0 && lesson.lessonNumber <= 5;
      return lesson.lessonNumber === lessonNumber;
    }) ?? [];

  const byClassroom = buildLessonsByClassroom(selectedLessons);

  return CLASSROOMS.map((classroom) => {
    const classroomLessons = [...(byClassroom.get(classroom.key) ?? [])].sort(
      (a, b) => {
        if (a.lessonNumber !== b.lessonNumber) return a.lessonNumber - b.lessonNumber;
        const group = a.groupName.localeCompare(b.groupName, "ru");
        if (group !== 0) return group;
        return a.subject.localeCompare(b.subject, "ru");
      },
    );
    const lessonStatuses = showAll
      ? [0, 1, 2, 3, 4, 5].map((number) => {
          const lessons = classroomLessons.filter(
            (lesson) => lesson.lessonNumber === number,
          );
          return {
            lessonNumber: number,
            lessons,
            occupied: lessons.length > 0,
          };
        })
      : [];
    return {
      classroom,
      lessons: classroomLessons,
      lessonStatuses,
      occupied: classroomLessons.length > 0,
    };
  });
}

export function filterClassrooms(
  classrooms: ClassroomOccupancy[],
  search: string,
): ClassroomOccupancy[] {
  const normalizedSearch = normalizeText(search).toUpperCase();
  if (!normalizedSearch) return classrooms;

  const numberMatch = /\d{1,3}/.exec(normalizedSearch);
  if (numberMatch) {
    const number = numberMatch[0];
    const buildingSpecified =
      normalizedSearch.includes("КОРП") || normalizedSearch.includes("ОБЩ");
    const exact = classrooms.filter((item) => {
      if (item.classroom.number !== number) return false;
      if (!buildingSpecified) return true;
      const wantsDorm = normalizedSearch.includes("ОБЩ");
      return wantsDorm === (item.classroom.buildingCode === "dormitory");
    });
    if (exact.length > 0) return exact;
  }

  return classrooms.filter((item) =>
    `${item.classroom.buildingName} ${item.classroom.number}`
      .toUpperCase()
      .includes(normalizedSearch),
  );
}
