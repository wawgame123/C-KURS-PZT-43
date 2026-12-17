import {
  buildTeacherSubjectKeys,
  createTeacherSpecificLesson,
  splitTeachers,
} from "./cells";
import type { ScheduleDay, ScheduleLesson } from "./types";

export { pickLessonTime, pickParallelPart, splitCellParts, splitTeachers } from "./cells";

export function filterStudentDays(
  days: ScheduleDay[],
  selectedGroup: string,
): ScheduleDay[] {
  return days
    .map((day) => ({
      ...day,
      lessons: day.lessons
        .filter(
          (lesson) =>
            !selectedGroup.trim() ||
            lesson.groupName.toLowerCase() === selectedGroup.trim().toLowerCase(),
        )
        .sort(compareLessons),
    }))
    .filter((day) => day.lessons.length > 0);
}

export function filterTeacherDays(
  days: ScheduleDay[],
  selectedTeacher: string,
): ScheduleDay[] {
  if (!selectedTeacher.trim()) {
    return days
      .map((day) => ({
        ...day,
        lessons: [...day.lessons].sort(compareLessons),
      }))
      .filter((day) => day.lessons.length > 0);
  }

  const subjectKeys = buildTeacherSubjectKeys(days, selectedTeacher);
  return days
    .map((day) => ({
      ...day,
      lessons: day.lessons
        .map((lesson) =>
          createTeacherSpecificLesson(lesson, selectedTeacher, subjectKeys),
        )
        .filter((lesson): lesson is ScheduleLesson => lesson != null)
        .sort(compareLessons),
    }))
    .filter((day) => day.lessons.length > 0);
}

export function compareLessons(a: ScheduleLesson, b: ScheduleLesson): number {
  const aTime = a.sortMinutes ?? (a.lessonNumber + 7) * 60;
  const bTime = b.sortMinutes ?? (b.lessonNumber + 7) * 60;
  if (aTime !== bTime) return aTime - bTime;
  if (a.lessonNumber !== b.lessonNumber) return a.lessonNumber - b.lessonNumber;
  return a.groupName.localeCompare(b.groupName, "ru");
}

export function sortDays(days: ScheduleDay[]): ScheduleDay[] {
  return [...days].sort((a, b) => {
    if (a.date && b.date && a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.date && !b.date) return -1;
    if (!a.date && b.date) return 1;
    return a.dayTitle.localeCompare(b.dayTitle, "ru");
  });
}
