import type { Classroom } from "./types";

function addRange(
  classrooms: Classroom[],
  buildingCode: Classroom["buildingCode"],
  buildingName: string,
  start: number,
  end: number,
) {
  for (let number = start; number <= end; number += 1) {
    classrooms.push({
      key: `${buildingCode}:${number}`,
      number: String(number),
      buildingCode,
      buildingName,
    });
  }
}

function buildClassrooms(): Classroom[] {
  const classrooms: Classroom[] = [];
  addRange(classrooms, "building-2", "Второй корпус", 1, 19);
  addRange(classrooms, "building-1", "Первый корпус", 101, 109);
  addRange(classrooms, "building-1", "Первый корпус", 201, 207);
  addRange(classrooms, "building-1", "Первый корпус", 301, 313);
  addRange(classrooms, "dormitory", "Общежитие", 1, 3);
  addRange(classrooms, "dormitory", "Общежитие", 5, 5);
  return classrooms;
}

export const CLASSROOMS: Classroom[] = buildClassrooms();
