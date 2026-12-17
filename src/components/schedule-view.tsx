import { useEffect, useMemo, useRef, useState } from "react";
import { FieldSelect } from "@/components/field-select";
import { LessonCard } from "@/components/lesson-card";
import { ScheduleStatus } from "@/components/schedule-status";
import { Badge } from "@/components/ui/badge";
import {
  getDepartmentScheduleCodes,
  getDepartmentTitle,
  getDirectionTitle,
  visibleDepartments,
} from "@/lib/schedule/departments";
import {
  currentMinutes,
  lessonTimeRange,
  todayIso,
} from "@/lib/schedule/parser";
import {
  loadCatalog,
  loadScheduleDays,
  useScheduleLoadState,
  useScheduleRevision,
} from "@/lib/schedule/sources";
import { useScheduleStore } from "@/lib/schedule/store";
import { useCustomSchedules } from "@/lib/schedule/custom-sources";
import { useVpnActive } from "@/lib/vpn-status";
import { blockPageSwipe, unblockPageSwipe } from "@/lib/block-page-swipe";
import type { ScheduleLesson, ViewerMode } from "@/lib/schedule/types";
import { cn } from "@/lib/utils";

function isCurrentLesson(lesson: ScheduleLesson, isToday: boolean, minutes: number) {
  if (!isToday) return false;
  const range = lessonTimeRange(lesson.time);
  if (!range) return false;
  return minutes >= range.start && minutes <= range.end + 5;
}

export function ScheduleView() {
  const revision = useScheduleRevision();
  const loadState = useScheduleLoadState();
  const mode = useScheduleStore((s) => s.mode);
  const savedDepartment = useScheduleStore((s) => s.department);
  const groupCode = useScheduleStore((s) => s.groupCode);
  const selectedGroup = useScheduleStore((s) => s.selectedGroup);
  const selectedTeacher = useScheduleStore((s) => s.selectedTeacher);
  const layout = useScheduleStore((s) => s.layout);
  const setMode = useScheduleStore((s) => s.setMode);
  const setDepartment = useScheduleStore((s) => s.setDepartment);
  const setGroupCode = useScheduleStore((s) => s.setGroupCode);
  const setSelectedGroup = useScheduleStore((s) => s.setSelectedGroup);
  const setSelectedTeacher = useScheduleStore((s) => s.setSelectedTeacher);
  const applySavedDefaults = useScheduleStore((s) => s.applySavedDefaults);
  const vpn = useVpnActive();
  useCustomSchedules();
  const departments = visibleDepartments();
  const department =
    !savedDepartment || departments.includes(savedDepartment) ? savedDepartment : "VMSO";
  const directionCodes = getDepartmentScheduleCodes(department);
  const effectiveGroupCode = directionCodes.includes(groupCode)
    ? groupCode
    : (directionCodes[0] ?? "");

  const catalog = useMemo(
    () => loadCatalog(mode, department, effectiveGroupCode),
    [mode, department, effectiveGroupCode, revision],
  );

  useEffect(() => {
    applySavedDefaults();
  }, [applySavedDefaults, revision]);

  useEffect(() => {
    if (mode !== "student") return;
    if (savedDepartment !== department) {
      setDepartment(department);
    } else if (groupCode !== effectiveGroupCode && effectiveGroupCode) {
      setGroupCode(effectiveGroupCode);
    }
  }, [department, effectiveGroupCode, groupCode, mode, savedDepartment, setDepartment, setGroupCode]);

  const days = useMemo(
    () =>
      loadScheduleDays(
        mode,
        department,
        effectiveGroupCode,
        selectedGroup,
        selectedTeacher,
      ),
    [mode, department, effectiveGroupCode, selectedGroup, selectedTeacher, revision],
  );

  const today = todayIso();
  const minutes = currentMinutes();
  const [activeDay, setActiveDay] = useState<string>("");

  useEffect(() => {
    setActiveDay((current) => {
      if (current && days.some((day) => day.dayTitle === current)) return current;
      return days.find((day) => day.date === today)?.dayTitle ?? days[0]?.dayTitle ?? "";
    });
  }, [days, today]);

  const visibleDays = days.filter((day) => !activeDay || day.dayTitle === activeDay);
  const chipsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scroller = chipsRef.current;
    const selected = scroller?.querySelector("[data-active-day=true]");
    if (!scroller || !(selected instanceof HTMLElement)) return;
    const left = selected.offsetLeft - (scroller.clientWidth - selected.offsetWidth) / 2;
    scroller.scrollTo({ left: Math.max(0, left), behavior: "smooth" });
  }, [activeDay]);

  useEffect(() => {
    const scroller = chipsRef.current;
    if (!scroller) return;
    const onDown = (event: PointerEvent) => {
      blockPageSwipe(event.pointerId);
    };
    const onUp = (event: PointerEvent) => unblockPageSwipe(event.pointerId);
    scroller.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    return () => {
      scroller.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
    };
  }, [days.length]);

  const hasScheduleTarget = mode === "teacher" || Boolean(effectiveGroupCode);
  const canHorizontal = mode === "student" && Boolean(selectedGroup) && Boolean(effectiveGroupCode);
  const useHorizontal = layout === "horizontal" && canHorizontal;

  const focused =
    mode === "teacher" ? selectedTeacher : selectedGroup || getDirectionTitle(effectiveGroupCode);

  return (
    <div className="schedule-view px-4 pt-5 sm:px-6">
      <header className="schedule-heading mb-5 flex items-start gap-3">
        <img
          src="/brand-mark.png"
          alt=""
          className="size-12 shrink-0 rounded-2xl bg-surface object-cover shadow-[var(--shadow-border)] outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
        />
        <div className="min-w-0">
          <p className="text-xs font-medium tracking-[0.18em] text-muted uppercase">
            ГГПК
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-fg">Пары</h1>
          {focused && <p className="mt-1 text-sm text-muted">{focused}</p>}
        </div>
      </header>

      <section
        className="mb-5 rounded-[22px] bg-surface p-3 shadow-[var(--shadow-border)] sm:p-4"
      >
        <div className="schedule-filters grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <FieldSelect
            label="Режим"
            value={mode}
            onChange={(event) => {
              const next = event.target.value;
              if (next === "teacher" || next === "student") {
                setMode(next as ViewerMode);
              }
            }}
          >
            <option value="student">Учащийся</option>
            <option value="teacher">Преподаватель</option>
          </FieldSelect>

          {mode === "student" ? (
            <>
              <FieldSelect
                label="Отделение"
                value={department}
                onChange={(event) => setDepartment(event.target.value)}
              >
                <option value="">Выбери отделение</option>
                {departments.map((key) => (
                  <option key={key} value={key}>
                    {getDepartmentTitle(key)}
                  </option>
                ))}
              </FieldSelect>
              <FieldSelect
                label="Направление"
                value={effectiveGroupCode}
                onChange={(event) => setGroupCode(event.target.value)}
                disabled={directionCodes.length === 0}
              >
                {directionCodes.length === 0 ? (
                  <option value="">Сначала выбери отделение</option>
                ) : (
                  directionCodes.map((code) => (
                    <option key={code} value={code}>
                      {getDirectionTitle(code)}
                    </option>
                  ))
                )}
              </FieldSelect>
              <FieldSelect
                label="Группа"
                value={selectedGroup}
                onChange={(event) => setSelectedGroup(event.target.value)}
                disabled={!effectiveGroupCode}
              >
                <option value="">Все группы</option>
                {catalog.groups.map((group) => (
                  <option key={group} value={group}>
                    {group}
                  </option>
                ))}
              </FieldSelect>
            </>
          ) : (
            <div className="schedule-teacher-filter sm:col-span-2 lg:col-span-3">
              <FieldSelect
                label="Преподаватель"
                value={selectedTeacher}
                onChange={(event) => setSelectedTeacher(event.target.value)}
              >
                <option value="">Все преподаватели</option>
                {catalog.teachers.map((teacher) => (
                  <option key={teacher} value={teacher}>
                    {teacher}
                  </option>
                ))}
              </FieldSelect>
            </div>
          )}
        </div>
        {hasScheduleTarget && !canHorizontal && layout === "horizontal" ? (
          <p className="mt-3 text-xs text-muted">
            Чтобы включить горизонтальный вид, выбери группу в режиме «Учащийся».
          </p>
        ) : null}
      </section>

      {hasScheduleTarget && (days.length === 0 ? (
        loadState === "loading" ? (
          <ScheduleStatus
            state={loadState}
            title="Загрузка"
            detail="Загружаем расписание."
          />
        ) : (
          <ScheduleStatus
            state={loadState}
            title={vpn ? "Включён VPN" : "Нет занятий"}
            detail={
              vpn
                ? "Выключите VPN и нажмите Обновить — иначе расписание с сайта колледжа не загрузится."
                : "Опубликованных пар нет. Обновите или смените группу."
            }
          />
        )
      ) : (
        <>
          {days.length > 1 ? (
            <div
              ref={chipsRef}
              data-swipe-ignore
              className="mb-4 flex flex-nowrap gap-2 overflow-x-auto overscroll-x-contain touch-pan-x pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {days.map((day) => {
                const selected = day.dayTitle === activeDay;
                const isToday = day.date === today;
                return (
                  <button
                    key={day.dayTitle}
                    type="button"
                    data-swipe-ignore
                    data-active-day={selected ? "true" : undefined}
                    onClick={() => setActiveDay(day.dayTitle)}
                    className={cn(
                      "flex h-11 shrink-0 items-center rounded-full px-4 text-sm font-medium transition-colors duration-150",
                      selected
                        ? "bg-primary text-primary-fg"
                        : "bg-surface text-muted shadow-[var(--shadow-border)]",
                    )}
                  >
                    {day.dayTitle.replace(/\s+\(.+\)/, "")}
                    {isToday ? (
                      <span
                        className={cn(
                          "ml-2 text-[10px] uppercase tracking-wide",
                          selected ? "text-primary-fg/80" : "text-primary",
                        )}
                      >
                        сегодня
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : null}

          <div className="space-y-4">
            {visibleDays.map((day) => {
              const isToday = day.date === today;
              const grouped =
                mode === "student" && !selectedGroup
                  ? groupByName(day.lessons)
                  : null;
              return (
                <section
                  key={day.dayTitle}
                  id={`day-${day.date ?? day.dayTitle}`}
                  className="scroll-mt-4 rounded-[22px] bg-surface p-4 shadow-[var(--shadow-border)] sm:p-5"
                >
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <h2 className="text-lg font-semibold tracking-tight">
                      {day.dayTitle}
                    </h2>
                    {isToday ? <Badge tone="primary">Сегодня</Badge> : null}
                  </div>

                  {grouped ? (
                    <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                      {grouped.map(([groupName, lessons]) => (
                        <div key={groupName} className="min-w-0">
                          <div className="mb-3 border-b border-border pb-2 text-base font-semibold">
                            {groupName}
                          </div>
                          <div className="space-y-3">
                            {lessons.map((lesson, index) => (
                              <LessonCard
                                key={`${groupName}-${lesson.lessonNumber}-${index}`}
                                lesson={lesson}
                                showGroup={false}
                                current={isCurrentLesson(lesson, isToday, minutes)}
                              />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className={cn(useHorizontal ? "space-y-2" : "grid gap-3 sm:grid-cols-2")}>
                      {day.lessons.map((lesson, index) => (
                        <LessonCard
                          key={`${lesson.groupName}-${lesson.lessonNumber}-${index}`}
                          lesson={lesson}
                          showGroup={mode === "teacher" || !selectedGroup}
                          current={isCurrentLesson(lesson, isToday, minutes)}
                          horizontal={useHorizontal}
                        />
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </>
      ))}
    </div>
  );
}

function groupByName(lessons: ScheduleLesson[]): Array<[string, ScheduleLesson[]]> {
  const map = new Map<string, ScheduleLesson[]>();
  for (const lesson of lessons) {
    const list = map.get(lesson.groupName) ?? [];
    list.push(lesson);
    map.set(lesson.groupName, list);
  }
  return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0], "ru"));
}
