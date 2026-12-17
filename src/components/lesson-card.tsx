import { cn } from "@/lib/utils";
import { useScheduleStore } from "@/lib/schedule/store";
import type { CardSize, ScheduleLesson } from "@/lib/schedule/types";

const CARD_PADDING: Record<CardSize, string> = {
  min: "p-2.5",
  medium: "p-3",
  max: "p-3.5",
};

export function LessonCard({
  lesson,
  showGroup,
  current = false,
  horizontal = false,
}: {
  lesson: ScheduleLesson;
  showGroup: boolean;
  current?: boolean;
  horizontal?: boolean;
}) {
  const cardSize = useScheduleStore((s) => s.cardSize);
  return (
    <article
      className={cn(
        "min-w-0 rounded-[14px] bg-surface-2 shadow-[var(--shadow-border)] transition-[transform,box-shadow] duration-200",
        CARD_PADDING[cardSize] ?? CARD_PADDING.max,
        current && "ring-2 ring-primary/35",
        horizontal
          ? "flex flex-col md:grid md:grid-cols-[4.5rem_7.5rem_minmax(0,1.4fr)_minmax(7rem,12rem)_6.5rem] md:items-center md:gap-3"
          : "flex flex-col",
      )}
    >
      <div
        className={cn(
          "flex items-baseline justify-between gap-2",
          horizontal && "md:contents",
        )}
      >
        <div className="text-xs font-semibold tracking-wide text-primary uppercase">
          {lesson.lessonNumber < 0 ? "Занятие" : `Пара ${lesson.lessonNumber}`}
        </div>
        <div className="text-right text-xs tabular-nums text-muted whitespace-pre-line">
          {lesson.time || "—"}
        </div>
      </div>
      <h3
        className={cn(
          "font-semibold leading-snug text-fg text-pretty whitespace-pre-line",
          horizontal ? "mt-2 text-sm md:mt-0 md:text-[15px]" : "mt-2 text-sm",
        )}
      >
        {lesson.subject}
      </h3>
      {showGroup || horizontal ? (
        <div className={cn("text-sm text-muted", !horizontal && "mt-1.5", horizontal && "mt-1 md:mt-0")}>
          {lesson.groupName}
        </div>
      ) : null}
      {lesson.teacher ? (
        <div className={cn("text-sm text-muted", "mt-1 md:mt-0")}>
          {lesson.teacher}
        </div>
      ) : null}
      <div className={cn("text-sm text-subtle", "mt-1 md:mt-0")}>
        {lesson.classroom ? `Кабинет ${lesson.classroom}` : "Кабинет не указан"}
      </div>
    </article>
  );
}
