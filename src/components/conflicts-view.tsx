import { useEffect, useMemo, useState } from "react";
import { FieldSelect } from "@/components/field-select";
import { ScheduleStatus } from "@/components/schedule-status";
import { Badge } from "@/components/ui/badge";
import {
  CONFLICT_KIND_LABEL,
  findConflicts,
  type ConflictKind,
} from "@/lib/schedule/conflicts";
import {
  loadAllDays,
  useScheduleLoadState,
  useScheduleRevision,
} from "@/lib/schedule/sources";
import { cn } from "@/lib/utils";

type KindFilter = "all" | ConflictKind;

/** «1-я пара» или, если у отделений разные звонки и номера пар не совпали, «пары 1 и 2». */
function pairsLabel(numbers: number[]): string {
  const unique = [...new Set(numbers.filter((n) => n >= 0))].sort((a, b) => a - b);
  if (unique.length === 0) return "занятие";
  if (unique.length === 1) return `${unique[0]}-я пара`;
  return `пары ${unique.join(" и ")}`;
}

export function ConflictsView() {
  const revision = useScheduleRevision();
  const loadState = useScheduleLoadState();
  const days = useMemo(() => loadAllDays(), [revision]);
  const conflicts = useMemo(() => findConflicts(days), [days]);
  const [selectedDay, setSelectedDay] = useState("all");
  const [kind, setKind] = useState<KindFilter>("all");

  useEffect(() => {
    setSelectedDay((current) =>
      current === "all" || days.some((item) => item.dayTitle === current) ? current : "all",
    );
  }, [days]);

  const visible = conflicts.filter(
    (item) =>
      (selectedDay === "all" || item.dayTitle === selectedDay) &&
      (kind === "all" || item.kind === kind),
  );
  const teacherCount = visible.filter((item) => item.kind === "teacher").length;
  const classroomCount = visible.length - teacherCount;

  return (
    <div className="px-4 pt-5 sm:px-6">
      <header className="mb-5">
        <p className="text-xs font-medium tracking-[0.18em] text-muted uppercase">ГГПК</p>
        <h1 className="text-2xl font-semibold tracking-tight">Конфликты</h1>
        <p className="mt-1 text-sm text-muted">Накладки в расписании</p>
      </header>

      <section className="mb-5 rounded-[22px] bg-surface p-3 shadow-[var(--shadow-border)] sm:p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <FieldSelect
            label="День"
            value={selectedDay}
            onChange={(event) => setSelectedDay(event.target.value)}
            disabled={days.length === 0}
          >
            <option value="all">Все дни</option>
            {days.map((item) => (
              <option key={item.dayTitle} value={item.dayTitle}>
                {item.dayTitle}
              </option>
            ))}
          </FieldSelect>
          <FieldSelect
            label="Тип"
            value={kind}
            onChange={(event) => {
              const value = event.target.value;
              setKind(value === "teacher" || value === "classroom" ? value : "all");
            }}
          >
            <option value="all">Все</option>
            <option value="teacher">Преподаватель на двух парах</option>
            <option value="classroom">Два занятия в одном кабинете</option>
          </FieldSelect>
        </div>
      </section>

      {days.length === 0 ? (
        <ScheduleStatus
          state={loadState}
          title={loadState === "loading" ? "Загрузка" : "Нет дней"}
          detail={
            loadState === "loading"
              ? "Загружаем расписание."
              : "Опубликованных дней нет. Обновите."
          }
        />
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3">
            <div className="flex items-center justify-between rounded-[18px] border-l-4 border-busy bg-surface px-4 py-3 shadow-[var(--shadow-border)]">
              <span className="text-sm text-muted">Преподаватели</span>
              <strong className="text-xl tabular-nums">{teacherCount}</strong>
            </div>
            <div className="flex items-center justify-between rounded-[18px] border-l-4 border-busy bg-surface px-4 py-3 shadow-[var(--shadow-border)]">
              <span className="text-sm text-muted">Кабинеты</span>
              <strong className="text-xl tabular-nums">{classroomCount}</strong>
            </div>
          </div>

          {visible.length === 0 ? (
            <div className="rounded-[22px] bg-surface px-6 py-10 text-center text-sm text-muted shadow-[var(--shadow-border)]">
              Конфликтов не найдено.
            </div>
          ) : (
            <div className="grid gap-3 pb-6 sm:grid-cols-2">
              {visible.map((item) => (
                <article
                  key={item.id}
                  className="rounded-[18px] border-l-4 border-busy bg-surface p-4 shadow-[var(--shadow-border)]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold">{item.resource}</div>
                      <div className="text-sm text-muted">
                        {item.dayTitle}, {pairsLabel(item.lessons.map((lesson) => lesson.lessonNumber))}
                      </div>
                    </div>
                    <Badge tone="busy">{CONFLICT_KIND_LABEL[item.kind]}</Badge>
                  </div>
                  <div className="mt-3 space-y-2 border-t border-border pt-3">
                    {item.lessons.map((lesson, index) => (
                      <div
                        key={index}
                        className={cn("rounded-xl bg-surface-2 p-2.5 text-sm text-muted")}
                      >
                        <div className="font-medium text-fg">{lesson.subject}</div>
                        <div>{lesson.groupName}</div>
                        {lesson.teacher ? <div>{lesson.teacher}</div> : null}
                        {lesson.classroom ? <div>Кабинет {lesson.classroom}</div> : null}
                        <div className="tabular-nums">{lesson.time.replace(/\n/g, " · ")}</div>
                      </div>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
