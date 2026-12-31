import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar as CalendarIcon,
  CalendarDays,
  CalendarRange,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  Sun,
  Trash2,
} from 'lucide-react';
import { CategoryModal } from './components/CategoryModal';
import { TaskCard } from './components/TaskCard';
import { TaskModal } from './components/TaskModal';
import {
  addDays,
  addMonths,
  buildCalendarGrid,
  buildWeekDates,
  endOfMonth,
  endOfWeek,
  formatMonthTitle,
  formatReadableDate,
  getNowTimeHHMM,
  startOfMonth,
  startOfWeek,
  todayStr,
} from './dateUtils';
import { invokeTodoCommand, useOboxHost } from './hooks/useOboxHost';
import { getCategoryDisplayName, getCopy } from './i18n';
import {
  CATEGORY_COLOR_PRESETS,
  DEFAULT_CATEGORIES,
  type CategoryItem,
  type CategoryKey,
  type MonthlyGroupBy,
  type PriorityKey,
  type StatusFilter,
  type SubFilter,
  type TodayGroupBy,
  type TodoFormValues,
  type TodoOccurrence,
  type TodoStats,
  type ViewMode,
  type WeeklyGroupBy,
} from './types';

const PRIORITIES: PriorityKey[] = ['high', 'medium', 'low'];

interface CategoryContextMenuState {
  category: CategoryItem;
  x: number;
  y: number;
}

function getTimeBucket(dueTime: string): 'morning' | 'afternoon' | 'evening' | 'allDay' {
  if (!dueTime || dueTime.length < 2) return 'allDay';
  const hour = Number(dueTime.slice(0, 2));
  if (!Number.isFinite(hour)) return 'allDay';
  if (hour < 12) return 'morning';
  if (hour < 18) return 'afternoon';
  return 'evening';
}

export function App() {
  const { locale } = useOboxHost();
  const t = getCopy(locale);

  // Default entry view is "今日" (today)
  const [viewMode, setViewMode] = useState<ViewMode>('today');
  const [anchorDate, setAnchorDate] = useState<string>(() => todayStr());
  const [selectedDate, setSelectedDate] = useState<string>(() => todayStr());

  // Filters & subdivisions
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CategoryKey | 'all'>('all');
  const [priorityFilter, setPriorityFilter] = useState<PriorityKey | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [subFilter, setSubFilter] = useState<SubFilter>('all');
  const [todayGroupBy, setTodayGroupBy] = useState<TodayGroupBy>('time');
  const [weeklyGroupBy, setWeeklyGroupBy] = useState<WeeklyGroupBy>('board');
  const [monthlyGroupBy, setMonthlyGroupBy] = useState<MonthlyGroupBy>('week');

  // Data
  const [categories, setCategories] = useState<CategoryItem[]>(DEFAULT_CATEGORIES);
  const [categoryUnfinishedCounts, setCategoryUnfinishedCounts] = useState<Record<string, number>>({});
  const [items, setItems] = useState<TodoOccurrence[]>([]);
  const [overdueItems, setOverdueItems] = useState<TodoOccurrence[]>([]);
  const [stats, setStats] = useState<TodoStats>({
    todayTotal: 0,
    todayCompleted: 0,
    weekTotal: 0,
    weekCompleted: 0,
    monthTotal: 0,
    monthCompleted: 0,
    recurringCount: 0,
    totalSeries: 0,
  });
  const [loading, setLoading] = useState(false);
  const [quickTitle, setQuickTitle] = useState('');

  // Modals & context menu
  const [modalOpen, setModalOpen] = useState(false);
  const [modalInitial, setModalInitial] = useState<TodoFormValues | null>(null);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [catModalInitial, setCatModalInitial] = useState<CategoryItem | null>(null);
  const [contextMenu, setContextMenu] = useState<CategoryContextMenuState | null>(null);
  const contextMenuRef = useRef<HTMLDivElement | null>(null);

  const [toast, setToast] = useState<{ text: string; tone: 'info' | 'err' } | null>(null);

  const notify = useCallback((text: string, tone: 'info' | 'err' = 'info') => {
    setToast({ text, tone });
    if (tone === 'err') {
      window.oboxUI?.message?.error?.(text);
    } else {
      window.oboxUI?.message?.success?.(text);
    }
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Dismiss category context menu on outside click / Escape / scroll / resize
  useEffect(() => {
    if (!contextMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (contextMenuRef.current && contextMenuRef.current.contains(e.target as Node)) return;
      setContextMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    const onDismiss = () => setContextMenu(null);
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onDismiss);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onDismiss);
    };
  }, [contextMenu]);

  const categoryMap = useMemo(() => {
    const map = new Map<string, CategoryItem>();
    for (const c of categories) {
      map.set(c.id, c);
    }
    return map;
  }, [categories]);

  const totalUnfinishedAcrossCategories = useMemo(
    () => Object.values(categoryUnfinishedCounts).reduce((sum, n) => sum + (Number(n) || 0), 0),
    [categoryUnfinishedCounts],
  );

  const today = todayStr();

  const activeRange = useMemo(() => {
    if (viewMode === 'today') return { startDate: selectedDate, endDate: selectedDate };
    if (viewMode === 'weekly') {
      return { startDate: startOfWeek(anchorDate), endDate: endOfWeek(anchorDate) };
    }
    if (viewMode === 'calendar') {
      const grid = buildCalendarGrid(anchorDate);
      return { startDate: grid[0].date, endDate: grid[grid.length - 1].date };
    }
    return { startDate: startOfMonth(anchorDate), endDate: endOfMonth(anchorDate) };
  }, [viewMode, anchorDate, selectedDate]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const td = todayStr();
      const [rangeRes, statsRes] = await Promise.all([
        invokeTodoCommand<{
          ok: boolean;
          items: TodoOccurrence[];
          overdueItems?: TodoOccurrence[];
          categories?: CategoryItem[];
          categoryUnfinishedCounts?: Record<string, number>;
        }>('todo.listRange', {
          startDate: activeRange.startDate,
          endDate: activeRange.endDate,
          today: td,
          includeOverdueBefore: viewMode === 'today' && selectedDate === td ? td : undefined,
          search: search.trim() || undefined,
          category: categoryFilter === 'all' ? undefined : categoryFilter,
          priority: priorityFilter === 'all' ? undefined : priorityFilter,
          status: statusFilter === 'all' ? undefined : statusFilter,
        }),
        invokeTodoCommand<TodoStats>('todo.stats', {
          today: td,
          weekStart: startOfWeek(td),
          weekEnd: endOfWeek(td),
          monthStart: startOfMonth(td),
          monthEnd: endOfMonth(td),
        }),
      ]);
      setItems(Array.isArray(rangeRes?.items) ? rangeRes.items : []);
      setOverdueItems(Array.isArray(rangeRes?.overdueItems) ? rangeRes.overdueItems : []);
      if (Array.isArray(rangeRes?.categories)) {
        setCategories(rangeRes.categories);
      }
      if (rangeRes?.categoryUnfinishedCounts && typeof rangeRes.categoryUnfinishedCounts === 'object') {
        setCategoryUnfinishedCounts(rangeRes.categoryUnfinishedCounts);
      }
      if (statsRes && typeof statsRes.todayTotal === 'number') {
        setStats(statsRes);
      }
    } catch (err) {
      notify(t.toast.loadError + (err instanceof Error ? err.message : String(err)), 'err');
    } finally {
      setLoading(false);
    }
  }, [
    activeRange,
    viewMode,
    selectedDate,
    search,
    categoryFilter,
    priorityFilter,
    statusFilter,
    notify,
    t.toast.loadError,
  ]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Poll due reminders every 60s
  useEffect(() => {
    const checkDue = () => {
      void invokeTodoCommand('todo.checkDueReminders', {
        today: todayStr(),
        nowTime: getNowTimeHHMM(),
      }).catch(() => {});
    };
    checkDue();
    const timer = window.setInterval(checkDue, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Sub-filter counts & filtered items
  const subCounts = useMemo(() => {
    let active = 0;
    let completed = 0;
    let high = 0;
    let recurring = 0;
    for (const item of items) {
      if (item.completed) completed += 1;
      else active += 1;
      if (item.priority === 'high') high += 1;
      if (item.recurrenceType !== 'none') recurring += 1;
    }
    return { all: items.length, active, completed, high, recurring };
  }, [items]);

  const filteredItems = useMemo(() => {
    switch (subFilter) {
      case 'active':
        return items.filter((i) => !i.completed);
      case 'completed':
        return items.filter((i) => i.completed);
      case 'high':
        return items.filter((i) => i.priority === 'high');
      case 'recurring':
        return items.filter((i) => i.recurrenceType !== 'none');
      default:
        return items;
    }
  }, [items, subFilter]);

  const filteredOverdue = useMemo(() => {
    if (subFilter === 'completed' || subFilter === 'recurring') return [];
    if (subFilter === 'high') return overdueItems.filter((i) => i.priority === 'high');
    return overdueItems;
  }, [overdueItems, subFilter]);

  // Task operations
  const openCreateModal = (dateOverride?: string, categoryOverride?: string) => {
    const targetDate = dateOverride || selectedDate || todayStr();
    const defaultCat =
      categoryOverride ||
      (categoryFilter !== 'all' ? categoryFilter : categories[0]?.id || 'other');
    setModalInitial({
      title: '',
      notes: '',
      category: defaultCat,
      priority: priorityFilter === 'all' ? 'medium' : priorityFilter,
      startDate: targetDate,
      dueTime: '',
      recurrenceType: 'none',
      recurrenceInterval: 1,
      recurrenceWeekdays: [],
      recurrenceEndDate: '',
      reminderEnabled: false,
      reminderMinutes: 10,
      subtasks: [],
    });
    setModalOpen(true);
  };

  const openEditModal = (item: TodoOccurrence) => {
    setModalInitial({
      id: item.todoId,
      title: item.title,
      notes: item.notes,
      category: item.category,
      priority: item.priority,
      startDate: item.startDate,
      dueTime: item.dueTime,
      recurrenceType: item.recurrenceType,
      recurrenceInterval: item.recurrenceInterval || 1,
      recurrenceWeekdays: item.recurrenceWeekdays || [],
      recurrenceEndDate: item.recurrenceEndDate || '',
      reminderEnabled: item.reminderEnabled,
      reminderMinutes: item.reminderMinutes || 10,
      subtasks: item.subtasks || [],
    });
    setModalOpen(true);
  };

  const handleQuickAdd = async () => {
    const title = quickTitle.trim();
    if (!title) return;
    setQuickTitle('');
    try {
      await invokeTodoCommand('todo.create', {
        title,
        startDate: selectedDate || todayStr(),
        category: categoryFilter === 'all' ? categories[0]?.id || 'other' : categoryFilter,
        priority: priorityFilter === 'all' ? 'medium' : priorityFilter,
      });
      notify(t.toast.created);
      await loadData();
    } catch (err) {
      notify(t.toast.actionError + (err instanceof Error ? err.message : String(err)), 'err');
    }
  };

  const handleSaveTask = async (values: TodoFormValues) => {
    if (values.id) {
      await invokeTodoCommand('todo.update', { ...values });
      notify(t.toast.updated);
    } else {
      await invokeTodoCommand('todo.create', { ...values });
      notify(t.toast.created);
    }
    await loadData();
  };

  const handleDeleteTask = async (id: string) => {
    await invokeTodoCommand('todo.delete', { id });
    notify(t.toast.deleted);
    await loadData();
  };

  const handleToggleOccurrence = async (item: TodoOccurrence) => {
    try {
      await invokeTodoCommand('todo.toggleOccurrence', {
        todoId: item.todoId,
        date: item.date,
        completed: !item.completed,
      });
      await loadData();
    } catch (err) {
      notify(t.toast.actionError + (err instanceof Error ? err.message : String(err)), 'err');
    }
  };

  const handleTriggerReminder = async (item: TodoOccurrence) => {
    try {
      await invokeTodoCommand('todo.triggerReminder', {
        todoId: item.todoId,
        date: item.date,
        title: item.title,
        subtitle: `${item.date}${item.dueTime ? ' ' + item.dueTime : ''}`,
        body: item.notes || item.title,
        priority: item.priority,
        custom: true,
      });
      notify(t.toast.reminderSent);
    } catch (err) {
      notify(t.toast.actionError + (err instanceof Error ? err.message : String(err)), 'err');
    }
  };

  const handleAddSubtask = async (todoId: string, title: string) => {
    await invokeTodoCommand('todo.addSubtask', { todoId, title });
    await loadData();
  };

  const handleToggleSubtask = async (id: string, completed: boolean) => {
    await invokeTodoCommand('todo.toggleSubtask', { id, completed });
    await loadData();
  };

  const handleDeleteSubtask = async (id: string) => {
    await invokeTodoCommand('todo.deleteSubtask', { id });
    await loadData();
  };

  // Category operations
  const openAddCategoryModal = () => {
    setCatModalInitial(null);
    setCatModalOpen(true);
  };

  const openEditCategoryModal = (cat: CategoryItem) => {
    setContextMenu(null);
    setCatModalInitial(cat);
    setCatModalOpen(true);
  };

  const handleSaveCategory = async (values: { id?: string; name: string; color: string }) => {
    if (values.id) {
      await invokeTodoCommand('todo.updateCategory', {
        id: values.id,
        name: values.name,
        color: values.color,
      });
      notify(t.toast.categoryUpdated);
    } else {
      await invokeTodoCommand('todo.createCategory', {
        name: values.name,
        color: values.color,
      });
      notify(t.toast.categoryCreated);
    }
    await loadData();
  };

  const handleQuickRecolorCategory = async (cat: CategoryItem, color: string) => {
    setContextMenu(null);
    try {
      await invokeTodoCommand('todo.updateCategory', {
        id: cat.id,
        color,
      });
      notify(t.toast.categoryUpdated);
      await loadData();
    } catch (err) {
      notify(t.toast.actionError + (err instanceof Error ? err.message : String(err)), 'err');
    }
  };

  const handleDeleteCategory = async (cat: CategoryItem): Promise<boolean> => {
    setContextMenu(null);
    const displayName = getCategoryDisplayName(cat, cat.id, locale);
    const knownUnfinished = categoryUnfinishedCounts[cat.id] ?? 0;
    if (knownUnfinished > 0) {
      notify(t.categoryActions.deleteBlocked(displayName, knownUnfinished), 'err');
      return false;
    }
    try {
      const res = await invokeTodoCommand<{
        ok: boolean;
        blocked?: boolean;
        unfinishedCount?: number;
        error?: string;
      }>('todo.deleteCategory', {
        id: cat.id,
        today: todayStr(),
      });
      if (!res?.ok) {
        if (res?.blocked) {
          notify(
            t.categoryActions.deleteBlocked(displayName, res.unfinishedCount ?? 1),
            'err',
          );
        } else {
          notify(res?.error || t.toast.actionError, 'err');
        }
        return false;
      }
      if (categoryFilter === cat.id) {
        setCategoryFilter('all');
      }
      notify(t.toast.categoryDeleted);
      await loadData();
      return true;
    } catch (err) {
      notify(t.toast.actionError + (err instanceof Error ? err.message : String(err)), 'err');
      return false;
    }
  };

  const handleCategoryContextMenu = (ev: React.MouseEvent, cat: CategoryItem) => {
    ev.preventDefault();
    ev.stopPropagation();
    const menuWidth = 216;
    const menuHeight = 228;
    const x = Math.min(ev.clientX, Math.max(8, window.innerWidth - menuWidth - 10));
    const y = Math.min(ev.clientY, Math.max(8, window.innerHeight - menuHeight - 10));
    setContextMenu({ category: cat, x, y });
  };

  // Navigation
  const switchView = (nextView: ViewMode) => {
    setViewMode(nextView);
    if (nextView === 'today') {
      const td = todayStr();
      setAnchorDate(td);
      setSelectedDate(td);
    }
  };

  const navigateStep = (delta: -1 | 1) => {
    if (viewMode === 'today') {
      const next = addDays(selectedDate, delta);
      setSelectedDate(next);
      setAnchorDate(next);
    } else if (viewMode === 'weekly') {
      const next = addDays(anchorDate, delta * 7);
      setAnchorDate(next);
      setSelectedDate(next);
    } else {
      const next = addMonths(anchorDate, delta);
      setAnchorDate(next);
      setSelectedDate(next);
    }
  };

  const jumpToday = () => {
    const td = todayStr();
    setAnchorDate(td);
    setSelectedDate(td);
  };

  // Grouping helpers
  const itemsByDate = useMemo(() => {
    const map = new Map<string, TodoOccurrence[]>();
    for (const item of filteredItems) {
      const list = map.get(item.date) ?? [];
      list.push(item);
      map.set(item.date, list);
    }
    return map;
  }, [filteredItems]);

  const groupItemsByCategory = useCallback(
    (list: TodoOccurrence[]) => {
      const groups = new Map<string, TodoOccurrence[]>();
      for (const item of list) {
        const arr = groups.get(item.category) ?? [];
        arr.push(item);
        groups.set(item.category, arr);
      }
      const ordered: Array<{ id: string; label: string; color: string; items: TodoOccurrence[] }> = [];
      for (const cat of categories) {
        const arr = groups.get(cat.id);
        if (arr && arr.length > 0) {
          ordered.push({
            id: cat.id,
            label: getCategoryDisplayName(cat, cat.id, locale),
            color: cat.color,
            items: arr,
          });
          groups.delete(cat.id);
        }
      }
      for (const [id, arr] of groups.entries()) {
        ordered.push({
          id,
          label: getCategoryDisplayName(undefined, id, locale),
          color: '#94a3b8',
          items: arr,
        });
      }
      return ordered;
    },
    [categories, locale],
  );

  // Today view subdivisions
  const activeTodayItems = useMemo(() => filteredItems.filter((i) => !i.completed), [filteredItems]);
  const completedTodayItems = useMemo(() => filteredItems.filter((i) => i.completed), [filteredItems]);

  const todayTimeSections = useMemo(() => {
    const buckets: Record<'morning' | 'afternoon' | 'evening' | 'allDay', TodoOccurrence[]> = {
      morning: [],
      afternoon: [],
      evening: [],
      allDay: [],
    };
    for (const item of activeTodayItems) {
      buckets[getTimeBucket(item.dueTime)].push(item);
    }
    return [
      { id: 'morning', label: t.timeBuckets.morning, items: buckets.morning },
      { id: 'afternoon', label: t.timeBuckets.afternoon, items: buckets.afternoon },
      { id: 'evening', label: t.timeBuckets.evening, items: buckets.evening },
      { id: 'allDay', label: t.timeBuckets.allDay, items: buckets.allDay },
    ].filter((s) => s.items.length > 0);
  }, [activeTodayItems, t.timeBuckets]);

  const todayPrioritySections = useMemo(() => {
    return PRIORITIES.map((pri) => ({
      id: pri,
      label: t.priorities[pri],
      items: activeTodayItems.filter((i) => i.priority === pri),
    })).filter((s) => s.items.length > 0);
  }, [activeTodayItems, t.priorities]);

  const todayCategorySections = useMemo(
    () => groupItemsByCategory(activeTodayItems),
    [activeTodayItems, groupItemsByCategory],
  );

  // Weekly & Monthly helpers
  const weekDates = useMemo(() => buildWeekDates(anchorDate), [anchorDate]);
  const calendarCells = useMemo(() => buildCalendarGrid(anchorDate), [anchorDate]);
  const selectedDayItems = itemsByDate.get(selectedDate) ?? [];
  const selectedDayActive = selectedDayItems.filter((i) => !i.completed);
  const selectedDayCompleted = selectedDayItems.filter((i) => i.completed);

  const monthlyWeekBlocks = useMemo(() => {
    const monthStart = startOfMonth(anchorDate);
    const monthEnd = endOfMonth(anchorDate);
    const blocks: Array<{
      index: number;
      start: string;
      end: string;
      items: TodoOccurrence[];
      doneCount: number;
    }> = [];
    let cursor = startOfWeek(monthStart);
    let idx = 1;
    while (cursor <= monthEnd && idx <= 6) {
      const wEnd = endOfWeek(cursor);
      const clampedStart = cursor < monthStart ? monthStart : cursor;
      const clampedEnd = wEnd > monthEnd ? monthEnd : wEnd;
      const wItems = filteredItems.filter((i) => i.date >= clampedStart && i.date <= clampedEnd);
      blocks.push({
        index: idx,
        start: clampedStart,
        end: clampedEnd,
        items: wItems,
        doneCount: wItems.filter((i) => i.completed).length,
      });
      cursor = addDays(cursor, 7);
      idx += 1;
    }
    return blocks;
  }, [anchorDate, filteredItems]);

  const headerTitle = useMemo(() => {
    if (viewMode === 'today') return formatReadableDate(selectedDate, locale);
    if (viewMode === 'weekly') return `${startOfWeek(anchorDate)} — ${endOfWeek(anchorDate)}`;
    return formatMonthTitle(anchorDate, locale);
  }, [viewMode, selectedDate, anchorDate, locale]);

  const pct = (done: number, total: number) => (total > 0 ? Math.round((done / total) * 100) : 0);

  const renderTaskCard = (item: TodoOccurrence, isOverdue = false) => (
    <TaskCard
      key={`${isOverdue ? 'ov-' : ''}${item.occurrenceKey}`}
      item={item}
      locale={locale}
      categoryMap={categoryMap}
      isOverdue={isOverdue}
      onToggleOccurrence={(it) => void handleToggleOccurrence(it)}
      onEdit={openEditModal}
      onTriggerReminder={(it) => void handleTriggerReminder(it)}
      onAddSubtask={handleAddSubtask}
      onToggleSubtask={handleToggleSubtask}
      onDeleteSubtask={handleDeleteSubtask}
    />
  );

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="sidebar-brand-left">
            <div className="brand-icon">
              <CheckSquare size={16} />
            </div>
            <span className="brand-title">{t.appTitle}</span>
          </div>
        </div>

        <button type="button" className="btn primary full-w" onClick={() => openCreateModal()}>
          <Plus size={14} />
          {t.newTask}
        </button>

        <nav className="nav-section">
          {(
            [
              {
                id: 'today',
                icon: Sun,
                label: t.views.today,
                badge: Math.max(0, stats.todayTotal - stats.todayCompleted),
              },
              {
                id: 'weekly',
                icon: CalendarRange,
                label: t.views.weekly,
                badge: Math.max(0, stats.weekTotal - stats.weekCompleted),
              },
              {
                id: 'monthly',
                icon: CalendarDays,
                label: t.views.monthly,
                badge: Math.max(0, stats.monthTotal - stats.monthCompleted),
              },
              { id: 'calendar', icon: CalendarIcon, label: t.views.calendar, badge: 0 },
            ] as const
          ).map(({ id, icon: Icon, label, badge }) => (
            <button
              key={id}
              type="button"
              className={`nav-item ${viewMode === id ? 'active' : ''}`}
              onClick={() => switchView(id)}
            >
              <Icon size={15} />
              <span className="nav-item-label">{label}</span>
              {badge > 0 && <span className="nav-badge mono">{badge}</span>}
            </button>
          ))}
        </nav>

        <div className="stats-card">
          <div className="sidebar-section-title">{t.stats.title}</div>
          {(
            [
              { label: t.stats.today, done: stats.todayCompleted, total: stats.todayTotal },
              { label: t.stats.week, done: stats.weekCompleted, total: stats.weekTotal },
              { label: t.stats.month, done: stats.monthCompleted, total: stats.monthTotal },
            ] as const
          ).map((row) => (
            <div key={row.label} className="stat-row">
              <div className="stat-label-line">
                <span>{row.label}</span>
                <span className="mono">
                  {row.done}/{row.total}
                </span>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{ width: `${pct(row.done, row.total)}%` }}
                />
              </div>
            </div>
          ))}
          <div className="stat-meta-row">
            <Repeat size={12} />
            <span>
              {t.stats.recurring}: <strong className="mono">{stats.recurringCount}</strong>
            </span>
          </div>
        </div>

        <div className="filter-section">
          <div className="sidebar-section-header">
            <span className="sidebar-section-title">{t.filters.allCategories}</span>
            <button
              type="button"
              className="cat-add-icon-btn"
              title={t.categoryActions.addTooltip}
              aria-label={t.categoryActions.addTooltip}
              onClick={openAddCategoryModal}
            >
              <Plus size={13} />
            </button>
          </div>
          <div className="filter-list">
            <button
              type="button"
              className={`filter-btn ${categoryFilter === 'all' ? 'active' : ''}`}
              onClick={() => setCategoryFilter('all')}
            >
              <span className="filter-btn-label">{t.filters.allCategories}</span>
              {totalUnfinishedAcrossCategories > 0 && (
                <span className="cat-count mono">{totalUnfinishedAcrossCategories}</span>
              )}
            </button>
            {categories.map((cat) => {
              const unfinished = categoryUnfinishedCounts[cat.id] ?? 0;
              const isMenuTarget = contextMenu?.category.id === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  className={`filter-btn ${categoryFilter === cat.id ? 'active' : ''} ${isMenuTarget ? 'context-open' : ''}`}
                  title={t.categoryActions.rightClickTip}
                  onClick={() => setCategoryFilter(cat.id)}
                  onContextMenu={(ev) => handleCategoryContextMenu(ev, cat)}
                >
                  <span className="cat-dot" style={{ backgroundColor: cat.color }} />
                  <span className="filter-btn-label">
                    {getCategoryDisplayName(cat, cat.id, locale)}
                  </span>
                  {unfinished > 0 && <span className="cat-count mono">{unfinished}</span>}
                </button>
              );
            })}
          </div>
        </div>

        <div className="filter-section">
          <div className="sidebar-section-title">{t.filters.priorities}</div>
          <div className="filter-segmented">
            <button
              type="button"
              className={`seg-btn ${priorityFilter === 'all' ? 'active' : ''}`}
              onClick={() => setPriorityFilter('all')}
            >
              {t.filters.all}
            </button>
            {PRIORITIES.map((pri) => (
              <button
                key={pri}
                type="button"
                className={`seg-btn ${priorityFilter === pri ? 'active' : ''}`}
                onClick={() => setPriorityFilter(pri)}
              >
                {t.priorities[pri]}
              </button>
            ))}
          </div>
        </div>

        <div className="filter-section">
          <div className="sidebar-section-title">{t.filters.status}</div>
          <div className="filter-segmented">
            {(['all', 'active', 'completed'] as StatusFilter[]).map((st) => (
              <button
                key={st}
                type="button"
                className={`seg-btn ${statusFilter === st ? 'active' : ''}`}
                onClick={() => setStatusFilter(st)}
              >
                {t.filters[st]}
              </button>
            ))}
          </div>
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="topbar-nav">
            <button type="button" className="icon-btn" onClick={() => navigateStep(-1)}>
              <ChevronLeft size={16} />
            </button>
            <button type="button" className="btn sm" onClick={jumpToday}>
              {t.toolbar.today}
            </button>
            <button type="button" className="icon-btn" onClick={() => navigateStep(1)}>
              <ChevronRight size={16} />
            </button>
            <h1 className="topbar-title">{headerTitle}</h1>
          </div>

          <div className="topbar-tools">
            <div className="search-box">
              <Search size={13} className="search-ico" />
              <input
                type="search"
                className="search-input"
                value={search}
                placeholder={t.toolbar.searchPlaceholder}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="icon-btn"
              title={t.toolbar.refresh}
              onClick={() => void loadData()}
            >
              <RefreshCw size={14} className={loading ? 'spin' : ''} />
            </button>
          </div>
        </header>

        {/* Sub-division toolbar */}
        <div className="subbar">
          <div className="subbar-tabs">
            {(
              [
                { id: 'all', label: t.subFilters.all, count: subCounts.all },
                { id: 'active', label: t.subFilters.active, count: subCounts.active },
                { id: 'completed', label: t.subFilters.completed, count: subCounts.completed },
                { id: 'high', label: t.subFilters.high, count: subCounts.high },
                { id: 'recurring', label: t.subFilters.recurring, count: subCounts.recurring },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`sub-tab ${subFilter === tab.id ? 'active' : ''}`}
                onClick={() => setSubFilter(tab.id)}
              >
                <span>{tab.label}</span>
                <span className="sub-tab-count mono">{tab.count}</span>
              </button>
            ))}
          </div>

          {viewMode === 'today' && (
            <div className="subbar-group-switch">
              {(
                [
                  { id: 'time', label: t.groupBy.time },
                  { id: 'priority', label: t.groupBy.priority },
                  { id: 'category', label: t.groupBy.category },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`seg-btn ${todayGroupBy === opt.id ? 'active' : ''}`}
                  onClick={() => setTodayGroupBy(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {viewMode === 'weekly' && (
            <div className="subbar-group-switch">
              {(
                [
                  { id: 'board', label: t.groupBy.board },
                  { id: 'list', label: t.groupBy.list },
                  { id: 'category', label: t.groupBy.category },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`seg-btn ${weeklyGroupBy === opt.id ? 'active' : ''}`}
                  onClick={() => setWeeklyGroupBy(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {viewMode === 'monthly' && (
            <div className="subbar-group-switch">
              {(
                [
                  { id: 'week', label: t.groupBy.week },
                  { id: 'date', label: t.groupBy.date },
                  { id: 'category', label: t.groupBy.category },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`seg-btn ${monthlyGroupBy === opt.id ? 'active' : ''}`}
                  onClick={() => setMonthlyGroupBy(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="quick-add-wrap">
          <div className="quick-add-bar">
            <Plus size={15} className="quick-add-ico" />
            <input
              type="text"
              className="quick-add-input"
              value={quickTitle}
              placeholder={t.toolbar.quickAddPlaceholder}
              onChange={(e) => setQuickTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleQuickAdd();
                }
              }}
            />
            <span className="quick-date mono">{selectedDate}</span>
            <button
              type="button"
              className="btn primary sm"
              disabled={!quickTitle.trim()}
              onClick={() => void handleQuickAdd()}
            >
              {t.toolbar.quickAddBtn}
            </button>
          </div>
        </div>

        <main className="content-area">
          {/* ==================== TODAY VIEW ==================== */}
          {viewMode === 'today' && (
            <div className="daily-view">
              {filteredOverdue.length > 0 && (
                <section className="task-group">
                  <div className="group-header is-overdue">
                    <span className="group-header-label">
                      <AlertCircle size={13} />
                      {t.sections.overdue}
                    </span>
                    <span className="mono">{filteredOverdue.length}</span>
                  </div>
                  <div className="task-stack">
                    {filteredOverdue.map((item) => renderTaskCard(item, true))}
                  </div>
                </section>
              )}

              {filteredItems.length === 0 && filteredOverdue.length === 0 ? (
                <div className="empty-state">
                  <span>{t.empty.today}</span>
                  <button
                    type="button"
                    className="btn primary sm"
                    onClick={() => openCreateModal(selectedDate)}
                  >
                    <Plus size={13} />
                    {t.newTask}
                  </button>
                </div>
              ) : (
                <>
                  {todayGroupBy === 'time' &&
                    todayTimeSections.map((sec) => (
                      <section key={sec.id} className="task-group">
                        <div className="group-header">
                          <span>{sec.label}</span>
                          <span className="mono">{sec.items.length}</span>
                        </div>
                        <div className="task-stack">
                          {sec.items.map((item) => renderTaskCard(item))}
                        </div>
                      </section>
                    ))}

                  {todayGroupBy === 'priority' &&
                    todayPrioritySections.map((sec) => (
                      <section key={sec.id} className="task-group">
                        <div className="group-header">
                          <span>{sec.label}</span>
                          <span className="mono">{sec.items.length}</span>
                        </div>
                        <div className="task-stack">
                          {sec.items.map((item) => renderTaskCard(item))}
                        </div>
                      </section>
                    ))}

                  {todayGroupBy === 'category' &&
                    todayCategorySections.map((sec) => (
                      <section key={sec.id} className="task-group">
                        <div className="group-header">
                          <span className="group-header-label">
                            <span className="cat-dot" style={{ backgroundColor: sec.color }} />
                            {sec.label}
                          </span>
                          <span className="mono">{sec.items.length}</span>
                        </div>
                        <div className="task-stack">
                          {sec.items.map((item) => renderTaskCard(item))}
                        </div>
                      </section>
                    ))}

                  {completedTodayItems.length > 0 && (
                    <section className="task-group">
                      <div className="group-header">
                        <span>{t.sections.completed}</span>
                        <span className="mono">{completedTodayItems.length}</span>
                      </div>
                      <div className="task-stack">
                        {completedTodayItems.map((item) => renderTaskCard(item))}
                      </div>
                    </section>
                  )}
                </>
              )}
            </div>
          )}

          {/* ==================== WEEKLY VIEW ==================== */}
          {viewMode === 'weekly' && weeklyGroupBy === 'board' && (
            <div className="weekly-grid">
              {weekDates.map((d, idx) => {
                const dayList = itemsByDate.get(d) ?? [];
                const isToday = d === today;
                const isSel = d === selectedDate;
                return (
                  <div
                    key={d}
                    className={`week-col ${isToday ? 'is-today' : ''} ${isSel ? 'is-selected' : ''}`}
                    onClick={() => setSelectedDate(d)}
                  >
                    <div className="week-col-head">
                      <div>
                        <div className="week-day-name">{t.weekdaysShort[idx]}</div>
                        <div className="week-day-date mono">{d.slice(5)}</div>
                      </div>
                      <button
                        type="button"
                        className="icon-btn sm"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setSelectedDate(d);
                          openCreateModal(d);
                        }}
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                    <div className="week-col-body">
                      {dayList.map((item) => {
                        const catColor = categoryMap.get(item.category)?.color || '#94a3b8';
                        return (
                          <div
                            key={item.occurrenceKey}
                            className={`mini-task ${item.completed ? 'done' : ''}`}
                            onClick={(ev) => {
                              ev.stopPropagation();
                              openEditModal(item);
                            }}
                          >
                            <button
                              type="button"
                              className={`sub-check ${item.completed ? 'checked' : ''}`}
                              onClick={(ev) => {
                                ev.stopPropagation();
                                void handleToggleOccurrence(item);
                              }}
                            >
                              {item.completed && <Check size={10} strokeWidth={2.5} />}
                            </button>
                            <div className="mini-task-text">
                              <div className="mini-task-title-row">
                                <span
                                  className="cat-dot"
                                  style={{ backgroundColor: catColor }}
                                />
                                <span className="mini-task-title">{item.title}</span>
                              </div>
                              {item.dueTime && (
                                <div className="mini-task-time mono">{item.dueTime}</div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {viewMode === 'weekly' && weeklyGroupBy === 'list' && (
            <div className="monthly-view">
              {filteredItems.length === 0 ? (
                <div className="empty-state">{t.empty.weekly}</div>
              ) : (
                weekDates
                  .filter((d) => (itemsByDate.get(d)?.length ?? 0) > 0)
                  .map((dateStr) => {
                    const dayList = itemsByDate.get(dateStr) ?? [];
                    return (
                      <section key={dateStr} className="agenda-day">
                        <div className="agenda-day-head">
                          <button
                            type="button"
                            className={`agenda-date-btn ${dateStr === today ? 'is-today' : ''}`}
                            onClick={() => {
                              setSelectedDate(dateStr);
                              setAnchorDate(dateStr);
                              setViewMode('today');
                            }}
                          >
                            {formatReadableDate(dateStr, locale)}
                          </button>
                          <span className="mono muted">
                            {dayList.filter((i) => i.completed).length}/{dayList.length}
                          </span>
                        </div>
                        <div className="task-stack">
                          {dayList.map((item) => renderTaskCard(item))}
                        </div>
                      </section>
                    );
                  })
              )}
            </div>
          )}

          {viewMode === 'weekly' && weeklyGroupBy === 'category' && (
            <div className="monthly-view">
              {filteredItems.length === 0 ? (
                <div className="empty-state">{t.empty.weekly}</div>
              ) : (
                groupItemsByCategory(filteredItems).map((sec) => (
                  <section key={sec.id} className="agenda-day">
                    <div className="agenda-day-head">
                      <span className="group-header-label">
                        <span className="cat-dot" style={{ backgroundColor: sec.color }} />
                        <strong>{sec.label}</strong>
                      </span>
                      <span className="mono muted">
                        {sec.items.filter((i) => i.completed).length}/{sec.items.length}
                      </span>
                    </div>
                    <div className="task-stack">
                      {sec.items.map((item) => renderTaskCard(item))}
                    </div>
                  </section>
                ))
              )}
            </div>
          )}

          {/* ==================== MONTHLY VIEW ==================== */}
          {viewMode === 'monthly' && monthlyGroupBy === 'week' && (
            <div className="monthly-view">
              {filteredItems.length === 0 ? (
                <div className="empty-state">{t.empty.monthly}</div>
              ) : (
                monthlyWeekBlocks
                  .filter((b) => b.items.length > 0)
                  .map((block) => (
                    <section key={block.index} className="month-week-block">
                      <div className="month-week-head">
                        <div className="month-week-title-row">
                          <span className="month-week-label">{t.weekLabel(block.index)}</span>
                          <span className="month-week-range mono">
                            {block.start.slice(5)} ~ {block.end.slice(5)}
                          </span>
                        </div>
                        <div className="month-week-progress">
                          <span className="mono muted">
                            {block.doneCount}/{block.items.length}
                          </span>
                          <div className="progress-track mini">
                            <div
                              className="progress-fill"
                              style={{ width: `${pct(block.doneCount, block.items.length)}%` }}
                            />
                          </div>
                        </div>
                      </div>
                      <div className="task-stack">
                        {block.items.map((item) => renderTaskCard(item))}
                      </div>
                    </section>
                  ))
              )}
            </div>
          )}

          {viewMode === 'monthly' && monthlyGroupBy === 'date' && (
            <div className="monthly-view">
              {itemsByDate.size === 0 ? (
                <div className="empty-state">{t.empty.monthly}</div>
              ) : (
                Array.from(itemsByDate.entries()).map(([dateStr, dayList]) => (
                  <section key={dateStr} className="agenda-day">
                    <div className="agenda-day-head">
                      <button
                        type="button"
                        className={`agenda-date-btn ${dateStr === today ? 'is-today' : ''}`}
                        onClick={() => {
                          setSelectedDate(dateStr);
                          setAnchorDate(dateStr);
                          setViewMode('today');
                        }}
                      >
                        {formatReadableDate(dateStr, locale)}
                      </button>
                      <span className="mono muted">
                        {dayList.filter((i) => i.completed).length}/{dayList.length}
                      </span>
                    </div>
                    <div className="task-stack">
                      {dayList.map((item) => renderTaskCard(item))}
                    </div>
                  </section>
                ))
              )}
            </div>
          )}

          {viewMode === 'monthly' && monthlyGroupBy === 'category' && (
            <div className="monthly-view">
              {filteredItems.length === 0 ? (
                <div className="empty-state">{t.empty.monthly}</div>
              ) : (
                groupItemsByCategory(filteredItems).map((sec) => (
                  <section key={sec.id} className="agenda-day">
                    <div className="agenda-day-head">
                      <span className="group-header-label">
                        <span className="cat-dot" style={{ backgroundColor: sec.color }} />
                        <strong>{sec.label}</strong>
                      </span>
                      <span className="mono muted">
                        {sec.items.filter((i) => i.completed).length}/{sec.items.length}
                      </span>
                    </div>
                    <div className="task-stack">
                      {sec.items.map((item) => renderTaskCard(item))}
                    </div>
                  </section>
                ))
              )}
            </div>
          )}

          {/* ==================== CALENDAR VIEW ==================== */}
          {viewMode === 'calendar' && (
            <div className="calendar-layout">
              <div className="calendar-board">
                <div className="calendar-weekdays">
                  {t.weekdaysShort.map((wd) => (
                    <div key={wd} className="cal-wd-cell">
                      {wd}
                    </div>
                  ))}
                </div>
                <div className="calendar-grid">
                  {calendarCells.map((cell) => {
                    const dayList = itemsByDate.get(cell.date) ?? [];
                    const isToday = cell.date === today;
                    const isSelected = cell.date === selectedDate;
                    return (
                      <div
                        key={cell.date}
                        className={`cal-cell ${cell.inMonth ? '' : 'out-month'} ${isToday ? 'is-today' : ''} ${isSelected ? 'is-selected' : ''}`}
                        onClick={() => setSelectedDate(cell.date)}
                      >
                        <div className="cal-cell-head">
                          <span className={`cal-day-num mono ${isToday ? 'today-mark' : ''}`}>
                            {cell.day}
                          </span>
                          <button
                            type="button"
                            className="cal-add-btn"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              setSelectedDate(cell.date);
                              openCreateModal(cell.date);
                            }}
                          >
                            <Plus size={11} />
                          </button>
                        </div>
                        <div className="cal-events">
                          {dayList.slice(0, 3).map((evItem) => {
                            const catColor =
                              categoryMap.get(evItem.category)?.color || '#94a3b8';
                            return (
                              <div
                                key={evItem.occurrenceKey}
                                className={`cal-event ${evItem.completed ? 'done' : ''}`}
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  openEditModal(evItem);
                                }}
                              >
                                <span
                                  className="cat-dot"
                                  style={{ backgroundColor: catColor }}
                                />
                                <span className="cal-event-text">
                                  {evItem.dueTime && (
                                    <span className="mono">{evItem.dueTime} </span>
                                  )}
                                  {evItem.title}
                                </span>
                              </div>
                            );
                          })}
                          {dayList.length > 3 && (
                            <div className="cal-more mono">+{dayList.length - 3}</div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <aside className="day-inspector">
                <div className="inspector-head">
                  <div>
                    <div className="inspector-date">
                      {formatReadableDate(selectedDate, locale)}
                    </div>
                    <div className="inspector-count mono">
                      {selectedDayCompleted.length}/{selectedDayItems.length}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn primary sm"
                    onClick={() => openCreateModal(selectedDate)}
                  >
                    <Plus size={12} />
                  </button>
                </div>
                <div className="inspector-list">
                  {selectedDayItems.length === 0 ? (
                    <div className="inspector-empty">
                      <span>{t.empty.dayPanel}</span>
                      <button
                        type="button"
                        className="btn sm"
                        onClick={() => openCreateModal(selectedDate)}
                      >
                        <Plus size={12} />
                        {t.toolbar.quickAddBtn}
                      </button>
                    </div>
                  ) : (
                    <>
                      {selectedDayActive.length > 0 && (
                        <div className="inspector-section">
                          <div className="inspector-section-title">
                            <span>{t.sections.active}</span>
                            <span className="mono">{selectedDayActive.length}</span>
                          </div>
                          {selectedDayActive.map((item) => renderTaskCard(item))}
                        </div>
                      )}
                      {selectedDayCompleted.length > 0 && (
                        <div className="inspector-section">
                          <div className="inspector-section-title">
                            <span>{t.sections.completed}</span>
                            <span className="mono">{selectedDayCompleted.length}</span>
                          </div>
                          {selectedDayCompleted.map((item) => renderTaskCard(item))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </aside>
            </div>
          )}
        </main>
      </div>

      {/* Right-click Category Context Menu */}
      {contextMenu && (
        <div
          ref={contextMenuRef}
          className="context-menu"
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
        >
          <div className="context-menu-head">
            <span
              className="cat-dot"
              style={{ backgroundColor: contextMenu.category.color }}
            />
            <span className="context-menu-title">
              {getCategoryDisplayName(contextMenu.category, contextMenu.category.id, locale)}
            </span>
          </div>

          <button
            type="button"
            className="context-menu-item"
            onClick={() => openEditCategoryModal(contextMenu.category)}
          >
            <Pencil size={13} />
            <span>{t.categoryActions.edit}</span>
          </button>

          <button
            type="button"
            className="context-menu-item"
            onClick={() => {
              const catId = contextMenu.category.id;
              setContextMenu(null);
              openCreateModal(selectedDate, catId);
            }}
          >
            <Plus size={13} />
            <span>{t.categoryActions.newTaskIn}</span>
          </button>

          <div className="context-menu-divider" />

          <div className="context-color-section">
            <div className="context-color-label">{t.categoryActions.quickColor}</div>
            <div className="context-color-row">
              {CATEGORY_COLOR_PRESETS.slice(0, 8).map((hex) => {
                const isCurrent =
                  contextMenu.category.color.toLowerCase() === hex.toLowerCase();
                return (
                  <button
                    key={hex}
                    type="button"
                    className={`context-color-dot ${isCurrent ? 'active' : ''}`}
                    style={{ backgroundColor: hex }}
                    title={hex}
                    onClick={() => void handleQuickRecolorCategory(contextMenu.category, hex)}
                  />
                );
              })}
            </div>
          </div>

          <div className="context-menu-divider" />

          {(() => {
            const unfinished = categoryUnfinishedCounts[contextMenu.category.id] ?? 0;
            return (
              <button
                type="button"
                className={`context-menu-item danger ${unfinished > 0 ? 'blocked-hint' : ''}`}
                onClick={() => void handleDeleteCategory(contextMenu.category)}
              >
                <Trash2 size={13} />
                <span className="context-menu-item-text">{t.categoryActions.delete}</span>
                {unfinished > 0 && (
                  <span className="context-menu-badge mono">{unfinished}</span>
                )}
              </button>
            );
          })()}
        </div>
      )}

      <TaskModal
        open={modalOpen}
        locale={locale}
        categories={categories}
        initial={modalInitial}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveTask}
        onDelete={handleDeleteTask}
      />

      <CategoryModal
        open={catModalOpen}
        locale={locale}
        initial={catModalInitial}
        unfinishedCount={
          catModalInitial ? (categoryUnfinishedCounts[catModalInitial.id] ?? 0) : 0
        }
        onClose={() => setCatModalOpen(false)}
        onSave={handleSaveCategory}
        onDelete={handleDeleteCategory}
      />

      {toast && <div className={`toast-banner ${toast.tone}`}>{toast.text}</div>}
    </div>
  );
}
