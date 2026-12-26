export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function parseDate(str: string): Date {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function todayStr(): string {
  return formatDate(new Date());
}

export function getNowTimeHHMM(): string {
  const now = new Date();
  return `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
}

export function addDays(dateStr: string, delta: number): string {
  const d = parseDate(dateStr);
  d.setDate(d.getDate() + delta);
  return formatDate(d);
}

export function addMonths(dateStr: string, delta: number): string {
  const d = parseDate(dateStr);
  const origDay = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + delta);
  const maxDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(origDay, maxDay));
  return formatDate(d);
}

/** Monday = 0 .. Sunday = 6 */
export function startOfWeek(dateStr: string): string {
  const d = parseDate(dateStr);
  const offset = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - offset);
  return formatDate(d);
}

export function endOfWeek(dateStr: string): string {
  return addDays(startOfWeek(dateStr), 6);
}

export function startOfMonth(dateStr: string): string {
  const d = parseDate(dateStr);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-01`;
}

export function endOfMonth(dateStr: string): string {
  const d = parseDate(dateStr);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  return formatDate(last);
}

export function buildWeekDates(anchor: string): string[] {
  const start = startOfWeek(anchor);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export interface CalendarCell {
  date: string;
  day: number;
  inMonth: boolean;
}

export function buildCalendarGrid(anchor: string): CalendarCell[] {
  const firstStr = startOfMonth(anchor);
  const firstDate = parseDate(firstStr);
  const monthIdx = firstDate.getMonth();
  const gridStart = startOfWeek(firstStr);
  return Array.from({ length: 42 }, (_, i) => {
    const dtStr = addDays(gridStart, i);
    const dt = parseDate(dtStr);
    return {
      date: dtStr,
      day: dt.getDate(),
      inMonth: dt.getMonth() === monthIdx,
    };
  });
}

export function formatReadableDate(dateStr: string, locale: 'zh-CN' | 'en-US'): string {
  const d = parseDate(dateStr);
  try {
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      weekday: 'short',
    }).format(d);
  } catch {
    return dateStr;
  }
}

export function formatMonthTitle(dateStr: string, locale: 'zh-CN' | 'en-US'): string {
  const d = parseDate(dateStr);
  try {
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'long',
    }).format(d);
  } catch {
    return dateStr.slice(0, 7);
  }
}
