// Запуск: npm run test:conflicts
// (node --import ./conflicts-test/register.mjs --test conflicts-test/conflicts.test.mjs)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { findConflicts } from "../src/lib/schedule/conflicts.ts";
import { parseWebsite } from "../src/lib/schedule/parser.ts";
import { conflictsFromHtmlDir, decodeHtml, HTML_DIR } from "./load-html.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));

function lesson(over) {
  return {
    lessonNumber: 1,
    time: "9.00 - 9.45\n9.55 - 10.40",
    subject: "Математика",
    teacher: "Иванов И.И.",
    classroom: "204",
    groupName: "ПЗТ-47",
    sortMinutes: 540,
    ...over,
  };
}

const day = (...lessons) => [{ dayTitle: "Среда (09.12.2026)", date: "2026-12-09", lessons }];

// ---------- синтетические проверки правил ----------

test("преподаватель ведёт две разные пары у разных групп в одно время", () => {
  const found = findConflicts(
    day(
      lesson({ groupName: "ПЗТ-47", classroom: "204" }),
      lesson({ groupName: "ПЗТ-46", subject: "Физика", classroom: "306" }),
    ),
  );
  assert.equal(found.filter((c) => c.kind === "teacher").length, 1);
  assert.equal(found[0].resource, "Иванов И.И.");
  assert.equal(found[0].lessons.length, 2);
});

test("два разных занятия в одном кабинете в одно время", () => {
  const found = findConflicts(
    day(
      lesson({ groupName: "ПЗТ-47", teacher: "Иванов И.И.", classroom: "204" }),
      lesson({ groupName: "ПЗТ-46", subject: "Физика", teacher: "Петров П.П.", classroom: "204" }),
    ),
  );
  const rooms = found.filter((c) => c.kind === "classroom");
  assert.equal(rooms.length, 1);
  assert.match(rooms[0].resource, /204/);
  assert.equal(found.filter((c) => c.kind === "teacher").length, 0);
});

test("общее занятие потока (тот же предмет, преподаватель, кабинет) — не конфликт", () => {
  const found = findConflicts(
    day(lesson({ groupName: "ПЗТ-47" }), lesson({ groupName: "ПЗТ-46" }), lesson({ groupName: "ПЗТ-45" })),
  );
  assert.deepEqual(found, []);
});

test("разные пары по номеру не пересекаются", () => {
  const found = findConflicts(
    day(
      lesson({ groupName: "ПЗТ-47", lessonNumber: 1 }),
      lesson({ groupName: "ПЗТ-46", lessonNumber: 2, subject: "Физика", time: "10.50 - 11.35\n11.45 - 12.30" }),
    ),
  );
  assert.deepEqual(found, []);
});

test("одна и та же группа (подгруппы) в одном кабинете — не конфликт", () => {
  const found = findConflicts(
    day(
      lesson({ subject: "Математика 1 п/гр", classroom: "204" }),
      lesson({ subject: "Физика 2 п/гр", teacher: "Петров П.П.", classroom: "204" }),
    ),
  );
  assert.deepEqual(found, []);
});

test("неоднозначные записи («1 час») не дают ложных срабатываний", () => {
  const found = findConflicts(
    day(
      lesson({ groupName: "ПЗТ-47", subject: "Химия 1 час" }),
      lesson({ groupName: "ПЗТ-46", subject: "Физика 1 час", classroom: "306" }),
    ),
  );
  assert.deepEqual(found, []);
});

test("разные дни не смешиваются", () => {
  const days = [
    { dayTitle: "Среда (09.12.2026)", date: "2026-12-09", lessons: [lesson({ groupName: "ПЗТ-47" })] },
    {
      dayTitle: "Четверг (10.12.2026)",
      date: "2026-12-10",
      lessons: [lesson({ groupName: "ПЗТ-46", subject: "Физика", classroom: "306" })],
    },
  ];
  assert.deepEqual(findConflicts(days), []);
});

// ---------- проверки на настоящих HTML-файлах ----------

test("HTML-файлы разбираются и дают занятия", () => {
  const { days, files } = conflictsFromHtmlDir();
  assert.ok(files.length >= 9, `ожидали минимум 9 файлов, получили ${files.length}`);
  assert.ok(days.length >= 1);
  assert.ok(days.reduce((n, d) => n + d.lessons.length, 0) > 100);
});

test("в опубликованном расписании конфликтов нет", () => {
  const { conflicts } = conflictsFromHtmlDir();
  assert.deepEqual(
    conflicts.map((c) => `${c.kind}:${c.resource}:${c.dayTitle}:${c.lessonNumber}`),
    [],
  );
});

function mutatedConflicts(mutate) {
  const html = mutate(decodeHtml(readFileSync(path.join(HTML_DIR, "PZT.html"))));
  return findConflicts(parseWebsite(html));
}

test("PZT.html: подмена преподавателя создаёт конфликт преподавателя", () => {
  // 1-я пара среды: ПЗТ-47 — Шатова Т.И. (204), ПЗТ-43 — Заяц Е.В. (306)
  const found = mutatedConflicts((html) => {
    const from = html.indexOf("Основы    алгоритмизации");
    assert.ok(from > 0, "не нашли 1-ю пару в PZT.html");
    return html.slice(0, from) + html.slice(from).replace("Заяц Е.В.", "Шатова Т.И.");
  });
  const hit = found.find((c) => c.kind === "teacher" && c.resource === "Шатова Т.И.");
  assert.ok(hit, "конфликт преподавателя не найден");
  assert.deepEqual(hit.lessons.map((l) => l.groupName).sort(), ["ПЗТ-43", "ПЗТ-47"]);
});

test("PZT.html: одинаковый кабинет создаёт конфликт кабинета", () => {
  const found = mutatedConflicts((html) => {
    const from = html.indexOf("Основы    алгоритмизации");
    assert.ok(from > 0, "не нашли 1-ю пару в PZT.html");
    return html.slice(0, from) + html.slice(from).replace(">306<", ">204<");
  });
  const hit = found.find((c) => c.kind === "classroom" && /204/.test(c.resource));
  assert.ok(hit, "конфликт кабинета не найден");
  assert.deepEqual(hit.lessons.map((l) => l.groupName).sort(), ["ПЗТ-43", "ПЗТ-47"]);
});

test("тестовая папка содержит копии HTML", () => {
  assert.ok(HTML_DIR.startsWith(here) || process.env.SCHEDULE_HTML_DIR);
});

// ---------- экзамены: «Экзамен по предмету / "Название" / на 10.00» ----------

function examHtml(rows) {
  const cells = (f) => rows.map((r) => `<td>${f(r)}</td>`).join("");
  return `<table>
<tr><td>№ п/п</td><td>Расписание<br>звонков</td>${cells((r) => `<strong>${r.group}</strong>`)}</tr>
<tr><td colspan="6">Понедельник (29.06.2026)</td></tr>
<tr><td rowspan="3">1</td><td rowspan="3">9.00 - 9.45 <br>9.55 - 10.40</td>${cells(
    (r) => `Экзамен по предмету<br>\n"${r.subject}"<br>\nна ${r.at}`,
  )}</tr>
<tr>${cells((r) => r.teacher)}</tr>
<tr>${cells((r) => r.room)}</tr>
</table>`;
}

const exams = [
  { group: "ПЗТ-45", subject: "Основы алгоритмизации и программирования", at: "10.00", teacher: "Шатова Т.И.", room: "304" },
  { group: "ПЗТ-44", subject: "Математика в профессиональной деятельности", at: "9.00", teacher: "Лукша И.А.", room: "204" },
  { group: "ПЗТ-43", subject: "Тестирование программного обеспечения", at: "10.00", teacher: "Хомич В.В.", room: "301" },
  { group: "ПЗТ-42", subject: "Конструирование программ и языки программирования", at: "10.00", teacher: "Орехво О.В.", room: "303" },
];

test("экзамен: слово «Экзамен» и название выводятся полностью", () => {
  const lessons = parseWebsite(examHtml(exams))[0].lessons;
  assert.equal(lessons.length, 4);
  for (const l of lessons) {
    assert.ok(l.subject.startsWith("Экзамен по предмету"), l.subject);
    assert.ok(l.subject.includes(exams.find((e) => e.group === l.groupName).subject), l.subject);
  }
});

test("экзамен: без совпадений конфликтов нет", () => {
  assert.deepEqual(findConflicts(parseWebsite(examHtml(exams))), []);
});

test("экзамен: один кабинет у двух групп — конфликт кабинета", () => {
  const rows = exams.map((e) => (e.group === "ПЗТ-43" ? { ...e, room: "204" } : e));
  const hit = findConflicts(parseWebsite(examHtml(rows))).find((c) => c.kind === "classroom");
  assert.ok(hit);
  assert.deepEqual(hit.lessons.map((l) => l.groupName).sort(), ["ПЗТ-43", "ПЗТ-44"]);
});

test("экзамен: один преподаватель у двух групп — конфликт преподавателя", () => {
  const rows = exams.map((e) => (e.group === "ПЗТ-43" ? { ...e, teacher: "Шатова Т.И." } : e));
  const hit = findConflicts(parseWebsite(examHtml(rows))).find((c) => c.kind === "teacher");
  assert.ok(hit);
  assert.equal(hit.resource, "Шатова Т.И.");
});

// ---------- нулевая пара: СМГ и немецкий не учитываются ----------

const zero = (over) => lesson({ lessonNumber: 0, time: "8.00 - 8.45", sortMinutes: 480, ...over });

test("0-я пара: СМГ у разных групп в разных кабинетах — не конфликт", () => {
  const found = findConflicts(
    day(
      zero({ groupName: "ПЗТ-47", subject: "СМГ №7", classroom: "204" }),
      zero({ groupName: "ПЗТ-46", subject: "СМГ №3", classroom: "306" }),
    ),
  );
  assert.deepEqual(found, []);
});

test("0-я пара: немецкий язык не даёт конфликтов", () => {
  const found = findConflicts(
    day(
      zero({ groupName: "ПЗТ-47", subject: "Немецкий язык", classroom: "204" }),
      zero({ groupName: "ПЗТ-46", subject: "Немецкий язык", teacher: "Петров П.П.", classroom: "204" }),
    ),
  );
  assert.deepEqual(found, []);
});

test("0-я пара: другие предметы по-прежнему проверяются", () => {
  const found = findConflicts(
    day(
      zero({ groupName: "ПЗТ-47", subject: "Консультация по математике", classroom: "204" }),
      zero({ groupName: "ПЗТ-46", subject: "Консультация по физике", classroom: "306" }),
    ),
  );
  assert.equal(found.filter((c) => c.kind === "teacher").length, 1);
});

test("СМГ не на 0-й паре проверяется как обычно", () => {
  const found = findConflicts(
    day(
      lesson({ groupName: "ПЗТ-47", subject: "СМГ №7", classroom: "204" }),
      lesson({ groupName: "ПЗТ-46", subject: "СМГ №3", classroom: "306" }),
    ),
  );
  assert.ok(found.length > 0);
});

// ---------- день недели КАПСОМ ----------

test("день недели капсом распознаётся, в том числе без даты", () => {
  const src = decodeHtml(readFileSync(path.join(HTML_DIR, "PZT.html")));
  for (const [name, html] of Object.entries({
    "капс с датой": src.replace(/(Среда|Четверг) \(/g, (m, d) => `${d.toUpperCase()} (`),
    "капс без даты": src.replace(/(Среда|Четверг) \(\d\d\.\d\d\.\d{4}\)/g, (m, d) => d.toUpperCase()),
  })) {
    const days = parseWebsite(html);
    assert.equal(days.length, 2, name);
    assert.ok(days.every((d) => d.lessons.length > 0), name);
  }
});

test("«СРЕДА (09.12.2026)» и «Среда (09.12.2026)» из разных файлов — один день, конфликт между ними находится", async () => {
  const { mergeDays } = await import("../src/lib/schedule/parser.ts");
  const upper = (html) => html.replace(/(Среда|Четверг) \(/g, (m, d) => `${d.toUpperCase()} (`);
  const pzt = parseWebsite(upper(decodeHtml(readFileSync(path.join(HTML_DIR, "PZT.html")))));
  const tar = parseWebsite(decodeHtml(readFileSync(path.join(HTML_DIR, "TAR.html"))));
  const merged = mergeDays(structuredClone(tar), structuredClone(pzt));
  assert.equal(merged.length, 2, merged.map((d) => d.dayTitle).join(" | "));
  // одинаковый преподаватель у ПЗТ-47 и ТАР-70 в 1-ю пару
  const a = merged[0].lessons.find((l) => l.groupName === "ПЗТ-47" && l.lessonNumber === 1);
  const b = merged[0].lessons.find((l) => l.groupName === "ТАР-70" && l.lessonNumber === 1);
  assert.ok(a && b);
  b.teacher = a.teacher;
  b.subject = `${b.subject} (тест)`;
  const hit = findConflicts(merged).find((c) => c.kind === "teacher" && c.resource === a.teacher);
  assert.ok(hit, "конфликт между «СРЕДА» и «Среда» не найден");
});

// ---------- устойчивость разбора ----------

test("предмет со словом «среда» не превращается в новый день", () => {
  const src = decodeHtml(readFileSync(path.join(HTML_DIR, "PZT.html")));
  const html = src.replace(/Основы\s+алгоритмизации\s+и\s+программирования/, "Информационная среда разработки");
  assert.notEqual(html, src, "подмена не сработала");
  const days = parseWebsite(html);
  assert.deepEqual(
    days.map((d) => d.dayTitle),
    ["Среда (09.12.2026)", "Четверг (10.12.2026)"],
  );
  assert.ok(days[0].lessons.some((l) => l.subject.includes("Информационная среда")));
});

test("название дня в разных написаниях", () => {
  const html = (title) =>
    `<table><tr><td colspan=4>${title}</td></tr><tr><td>Расписание</td><td></td><td>ПЗТ-43</td><td>ПЗТ-44</td></tr>` +
    `<tr><td rowspan=3>1</td><td rowspan=3>9.00 - 9.45<br>9.55 - 10.40</td><td>Физика</td><td>Химия</td></tr>` +
    `<tr><td>Иванов И.И.</td><td>Петров П.П.</td></tr><tr><td>101</td><td>102</td></tr></table>`;
  for (const title of ["Среда (09.12.2026)", "СРЕДА", "среда 09.12.2026 г.", "Среда, 09.12.2026"]) {
    const days = parseWebsite(html(title));
    assert.equal(days.length, 1, title);
    assert.equal(days[0].lessons.length, 2, title);
  }
});

test("день недели по дате не зависит от часового пояса устройства", async () => {
  const { weekdayName } = await import("../src/lib/schedule/parser.ts");
  const saved = process.env.TZ;
  try {
    for (const tz of ["Europe/Minsk", "Asia/Tokyo", "Asia/Novosibirsk", "America/New_York", "Pacific/Honolulu"]) {
      process.env.TZ = tz;
      assert.equal(weekdayName("2026-12-09"), "среда", tz);
    }
  } finally {
    if (saved === undefined) delete process.env.TZ;
    else process.env.TZ = saved;
  }
});
