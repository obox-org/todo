import { WEEKDAY_SHORT, type RecurrenceType } from './types';

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function formatDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function todayStr(): string {
  return formatDate(new Date());
}

export function nowTimeStr(): string {
  const now = new Date();
  return `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
}

export function parseDate(str: string): Date {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(str: string, delta: number): string {
  const d = parseDate(str);
  d.setDate(d.getDate() + delta);
  return formatDate(d);
}

export function addMonths(str: string, delta: number): string {
  const d = parseDate(str);
  const origDay = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + delta);
  const maxDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(origDay, maxDay));
  return formatDate(d);
}

/** ISO weekday: 1=Mon .. 7=Sun */
export function getIsoWeekday(str: string): number {
  const w = parseDate(str).getDay();
  return w === 0 ? 7 : w;
}

export function getWeekRange(anchor: string): { start: string; end: string; days: string[] } {
  const wd = getIsoWeekday(anchor);
  const start = addDays(anchor, -(wd - 1));
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return { start, end: days[6], days };
}

export function getMonthRange(anchor: string): { start: string; end: string; year: number; month: number } {
  const d = parseDate(anchor);
  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  const lastDay = new Date(year, month, 0).getDate();
  return {
    year,
    month,
    start: `${year}-${pad2(month)}-01`,
    end: `${year}-${pad2(month)}-${pad2(lastDay)}`,
  };
}

/** 42-cell (6 weeks x 7 days, Mon..Sun) Outlook month grid */
export function getCalendarGrid(year: number, month: number): {
  gridStart: string;
  gridEnd: string;
  cells: Array<{ date: string; day: number; inMonth: boolean; isToday: boolean; isWeekend: boolean }>;
} {
  const first = `${year}-${pad2(month)}-01`;
  const firstWd = getIsoWeekday(first); // 1..7
  const gridStart = addDays(first, -(firstWd - 1));
  const today = todayStr();
  const cells = Array.from({ length: 42 }, (_, idx) => {
    const date = addDays(gridStart, idx);
    const d = parseDate(date);
    const wd = (idx % 7) + 1;
    return {
      date,
      day: d.getDate(),
      inMonth: d.getMonth() + 1 === month && d.getFullYear() === year,
      isToday: date === today,
      isWeekend: wd === 6 || wd === 7,
    };
  });
  return { gridStart, gridEnd: cells[41].date, cells };
}

export function formatChineseDateFull(str: string): string {
  const d = parseDate(str);
  const wd = WEEKDAY_SHORT[getIsoWeekday(str) - 1];
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 周${wd}`;
}

export function formatChineseMonthDay(str: string): string {
  const d = parseDate(str);
  const wd = WEEKDAY_SHORT[getIsoWeekday(str) - 1];
  return `${d.getMonth() + 1}月${d.getDate()}日 周${wd}`;
}

export function describeRecurrence(
  type: RecurrenceType,
  interval: number,
  weekdays: number[],
  endDate?: string,
): string {
  if (!type || type === 'none') return '';
  const n = Math.max(1, interval || 1);
  let base = '';
  if (type === 'daily') {
    base = n === 1 ? '每天' : `每 ${n} 天`;
  } else if (type === 'weekly') {
    const daysText =
      weekdays && weekdays.length > 0
        ? ' · 周' + weekdays.map((d) => WEEKDAY_SHORT[d - 1] ?? '').join('/')
        : '';
    base = (n === 1 ? '每周' : `每 ${n} 周`) + daysText;
  } else if (type === 'monthly') {
    base = n === 1 ? '每月' : `每 ${n} 个月`;
  }
  return endDate ? `${base}（至 ${endDate}）` : base;
}
