// Запуск: npm run test:conflicts
// Для каждого HTML-файла (и для каждой пары файлов) вносим конфликт в разобранные данные
// и проверяем, что findConflicts его находит. Без внесения — конфликтов быть не должно.
import assert from "node:assert/strict";
import test from "node:test";
import { extractTeacherNames } from "../src/lib/schedule/cells.ts";
import { findConflicts } from "../src/lib/schedule/conflicts.ts";
import { extractClassroomKeys } from "../src/lib/schedule/occupancy.ts";
import { lessonTimeRange, mergeDays } from "../src/lib/schedule/parser.ts";
import { loadDaysByFile } from "./load-html.mjs";

const byFile = loadDaysByFile();
const clone = (value) => structuredClone(value);
const withLessons = Object.keys(byFile).filter((f) => byFile[f].some((d) => d.lessons.length));
const empty = Object.keys(byFile).filter((f) => !withLessons.includes(f));

/** Занятие, которое можно безопасно переписать: один преподаватель, один известный кабинет, без «часов». */
function isClean(l) {
  return (
    l.lessonNumber >= 1 &&
    !/час|смг|немецк|консультац/i.test(l.subject) &&
    extractTeacherNames(l.teacher).length === 1 &&
    extractClassroomKeys(l.classroom).length === 1 &&
    !/[/,;]/.test(l.classroom)
  );
}

function mergeFiles(files) {
  const days = [];
  for (const f of files) mergeDays(days, clone(byFile[f]));
  return days;
}

function conflictKey(c) {
  return c.lessons.map((l) => l.groupName).sort().join("+");
}

/** Находит в днях `days` два «чистых» занятия: одно из файла A, другое из файла B (разные группы, пересекаются по времени). */
function pickPair(days, groupsA, groupsB) {
  for (const day of days) {
    for (const a of day.lessons.filter((l) => groupsA.has(l.groupName) && isClean(l))) {
      const b = day.lessons.find(
        (l) =>
          groupsB.has(l.groupName) &&
          l.groupName !== a.groupName &&
          isClean(l) &&
          l.lessonNumber === a.lessonNumber &&
          l.time === a.time,
      );
      if (b) return { day, a, b };
    }
  }
  return null;
}

const groupsOf = (file) => new Set(byFile[file].flatMap((d) => d.lessons.map((l) => l.groupName)));

function inject(days, pair, kind) {
  const { day, a, b } = pair;
  const A = day.lessons.find((l) => l === a);
  const B = day.lessons.find((l) => l === b);
  B.subject = `${B.subject} (тест)`; // разные предметы — не «общий поток»
  if (kind === "teacher") {
    B.teacher = A.teacher;
  } else {
    B.classroom = A.classroom;
    B.teacher = "Тестов Т.Т.";
  }
  const found = findConflicts(days).filter((c) => c.kind === kind);
  return found.find((c) => {
    const groups = c.lessons.map((l) => l.groupName);
    return groups.includes(A.groupName) && groups.includes(B.groupName);
  });
}

test(`файлы без занятий (${empty.join(", ") || "нет"}) не ломают разбор`, () => {
  for (const f of empty) assert.deepEqual(byFile[f], [], f);
});

test("все файлы вместе без правок — конфликтов нет", () => {
  assert.deepEqual(findConflicts(mergeFiles(Object.keys(byFile))), []);
});

// --- конфликты внутри каждого файла ---
for (const file of withLessons) {
  for (const kind of ["teacher", "classroom"]) {
    test(`${file}.html: конфликт «${kind === "teacher" ? "преподаватель" : "кабинет"}» между группами внутри файла`, () => {
      const days = mergeFiles([file]);
      assert.deepEqual(findConflicts(days), [], "до внесения конфликтов быть не должно");
      const g = groupsOf(file);
      const pair = pickPair(days, g, g);
      assert.ok(pair, `в ${file}.html не нашлось двух подходящих занятий в одно время`);
      const hit = inject(days, pair, kind);
      assert.ok(hit, `конфликт не найден (${pair.a.groupName} / ${pair.b.groupName})`);
    });
  }
}

// --- конфликты между файлами (каждая пара файлов) ---
for (let i = 0; i < withLessons.length; i += 1) {
  for (let j = i + 1; j < withLessons.length; j += 1) {
    const fa = withLessons[i];
    const fb = withLessons[j];
    for (const kind of ["teacher", "classroom"]) {
      test(`${fa}.html ↔ ${fb}.html: конфликт «${kind === "teacher" ? "преподаватель" : "кабинет"}»`, (t) => {
        const days = mergeFiles([fa, fb]);
        assert.deepEqual(findConflicts(days), [], "до внесения конфликтов быть не должно");
        const pair = pickPair(days, groupsOf(fa), groupsOf(fb));
        if (!pair) {
          t.skip(`у ${fa} и ${fb} нет занятий в одно время и день`);
          return;
        }
        const hit = inject(days, pair, kind);
        assert.ok(hit, `конфликт не найден (${pair.a.groupName} / ${pair.b.groupName})`);
        assert.notEqual(conflictKey(hit), "");
      });
    }
  }
}

// --- у отделений разные звонки: сравнивать нужно по времени, а не по номеру пары ---
test("разные звонки (AGB vs остальные): конфликт находится по времени, хотя номера пар разные", () => {
  const days = mergeFiles(Object.keys(byFile));
  const agb = groupsOf("AGB");
  const overlap = (x, y) => {
    const rx = lessonTimeRange(x.time);
    const ry = lessonTimeRange(y.time);
    return rx && ry && Math.min(rx.end, ry.end) - Math.max(rx.start, ry.start) >= 20;
  };
  let pair = null;
  for (const day of days) {
    for (const a of day.lessons.filter((l) => agb.has(l.groupName) && isClean(l))) {
      const b = day.lessons.find(
        (l) => !agb.has(l.groupName) && isClean(l) && l.lessonNumber !== a.lessonNumber && overlap(a, l),
      );
      if (b) {
        pair = { day, a, b };
        break;
      }
    }
    if (pair) break;
  }
  assert.ok(pair, "не нашлось занятий AGB и других отделений с разными номерами, но пересекающимся временем");
  const hit = inject(days, pair, "teacher");
  assert.ok(hit, `конфликт не найден (${pair.a.groupName} ${pair.a.time} / ${pair.b.groupName} ${pair.b.time})`);
});
