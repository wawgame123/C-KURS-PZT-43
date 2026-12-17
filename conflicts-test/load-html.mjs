import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findConflicts } from "../src/lib/schedule/conflicts.ts";
import { mergeDays, parseWebsite } from "../src/lib/schedule/parser.ts";

export const HTML_DIR = process.env.SCHEDULE_HTML_DIR
  ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "html");

/** Файлы колледжа в windows-1251; если это UTF-8 — выбираем лучшую расшифровку. */
export function decodeHtml(buffer) {
  const win = new TextDecoder("windows-1251").decode(buffer);
  const utf = new TextDecoder("utf-8").decode(buffer);
  const score = (t) => (/(Понедельник|Вторник|Среда|Четверг|Пятница|Суббота)/.test(t) ? 4 : 0) + (/Расписание|расписание/.test(t) ? 1 : 0);
  return score(win) >= score(utf) ? win : utf;
}

export function loadAllDays(dir = HTML_DIR) {
  const days = [];
  const files = readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".html")).sort();
  for (const file of files) {
    mergeDays(days, parseWebsite(decodeHtml(readFileSync(path.join(dir, file)))));
  }
  return { days, files };
}

export function conflictsFromHtmlDir(dir = HTML_DIR) {
  const { days, files } = loadAllDays(dir);
  return { days, files, conflicts: findConflicts(days) };
}

/** Дни одного файла: { AEP: [...], PZT: [...], ... } (в том же виде, что строит приложение). */
export function loadDaysByFile(dir = HTML_DIR) {
  const byFile = {};
  for (const file of readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".html")).sort()) {
    byFile[path.basename(file, path.extname(file))] = parseWebsite(
      decodeHtml(readFileSync(path.join(dir, file))),
    );
  }
  return byFile;
}
