export type ViewMode = 'daily' | 'weekly' | 'monthly' | 'calendar';
export type CategoryId = 'work' | 'personal' | 'study' | 'health' | 'other';
export type PriorityLevel = 'high' | 'medium' | 'low';
export type RecurrenceType = 'none' | 'daily' | 'weekly' | 'monthly';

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
  date: string; // YYYY-MM-DD
  completed: boolean;
  reminded: boolean;
  title: string;
  notes: string;
  category: CategoryId;
  priority: PriorityLevel;
  startDate: string;
  dueTime: string;
  recurrenceType: RecurrenceType;
  recurrenceInterval: number;
  recurrenceWeekdays: number[]; // 1=Mon..7=Sun
  recurrenceEndDate: string;
  reminderEnabled: boolean;
  reminderMinutes: number;
  color: string;
  subtasks: SubtaskItem[];
}

export interface TodoFormPayload {
  id?: string;
  title: string;
  notes: string;
  category: CategoryId;
  priority: PriorityLevel;
  startDate: string;
  dueTime: string;
  recurrenceType: RecurrenceType;
  recurrenceInterval: number;
  recurrenceWeekdays: number[];
  recurrenceEndDate: string;
  reminderEnabled: boolean;
  reminderMinutes: number;
  color: string;
  subtasks: Array<{ id?: string; title: string; completed: boolean }>;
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

export const CATEGORIES: Array<{ id: CategoryId; label: string; color: string }> = [
  { id: 'work', label: '工作', color: '#2563eb' },
  { id: 'personal', label: '个人', color: '#8b5cf6' },
  { id: 'study', label: '学习', color: '#0891b2' },
  { id: 'health', label: '健康', color: '#16a34a' },
  { id: 'other', label: '其他', color: '#d97706' },
];

export const CATEGORY_MAP: Record<CategoryId, { label: string; color: string }> = {
  work: { label: '工作', color: '#2563eb' },
  personal: { label: '个人', color: '#8b5cf6' },
  study: { label: '学习', color: '#0891b2' },
  health: { label: '健康', color: '#16a34a' },
  other: { label: '其他', color: '#d97706' },
};

export const PRIORITY_MAP: Record<PriorityLevel, { label: string; color: string }> = {
  high: { label: '高优先级', color: '#ef4444' },
  medium: { label: '中优先级', color: '#3b82f6' },
  low: { label: '低优先级', color: '#10b981' },
};

export const WEEKDAY_SHORT = ['一', '二', '三', '四', '五', '六', '日'];
