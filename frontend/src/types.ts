export type LocaleCode = 'zh-CN' | 'en-US';

export type ViewMode = 'today' | 'weekly' | 'monthly' | 'calendar';

export type SubFilter = 'all' | 'active' | 'completed' | 'high' | 'recurring';

export type TodayGroupBy = 'time' | 'priority' | 'category';

export type WeeklyGroupBy = 'board' | 'list' | 'category';

export type MonthlyGroupBy = 'week' | 'date' | 'category';

export type CategoryKey = string;

export type PriorityKey = 'high' | 'medium' | 'low';

export type StatusFilter = 'all' | 'active' | 'completed';

export type RecurrenceType = 'none' | 'daily' | 'weekly' | 'monthly';

export interface CategoryItem {
  id: string;
  name: string;
  color: string;
  sortOrder?: number;
  createdAt?: number;
}

export const CATEGORY_COLOR_PRESETS: string[] = [
  '#3b82f6',
  '#6366f1',
  '#8b5cf6',
  '#ec4899',
  '#ef4444',
  '#f97316',
  '#f59e0b',
  '#10b981',
  '#14b8a6',
  '#06b6d4',
  '#0ea5e9',
  '#64748b',
];

export const DEFAULT_CATEGORIES: CategoryItem[] = [
  { id: 'work', name: '工作', color: '#3b82f6', sortOrder: 0 },
  { id: 'personal', name: '个人', color: '#8b5cf6', sortOrder: 1 },
  { id: 'study', name: '学习', color: '#06b6d4', sortOrder: 2 },
  { id: 'health', name: '健康', color: '#10b981', sortOrder: 3 },
  { id: 'other', name: '其他', color: '#94a3b8', sortOrder: 4 },
];

export interface SubtaskItem {
  id: string;
  todoId?: string;
  title: string;
  completed: boolean;
  sortOrder?: number;
}

export interface TodoOccurrence {
  occurrenceKey: string;
  todoId: string;
  date: string;
  completed: boolean;
  reminded: boolean;
  title: string;
  notes: string;
  category: CategoryKey;
  priority: PriorityKey;
  startDate: string;
  dueTime: string;
  recurrenceType: RecurrenceType;
  recurrenceInterval: number;
  recurrenceWeekdays: number[];
  recurrenceEndDate: string;
  reminderEnabled: boolean;
  reminderMinutes: number;
  color: string;
  subtasks: SubtaskItem[];
}

export interface TodoStats {
  todayTotal: number;
  todayCompleted: number;
  weekTotal: number;
  weekCompleted: number;
  monthTotal: number;
  monthCompleted: number;
  recurringCount: number;
  totalSeries: number;
}

export interface TodoFormValues {
  id?: string;
  title: string;
  notes: string;
  category: CategoryKey;
  priority: PriorityKey;
  startDate: string;
  dueTime: string;
  recurrenceType: RecurrenceType;
  recurrenceInterval: number;
  recurrenceWeekdays: number[];
  recurrenceEndDate: string;
  reminderEnabled: boolean;
  reminderMinutes: number;
  subtasks: SubtaskItem[];
}
