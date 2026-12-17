export type ViewerMode = "student" | "teacher";
export type LayoutMode = "vertical" | "horizontal";
export type CardSize = "min" | "medium" | "max";
export type ThemeMode = "system" | "light" | "navy" | "dark";
export type AppliedTheme = "light" | "navy" | "dark";

export interface ScheduleLesson {
  lessonNumber: number;
  time: string;
  subject: string;
  teacher: string;
  classroom: string;
  groupName: string;
  sortMinutes: number | null;
}

export interface ScheduleDay {
  dayTitle: string;
  date: string | null;
  lessons: ScheduleLesson[];
}

export interface SourceCatalog {
  groups: string[];
  teachers: string[];
}

export interface ParsedSource {
  code: string;
  days: ScheduleDay[];
  catalog: SourceCatalog;
}

export interface Classroom {
  key: string;
  number: string;
  buildingCode: "building-1" | "building-2" | "dormitory";
  buildingName: string;
}

export interface ClassroomLessonStatus {
  lessonNumber: number;
  lessons: ScheduleLesson[];
  occupied: boolean;
}

export interface ClassroomOccupancy {
  classroom: Classroom;
  lessons: ScheduleLesson[];
  lessonStatuses: ClassroomLessonStatus[];
  occupied: boolean;
}
