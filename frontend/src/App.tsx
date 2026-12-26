import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  CalendarDays,
  CalendarRange,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  ListTodo,
  Plus,
  RefreshCw,
  Repeat,
  Search,
} from 'lucide-react';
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
import { getCopy } from './i18n';
import type {
  CategoryKey,
  PriorityKey,
  StatusFilter,
  TodoFormValues,
  TodoOccurrence,
  TodoStats,
  ViewMode,
} from './types';

const CATEGORY_COLORS: Record<CategoryKey, string> = {
  work: '#3b82f6',
  personal: '#8b5cf6',
  study: '#06b6d4',
  health: '#10b981',
  other: '#94a3b8',
};

const CATEGORIES: CategoryKey[] = ['work', 'personal', 'study', 'health', 'other'];
const PRIORITIES: PriorityKey[] = ['high', 'medium', 'low'];

export function App() {
  const { locale } = useOboxHost();
  const t = getCopy(locale);

  const [viewMode, setViewMode] = useState<ViewMode>('daily');
  const [anchorDate, setAnchorDate] = useState<string>(() => todayStr());
  const [selectedDate, setSelectedDate] = useState<string>(() => todayStr());
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CategoryKey | 'all'>('all');
  const [priorityFilter, setPriorityFilter] = useState<PriorityKey | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [items, setItems] = useState<TodoOccurrence[]>([]);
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

  const [modalOpen, setModalOpen] = useState(false);
  const [modalInitial, setModalInitial] = useState<TodoFormValues | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: 'info' | 'err' } | null>(null);

  const notify = useCallback((text: string, tone: 'info' | 'err' = 'info') => {
    setToast({ text, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const activeRange = useMemo(() => {
    if (viewMode === 'daily') return { startDate: selectedDate, endDate: selectedDate };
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
      const today = todayStr();
      const [rangeRes, statsRes] = await Promise.all([
        invokeTodoCommand<{ ok: boolean; items: TodoOccurrence[] }>('todo.listRange', {
          startDate: activeRange.startDate,
          endDate: activeRange.endDate,
          search: search.trim() || undefined,
          category: categoryFilter === 'all' ? undefined : categoryFilter,
          priority: priorityFilter === 'all' ? undefined : priorityFilter,
          status: statusFilter === 'all' ? undefined : statusFilter,
        }),
        invokeTodoCommand<TodoStats>('todo.stats', {
          today,
          weekStart: startOfWeek(today),
          weekEnd: endOfWeek(today),
          monthStart: startOfMonth(today),
          monthEnd: endOfMonth(today),
        }),
      ]);
      setItems(Array.isArray(rangeRes?.items) ? rangeRes.items : []);
      if (statsRes && typeof statsRes.todayTotal === 'number') {
        setStats(statsRes);
      }
    } catch (err) {
      notify(t.toast.loadError + (err instanceof Error ? err.message : String(err)), 'err');
    } finally {
      setLoading(false);
    }
  }, [activeRange, search, categoryFilter, priorityFilter, statusFilter, notify, t.toast.loadError]);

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

  const openCreateModal = (dateOverride?: string) => {
    const targetDate = dateOverride || selectedDate || todayStr();
    setModalInitial({
      title: '',
      notes: '',
      category: categoryFilter === 'all' ? 'work' : categoryFilter,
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
        category: categoryFilter === 'all' ? 'work' : categoryFilter,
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

  const navigateStep = (delta: -1 | 1) => {
    if (viewMode === 'daily') {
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

  const itemsByDate = useMemo(() => {
    const map = new Map<string, TodoOccurrence[]>();
    for (const item of items) {
      const list = map.get(item.date) ?? [];
      list.push(item);
      map.set(item.date, list);
    }
    return map;
  }, [items]);

  const headerTitle = useMemo(() => {
    if (viewMode === 'daily') return formatReadableDate(selectedDate, locale);
    if (viewMode === 'weekly') return `${startOfWeek(anchorDate)} — ${endOfWeek(anchorDate)}`;
    return formatMonthTitle(anchorDate, locale);
  }, [viewMode, selectedDate, anchorDate, locale]);

  const pct = (done: number, total: number) => (total > 0 ? Math.round((done / total) * 100) : 0);
  const today = todayStr();

  const activeDailyItems = items.filter((i) => !i.completed);
  const completedDailyItems = items.filter((i) => i.completed);
  const weekDates = useMemo(() => buildWeekDates(anchorDate), [anchorDate]);
  const calendarCells = useMemo(() => buildCalendarGrid(anchorDate), [anchorDate]);
  const selectedDayItems = itemsByDate.get(selectedDate) ?? [];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="brand-icon">
            <CheckSquare size={16} />
          </div>
          <span className="brand-title">{t.appTitle}</span>
        </div>

        <button type="button" className="btn primary full-w" onClick={() => openCreateModal()}>
          <Plus size={14} />
          {t.newTask}
        </button>

        <nav className="nav-section">
          {(
            [
              { id: 'daily', icon: ListTodo, label: t.views.daily },
              { id: 'weekly', icon: CalendarRange, label: t.views.weekly },
              { id: 'monthly', icon: CalendarDays, label: t.views.monthly },
              { id: 'calendar', icon: CalendarIcon, label: t.views.calendar },
            ] as const
          ).map(({ id, icon: Icon, label }) => (
            <button
              key={id}
              type="button"
              className={`nav-item ${viewMode === id ? 'active' : ''}`}
              onClick={() => setViewMode(id)}
            >
              <Icon size={15} />
              <span>{label}</span>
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
          <div className="sidebar-section-title">{t.filters.categories}</div>
          <div className="filter-list">
            <button
              type="button"
              className={`filter-btn ${categoryFilter === 'all' ? 'active' : ''}`}
              onClick={() => setCategoryFilter('all')}
            >
              {t.filters.all}
            </button>
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`filter-btn ${categoryFilter === cat ? 'active' : ''}`}
                onClick={() => setCategoryFilter(cat)}
              >
                <span className="cat-dot" style={{ backgroundColor: CATEGORY_COLORS[cat] }} />
                {t.categories[cat]}
              </button>
            ))}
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
          {viewMode === 'daily' && (
            <div className="daily-view">
              {items.length === 0 ? (
                <div className="empty-state"><span>{t.empty.daily}</span><button type="button" className="btn primary sm" onClick={() => openCreateModal(selectedDate)}><Plus size={13} />{t.toolbar.quickAddBtn}</button></div>
              ) : (
                <>
                  {activeDailyItems.length > 0 && (
                    <section className="task-group">
                      <div className="group-header">
                        <span>{t.sections.active}</span>
                        <span className="mono">{activeDailyItems.length}</span>
                      </div>
                      <div className="task-stack">
                        {activeDailyItems.map((item) => (
                          <TaskCard
                            key={item.occurrenceKey}
                            item={item}
                            locale={locale}
                            onToggleOccurrence={(it) => void handleToggleOccurrence(it)}
                            onEdit={openEditModal}
                            onTriggerReminder={(it) => void handleTriggerReminder(it)}
                            onAddSubtask={handleAddSubtask}
                            onToggleSubtask={handleToggleSubtask}
                            onDeleteSubtask={handleDeleteSubtask}
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {completedDailyItems.length > 0 && (
                    <section className="task-group">
                      <div className="group-header">
                        <span>{t.sections.completed}</span>
                        <span className="mono">{completedDailyItems.length}</span>
                      </div>
                      <div className="task-stack">
                        {completedDailyItems.map((item) => (
                          <TaskCard
                            key={item.occurrenceKey}
                            item={item}
                            locale={locale}
                            onToggleOccurrence={(it) => void handleToggleOccurrence(it)}
                            onEdit={openEditModal}
                            onTriggerReminder={(it) => void handleTriggerReminder(it)}
                            onAddSubtask={handleAddSubtask}
                            onToggleSubtask={handleToggleSubtask}
                            onDeleteSubtask={handleDeleteSubtask}
                          />
                        ))}
                      </div>
                    </section>
                  )}
                </>
              )}
            </div>
          )}

          {viewMode === 'weekly' && (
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
                      {dayList.map((item) => (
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
                                style={{ backgroundColor: CATEGORY_COLORS[item.category] }}
                              />
                              <span className="mini-task-title">{item.title}</span>
                            </div>
                            {item.dueTime && <div className="mini-task-time mono">{item.dueTime}</div>}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {viewMode === 'monthly' && (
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
                          setViewMode('daily');
                        }}
                      >
                        {formatReadableDate(dateStr, locale)}
                      </button>
                      <span className="mono muted">
                        {dayList.filter((i) => i.completed).length}/{dayList.length}
                      </span>
                    </div>
                    <div className="task-stack">
                      {dayList.map((item) => (
                        <TaskCard
                          key={item.occurrenceKey}
                          item={item}
                          locale={locale}
                          onToggleOccurrence={(it) => void handleToggleOccurrence(it)}
                          onEdit={openEditModal}
                          onTriggerReminder={(it) => void handleTriggerReminder(it)}
                          onAddSubtask={handleAddSubtask}
                          onToggleSubtask={handleToggleSubtask}
                          onDeleteSubtask={handleDeleteSubtask}
                        />
                      ))}
                    </div>
                  </section>
                ))
              )}
            </div>
          )}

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
                          {dayList.slice(0, 3).map((evItem) => (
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
                                style={{ backgroundColor: CATEGORY_COLORS[evItem.category] }}
                              />
                              <span className="cal-event-text">
                                {evItem.dueTime && <span className="mono">{evItem.dueTime} </span>}
                                {evItem.title}
                              </span>
                            </div>
                          ))}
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
                    <div className="inspector-date">{formatReadableDate(selectedDate, locale)}</div>
                    <div className="inspector-count mono">
                      {selectedDayItems.filter((i) => i.completed).length}/{selectedDayItems.length}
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
                    <div className="inspector-empty"><span>{t.empty.dayPanel}</span><button type="button" className="btn sm" onClick={() => openCreateModal(selectedDate)}><Plus size={12} />{t.toolbar.quickAddBtn}</button></div>
                  ) : (
                    selectedDayItems.map((item) => (
                      <TaskCard
                        key={item.occurrenceKey}
                        item={item}
                        locale={locale}
                        onToggleOccurrence={(it) => void handleToggleOccurrence(it)}
                        onEdit={openEditModal}
                        onTriggerReminder={(it) => void handleTriggerReminder(it)}
                        onAddSubtask={handleAddSubtask}
                        onToggleSubtask={handleToggleSubtask}
                        onDeleteSubtask={handleDeleteSubtask}
                      />
                    ))
                  )}
                </div>
              </aside>
            </div>
          )}
        </main>
      </div>

      <TaskModal
        open={modalOpen}
        locale={locale}
        initial={modalInitial}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveTask}
        onDelete={handleDeleteTask}
      />

      {toast && <div className={`toast-banner ${toast.tone}`}>{toast.text}</div>}
    </div>
  );
}
