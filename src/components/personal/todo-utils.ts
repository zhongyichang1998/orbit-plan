import { format, isBefore, isToday, startOfDay } from "date-fns";
import { zhCN } from "date-fns/locale";
import { formatUtcDateKey } from "@/lib/date-key";
import type { PersonalTodoDTO, PersonalTodoLinkedTaskDTO } from "@/types/domain";

export function toDateInputValue(iso: string | null): string {
  if (!iso) return "";
  return formatUtcDateKey(iso);
}

export function formatDueBadge(
  iso: string | null,
  completed: boolean
): { text: string; overdue: boolean } | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (isToday(date)) return { text: "今天", overdue: false };
  const overdue = !completed && isBefore(startOfDay(date), startOfDay(new Date()));
  return {
    text: format(date, "M月d日", { locale: zhCN }),
    overdue,
  };
}

export function buildLinkedTaskHref(task: Pick<PersonalTodoLinkedTaskDTO, "id" | "projectId">): string {
  return `/projects/${task.projectId}?tab=wbs&taskId=${encodeURIComponent(task.id)}`;
}

export function isDueOverdueOrToday(todo: PersonalTodoDTO): boolean {
  if (!todo.dueDate) return false;
  return isBefore(startOfDay(new Date(todo.dueDate)), new Date(Date.now() + 86400000));
}

export function isTodoOverdue(todo: PersonalTodoDTO): boolean {
  if (!todo.dueDate) return false;
  return isBefore(startOfDay(new Date(todo.dueDate)), startOfDay(new Date()));
}
