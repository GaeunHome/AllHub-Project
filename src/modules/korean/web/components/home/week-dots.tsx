import { Icon } from "@/core/ui/icon";
import type { WeekDay } from "../../korean-view";

/** 這週一到週日 做過的打勾 今天是虛線圈 */
export function WeekDots({ week }: { week: WeekDay[] }) {
  return (
    <ol aria-label="這週" className="kr-week">
      {week.map((day) => (
        <li key={day.key} className="kr-week-day">
          <span className="kr-dot" data-done={day.done || undefined} data-today={day.today || undefined}>
            {day.done && <Icon name="check" className="size-3.5" />}
          </span>
          <span>
            {day.label}
            <span className="sr-only">{day.done ? " 有學" : day.today ? " 今天" : ""}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
