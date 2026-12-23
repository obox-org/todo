<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { todoApi } from './api';
import OutlookCalendar from './components/OutlookCalendar.vue';
import Sidebar from './components/Sidebar.vue';
import TaskEditorModal from './components/TaskEditorModal.vue';
import TaskListView from './components/TaskListView.vue';
import {
  addDays,
  addMonths,
  getCalendarGrid,
  getMonthRange,
  getWeekRange,
  nowTimeStr,
  parseDate,
  todayStr,
} from './dateUtils';
import type {
  CategoryId,
  PriorityLevel,
  TodoFormPayload,
  TodoOccurrence,
  TodoStats,
  ViewMode,
} from './types';

const activeView = ref<ViewMode>('calendar');
const activeCategory = ref<CategoryId | 'all'>('all');
const anchorDate = ref<string>(todayStr());
const search = ref('');
const priorityFilter = ref<PriorityLevel | 'all'>('all');
const statusFilter = ref<'all' | 'active' | 'completed'>('all');

const items = ref<TodoOccurrence[]>([]);
const errorMsg = ref('');
const stats = ref<TodoStats>({
  todayTotal: 0,
  todayCompleted: 0,
  weekTotal: 0,
  weekCompleted: 0,
  monthTotal: 0,
  monthCompleted: 0,
  recurringCount: 0,
  totalSeries: 0,
});

const editorOpen = ref(false);
const editorDefaultDate = ref(todayStr());
const editingItem = ref<TodoOccurrence | null>(null);

const calendarYear = computed(() => parseDate(anchorDate.value).getFullYear());
const calendarMonth = computed(() => parseDate(anchorDate.value).getMonth() + 1);

const activeRange = computed(() => {
  if (activeView.value === 'daily') {
    return { start: anchorDate.value, end: anchorDate.value };
  }
  if (activeView.value === 'weekly') {
    const r = getWeekRange(anchorDate.value);
    return { start: r.start, end: r.end };
  }
  if (activeView.value === 'monthly') {
    const r = getMonthRange(anchorDate.value);
    return { start: r.start, end: r.end };
  }
  const grid = getCalendarGrid(calendarYear.value, calendarMonth.value);
  return { start: grid.gridStart, end: grid.gridEnd };
});

async function refreshAll() {
  try {
    errorMsg.value = '';
    const today = todayStr();
    const week = getWeekRange(today);
    const month = getMonthRange(today);
    const [listRes, statsRes] = await Promise.all([
      todoApi.listRange({
        startDate: activeRange.value.start,
        endDate: activeRange.value.end,
        search: search.value,
        category: activeCategory.value,
        priority: priorityFilter.value,
        status: statusFilter.value,
      }),
      todoApi.stats({
        today,
        weekStart: week.start,
        weekEnd: week.end,
        monthStart: month.start,
        monthEnd: month.end,
      }),
    ]);
    items.value = listRes.items;
    stats.value = statsRes;
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : String(err);
  }
}

watch(
  [activeView, activeCategory, anchorDate, search, priorityFilter, statusFilter],
  () => {
    void refreshAll();
  },
  { immediate: true },
);

function stepPeriod(delta: number) {
  if (activeView.value === 'daily') {
    anchorDate.value = addDays(anchorDate.value, delta);
  } else if (activeView.value === 'weekly') {
    anchorDate.value = addDays(anchorDate.value, delta * 7);
  } else {
    anchorDate.value = addMonths(anchorDate.value, delta);
  }
}

function goToday() {
  anchorDate.value = todayStr();
}

function openCreate(date?: string) {
  editingItem.value = null;
  editorDefaultDate.value = date || anchorDate.value;
  editorOpen.value = true;
}

function openEdit(item: TodoOccurrence) {
  editingItem.value = item;
  editorDefaultDate.value = item.startDate;
  editorOpen.value = true;
}

async function handleSave(payload: TodoFormPayload) {
  if (payload.id) {
    await todoApi.update(payload);
  } else {
    await todoApi.create(payload);
  }
  editorOpen.value = false;
  await refreshAll();
}

async function handleQuickAdd(date: string, title: string) {
  await todoApi.create({
    title,
    notes: '',
    category: activeCategory.value === 'all' ? 'work' : activeCategory.value,
    priority: 'medium',
    startDate: date,
    dueTime: '',
    recurrenceType: 'none',
    recurrenceInterval: 1,
    recurrenceWeekdays: [],
    recurrenceEndDate: '',
    reminderEnabled: false,
    reminderMinutes: 0,
    color: '',
    subtasks: [],
  });
  await refreshAll();
}

async function handleDeleteById(id: string) {
  await todoApi.remove(id);
  editorOpen.value = false;
  await refreshAll();
}

async function handleToggle(item: TodoOccurrence) {
  await todoApi.toggleOccurrence(item.todoId, item.date, !item.completed);
  await refreshAll();
}

async function handleToggleSubtask(subtaskId: string, completed: boolean) {
  await todoApi.toggleSubtask(subtaskId, completed);
  await refreshAll();
}

async function handleAddSubtask(todoId: string, title: string) {
  await todoApi.addSubtask(todoId, title);
  await refreshAll();
}

async function handleRemind(item: TodoOccurrence, custom: boolean) {
  await todoApi.triggerReminder({
    todoId: item.todoId,
    date: item.date,
    title: item.title,
    subtitle: `${item.date}${item.dueTime ? ' ' + item.dueTime : ''} · 待办提醒`,
    body: item.notes || '点击「标记完成」可直接同步至待办数据库。',
    priority: item.priority,
    custom,
  });
}

async function handleTestReminder(payload: TodoFormPayload, custom: boolean) {
  await todoApi.triggerReminder({
    title: payload.title || '待办事项提醒预览',
    subtitle: `${payload.startDate}${payload.dueTime ? ' ' + payload.dueTime : ''} · 预览`,
    body: payload.notes || '这是来自 Todo 微应用的右下角桌面提醒。',
    priority: payload.priority,
    custom,
  });
}

let pollTimer: number | null = null;
let unsubNotif: (() => void) | null = null;

onMounted(() => {
  void todoApi.checkDueReminders(todayStr(), nowTimeStr());
  pollTimer = window.setInterval(() => {
    void todoApi.checkDueReminders(todayStr(), nowTimeStr());
  }, 30_000);

  unsubNotif = todoApi.onNotificationAction((ev) => {
    if (ev.actionId === 'complete' && ev.id.startsWith('todo-remind:')) {
      const key = ev.id.slice('todo-remind:'.length);
      const [todoId, date] = key.split('@');
      if (todoId && date) {
        void todoApi.toggleOccurrence(todoId, date, true).then(() => refreshAll());
      }
    }
  });
});

onUnmounted(() => {
  if (pollTimer !== null) window.clearInterval(pollTimer);
  unsubNotif?.();
});
</script>

<template>
  <div class="todo-shell">
    <Sidebar
      :active-view="activeView"
      :active-category="activeCategory"
      :stats="stats"
      @update:active-view="activeView = $event"
      @update:active-category="activeCategory = $event"
      @create="openCreate()"
    />

    <main class="main-area">
      <div
        v-if="errorMsg"
        style="
          padding: 8px 16px;
          background: rgba(239, 68, 68, 0.14);
          border-bottom: 1px solid rgba(239, 68, 68, 0.35);
          color: #fca5a5;
          font-size: 12px;
        "
      >
        {{ errorMsg }}
      </div>

      <OutlookCalendar
        v-if="activeView === 'calendar'"
        :year="calendarYear"
        :month="calendarMonth"
        :selected-date="anchorDate"
        :items="items"
        @prev-month="stepPeriod(-1)"
        @next-month="stepPeriod(1)"
        @today="goToday"
        @select-date="anchorDate = $event"
        @create-for-date="openCreate($event)"
        @quick-add="handleQuickAdd"
        @toggle="handleToggle"
        @edit="openEdit"
        @delete="handleDeleteById($event.todoId)"
        @remind="handleRemind"
        @toggle-subtask="handleToggleSubtask"
      />

      <TaskListView
        v-else
        :mode="activeView"
        :anchor-date="anchorDate"
        :items="items"
        :search="search"
        :priority-filter="priorityFilter"
        :status-filter="statusFilter"
        @prev="stepPeriod(-1)"
        @next="stepPeriod(1)"
        @today="goToday"
        @select-date="anchorDate = $event"
        @update:search="search = $event"
        @update:priority-filter="priorityFilter = $event"
        @update:status-filter="statusFilter = $event"
        @quick-add="handleQuickAdd"
        @create-for-date="openCreate($event)"
        @toggle="handleToggle"
        @edit="openEdit"
        @delete="handleDeleteById($event.todoId)"
        @remind="handleRemind"
        @toggle-subtask="handleToggleSubtask"
        @add-subtask="handleAddSubtask"
      />
    </main>

    <TaskEditorModal
      :open="editorOpen"
      :default-date="editorDefaultDate"
      :editing="editingItem"
      @close="editorOpen = false"
      @save="handleSave"
      @delete="handleDeleteById"
      @test-reminder="handleTestReminder"
    />
  </div>
</template>
