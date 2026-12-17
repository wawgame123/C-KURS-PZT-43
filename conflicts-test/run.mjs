// Запуск: node --import ./conflicts-test/register.mjs conflicts-test/run.mjs
import { conflictsFromHtmlDir } from "./load-html.mjs";
import { CONFLICT_KIND_LABEL } from "../src/lib/schedule/conflicts.ts";

const { days, files, conflicts } = conflictsFromHtmlDir();
console.log(`HTML-файлов: ${files.length}, дней: ${days.length}, занятий: ${days.reduce((n, d) => n + d.lessons.length, 0)}`);
console.log(`Конфликтов: ${conflicts.length}\n`);
for (const c of conflicts) {
  console.log(`[${CONFLICT_KIND_LABEL[c.kind]}] ${c.resource} — ${c.dayTitle}, ${c.lessonNumber}-я пара`);
  for (const l of c.lessons) {
    console.log(`   ${l.groupName.padEnd(10)} ${l.subject.replace(/\n/g, " / ")} | ${l.teacher} | каб. ${l.classroom} | ${l.time.replace(/\n/g, " + ")}`);
  }
}
