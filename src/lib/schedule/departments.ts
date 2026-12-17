export { CLASSROOMS } from "./classrooms";
import { getCustomSchedule, loadCustomSchedules } from "./custom-sources";

export const DEPARTMENTS: Record<string, string[]> = {
  MRSO: ["TAR", "BSB"],
  PGS: ["BDA", "PGB", "SEEZ"],
  VMSO: ["PZT", "AEP"],
  PTOO: ["AGB"],
  P_KURS: [],
};

const DEPARTMENT_TITLES: Record<string, string> = {
  MRSO: "Машиностроение и экономика",
  PGS: "Строительные технологии",
  VMSO: "Автоматизация и информатизация",
  PTOO: "Архитектура и общее среднее",
  P_KURS: "Первый курс",
  CUSTOM: "Другие",
};

export const DIRECTION_TITLES: Record<string, string> = {
  TAR: "ТОР",
  BSB: "БСК",
  BDA: "БДА",
  PGB: "ПГБ",
  SEEZ: "СЭЭЗ",
  PZT: "ПЗТ",
  AEP: "АЭП",
  AGB: "АГБ",
  P_KURS: "Первый курс",
};

const DEPARTMENT_ORDER = [
  "VMSO",
  "MRSO",
  "PGS",
  "PTOO",
  "P_KURS",
  "CUSTOM",
] as const;

const CUSTOM_DEPARTMENT_PREFIX = "custom:";
export const OTHER_DEPARTMENT = "CUSTOM";
export const NEW_DEPARTMENT = "new";

export function isBuiltinSchedule(code: string): boolean {
  return builtinScheduleCodes().includes(code.toUpperCase());
}

export function additionalSchedules(schedules = loadCustomSchedules()) {
  return schedules.filter((item) => !isBuiltinSchedule(item.code));
}

export function visibleDepartments(): string[] {
  const assigned = new Set(additionalSchedules().map((item) => item.department ?? OTHER_DEPARTMENT));
  const existing = DEPARTMENT_ORDER.filter((key) => key !== OTHER_DEPARTMENT || assigned.has(key));
  const custom = [...assigned].filter((key) => key.startsWith(CUSTOM_DEPARTMENT_PREFIX));
  return [...existing, ...custom];
}

export function getDepartmentTitle(department: string): string {
  if (department.startsWith(CUSTOM_DEPARTMENT_PREFIX)) {
    return department.slice(CUSTOM_DEPARTMENT_PREFIX.length);
  }
  return DEPARTMENT_TITLES[department] ?? department;
}

export function resolveImportDepartment(choice: string, customTitle: string): string | null {
  const available = [...visibleDepartments(), OTHER_DEPARTMENT];
  if (choice !== NEW_DEPARTMENT) return available.includes(choice) ? choice : null;

  const title = customTitle.trim().replace(/\s+/g, " ");
  if (!title || title.length > 80) return null;
  const existing = available.find(
    (key) => getDepartmentTitle(key).toLocaleLowerCase("ru") === title.toLocaleLowerCase("ru"),
  );
  return existing ?? CUSTOM_DEPARTMENT_PREFIX + title;
}

function builtinDepartmentCodes(department: string): string[] {
  if (!Object.hasOwn(DEPARTMENTS, department)) return [];
  const codes = DEPARTMENTS[department];
  return codes.length ? codes : [department];
}

export function getDepartmentScheduleCodes(department: string): string[] {
  const added = additionalSchedules()
    .filter((item) => (item.department ?? OTHER_DEPARTMENT) === department)
    .map((item) => item.code);
  return [...builtinDepartmentCodes(department), ...added];
}

export function resolveScheduleCode(department: string, groupCode: string): string {
  return groupCode.trim() ? groupCode : department;
}

export function builtinScheduleCodes(): string[] {
  return [...new Set(Object.keys(DEPARTMENTS).flatMap(builtinDepartmentCodes))];
}

export function allScheduleCodes(): string[] {
  const codes = new Set(builtinScheduleCodes());
  for (const item of additionalSchedules()) codes.add(item.code);
  return [...codes];
}

export function getDirectionTitle(code: string): string {
  const customTitle = isBuiltinSchedule(code) ? undefined : getCustomSchedule(code)?.title;
  return customTitle ?? DIRECTION_TITLES[code] ?? code;
}
