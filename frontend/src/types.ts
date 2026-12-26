export type ViewMode = 'daily' | 'weekly' | 'monthly' | 'calendar';
export type LocaleCode = 'zh-CN' | 'en-US';
export type CategoryKey = 'work' | 'personal' | 'study' | 'health' | 'other';
export type PriorityKey = 'high' | 'medium' | 'low';
export type StatusFilter = 'all' | 'active' | 'completed';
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

export interface StorageInfo {
  engine: string;
  storageDir: string;
  storageFile: string;
  totalSeries: number;
  occurrenceRecords: number;
}
