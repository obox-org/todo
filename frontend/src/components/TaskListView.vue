<script setup lang="ts">
import {
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Plus,
  Repeat,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-vue-next';
import { computed, ref } from 'vue';
import {
  describeRecurrence,
  formatChineseDateFull,
  formatChineseMonthDay,
  getIsoWeekday,
  getWeekRange,
  parseDate,
  todayStr,
} from '../dateUtils';
import {
  CATEGORY_MAP,
  PRIORITY_MAP,
  WEEKDAY_SHORT,
  type PriorityLevel,
  type TodoOccurrence,
  type ViewMode,
} from '../types';

const props = defineProps<{
  mode: Exclude<ViewMode, 'calendar'>;
  anchorDate: string;
  items: TodoOccurrence[];
  search: string;
  priorityFilter: PriorityLevel | 'all';
  statusFilter: 'all' | 'active' | 'completed';
}>();

const emit = defineEmits<{
  (e: 'prev'): void;
  (e: 'next'): void;
  (e: 'today'): void;
  (e: 'select-date', date: string): void;
  (e: 'update:search', v: string): void;
  (e: 'update:priorityFilter', v: PriorityLevel | 'all'): void;
  (e: 'update:statusFilter', v: 'all' | 'active' | 'completed'): void;
  (e: 'quick-add', date: string, title: string): void;
  (e: 'create-for-date', date: string): void;
  (e: 'toggle', item: TodoOccurrence): void;
  (e: 'edit', item: TodoOccurrence): void;
  (e: 'delete', item: TodoOccurrence): void;
  (e: 'remind', item: TodoOccurrence, custom: boolean): void;
  (e: 'toggle-subtask', subtaskId: string, completed: boolean): void;
  (e: 'add-subtask', todoId: string, title: string): void;
}>();

const quickTitle = ref('');
const newSubtaskDraft = ref<Record<string, string>>({});
const expandedNotes = ref<Record<string, boolean>>({});
const today = todayStr();

const headerTitle = computed(() => {
  if (props.mode === 'daily') return formatChineseDateFull(props.anchorDate);
  if (props.mode === 'weekly') {
    const { start, end } = getWeekRange(props.anchorDate);
    return `每周计划 · ${start.slice(5)} 至 ${end.slice(5)}`;
  }
  const d = parseDate(props.anchorDate);
  return `每月计划 · ${d.getFullYear()}年${d.getMonth() + 1}月`;
});

const weekDays = computed(() => {
  const { days } = getWeekRange(props.anchorDate);
  const byDate = new Map<string, TodoOccurrence[]>();
  for (const item of props.items) {
    const arr = byDate.get(item.date);
    if (arr) arr.push(item);
    else byDate.set(item.date, [item]);
  }
  return days.map((date) => {
    const list = byDate.get(date) ?? [];
    const done = list.filter((i) => i.completed).length;
    return {
      date,
      weekday: WEEKDAY_SHORT[getIsoWeekday(date) - 1],
      dayNum: Number(date.slice(8, 10)),
      total: list.length,
      done,
      isToday: date === today,
    };
  });
});

const groupedByDate = computed(() => {
  const groups: Array<{ date: string; label: string; items: TodoOccurrence[] }> = [];
  const map = new Map<string, TodoOccurrence[]>();
  for (const item of props.items) {
    const arr = map.get(item.date);
    if (arr) arr.push(item);
    else map.set(item.date, [item]);
  }
  for (const [date, list] of map.entries()) {
    groups.push({
      date,
      label: date === today ? `${formatChineseMonthDay(date)} · 今天` : formatChineseMonthDay(date),
      items: list,
    });
  }
  return groups;
});

const totalCount = computed(() => props.items.length);
const doneCount = computed(() => props.items.filter((i) => i.completed).length);

function eventColor(item: TodoOccurrence): string {
  return item.color || CATEGORY_MAP[item.category]?.color || '#2563eb';
}

function submitQuickAdd() {
  const title = quickTitle.value.trim();
  if (!title) return;
  emit('quick-add', props.anchorDate, title);
  quickTitle.value = '';
}

function submitInlineSubtask(todoId: string) {
  const title = (newSubtaskDraft.value[todoId] || '').trim();
  if (!title) return;
  emit('add-subtask', todoId, title);
  newSubtaskDraft.value[todoId] = '';
}
</script>

<template>
  <div style="display: flex; flex-direction: column; flex: 1; min-height: 0; overflow: hidden">
    <header class="view-header">
      <div class="header-left">
        <button type="button" class="btn-secondary" @click="emit('today')">今天</button>
        <div style="display: inline-flex; align-items: center; gap: 2px">
          <button type="button" class="icon-btn" title="上一周期" @click="emit('prev')">
            <ChevronLeft :size="16" />
          </button>
          <button type="button" class="icon-btn" title="下一周期" @click="emit('next')">
            <ChevronRight :size="16" />
          </button>
        </div>
        <h2 class="header-title" style="margin: 0">{{ headerTitle }}</h2>
        <span class="mono" style="font-size: 11.5px; color: var(--wb-text-muted)">
          {{ doneCount }}/{{ totalCount }} 已完成
        </span>
      </div>

      <div class="header-right">
        <div style="position: relative; display: flex; align-items: center">
          <Search
            :size="13"
            style="position: absolute; left: 9px; color: var(--wb-text-muted); pointer-events: none"
          />
          <input
            :value="search"
            type="text"
            class="field-input"
            style="padding-left: 28px; width: 170px"
            placeholder="搜索待办或备注..."
            @input="emit('update:search', ($event.target as HTMLInputElement).value)"
          />
        </div>

        <select
          :value="statusFilter"
          class="field-select"
          @change="
            emit(
              'update:statusFilter',
              ($event.target as HTMLSelectElement).value as 'all' | 'active' | 'completed',
            )
          "
        >
          <option value="all">全部状态</option>
          <option value="active">未完成</option>
          <option value="completed">已完成</option>
        </select>

        <select
          :value="priorityFilter"
          class="field-select"
          @change="
            emit(
              'update:priorityFilter',
              ($event.target as HTMLSelectElement).value as PriorityLevel | 'all',
            )
          "
        >
          <option value="all">全部优先级</option>
          <option value="high">高优先级</option>
          <option value="medium">中优先级</option>
          <option value="low">低优先级</option>
        </select>
      </div>
    </header>

    <!-- Weekly 7-day interactive strip -->
    <div v-if="mode === 'weekly'" class="week-strip">
      <button
        v-for="d in weekDays"
        :key="d.date"
        type="button"
        class="week-day-pill"
        :class="{ selected: d.date === anchorDate }"
        @click="emit('select-date', d.date)"
      >
        <div style="display: flex; align-items: center; justify-content: space-between">
          <span style="font-size: 11px; color: var(--wb-text-secondary)">周{{ d.weekday }}</span>
          <span
            class="mono"
            style="font-size: 12px; font-weight: 600"
            :style="d.isToday ? 'color: var(--wb-accent)' : ''"
          >
            {{ d.dayNum }}
          </span>
        </div>
        <div class="mono" style="font-size: 10.5px; color: var(--wb-text-muted)">
          {{ d.total === 0 ? '无任务' : `${d.done}/${d.total} 完成` }}
        </div>
      </button>
    </div>

    <!-- Quick Add Bar -->
    <div
      style="
        padding: 12px 20px;
        border-bottom: 1px solid var(--wb-border);
        display: flex;
        align-items: center;
        gap: 8px;
        background: var(--wb-bg);
      "
    >
      <form style="display: flex; flex: 1; gap: 8px" @submit.prevent="submitQuickAdd">
        <input
          v-model="quickTitle"
          type="text"
          class="field-input"
          style="flex: 1; height: 34px"
          :placeholder="`在 ${anchorDate} 快速添加待办事项（Enter 直接保存）...`"
        />
        <button type="submit" class="btn-primary">
          <Plus :size="14" />
          <span>快速添加</span>
        </button>
      </form>
      <button type="button" class="btn-secondary" style="height: 34px" @click="emit('create-for-date', anchorDate)">
        <Repeat :size="13" />
        <span>新建循环/定时待办</span>
      </button>
    </div>

    <!-- Scrollable Task List -->
    <div style="flex: 1; min-height: 0; overflow-y: auto; padding: 16px 20px">
      <div
        v-if="groupedByDate.length === 0"
        style="
          max-width: 420px;
          margin: 60px auto;
          text-align: center;
          color: var(--wb-text-muted);
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 10px;
        "
      >
        <div style="font-size: 14px; font-weight: 600; color: var(--wb-text-secondary)">
          当前范围暂无待办事项
        </div>
        <div style="font-size: 12px; line-height: 1.6">
          支持单次任务以及每天、每周、每月间隔自动生成的循环待办，所有数据安全保存在扩展本地 SQLite3 数据库中。
        </div>
        <button type="button" class="btn-primary" @click="emit('create-for-date', anchorDate)">
          <Plus :size="14" />
          <span>立即创建一条待办</span>
        </button>
      </div>

      <div
        v-else
        style="max-width: 920px; margin: 0 auto; display: flex; flex-direction: column; gap: 18px"
      >
        <section v-for="group in groupedByDate" :key="group.date">
          <div
            style="
              display: flex;
              align-items: center;
              justify-content: space-between;
              margin-bottom: 8px;
              padding-bottom: 5px;
              border-bottom: 1px solid var(--wb-border);
            "
          >
            <div style="display: flex; align-items: center; gap: 8px">
              <span style="font-size: 13px; font-weight: 600">{{ group.label }}</span>
              <span class="mono" style="font-size: 11px; color: var(--wb-text-muted)">
                {{ group.date }}
              </span>
            </div>
            <button
              type="button"
              class="btn-ghost"
              style="font-size: 11px; padding: 2px 7px"
              @click="emit('create-for-date', group.date)"
            >
              <Plus :size="12" />
              <span>添加到该日</span>
            </button>
          </div>

          <div style="display: flex; flex-direction: column; gap: 8px">
            <div
              v-for="item in group.items"
              :key="item.occurrenceKey"
              class="task-card"
              :class="{ completed: item.completed }"
              :style="{ '--task-color': eventColor(item) }"
            >
              <div class="task-row">
                <button
                  type="button"
                  class="check-btn"
                  :class="{ checked: item.completed }"
                  @click="emit('toggle', item)"
                >
                  <Check v-if="item.completed" :size="11" :stroke-width="3" />
                </button>

                <div style="flex: 1; min-width: 0">
                  <div class="task-title" :class="{ done: item.completed }">{{ item.title }}</div>
                  <div
                    v-if="item.notes"
                    style="
                      font-size: 12px;
                      color: var(--wb-text-secondary);
                      margin-top: 3px;
                      line-height: 1.45;
                    "
                  >
                    {{ item.notes }}
                  </div>
                </div>

                <div class="task-actions">
                  <button
                    type="button"
                    class="icon-btn"
                    title="右下角固定样式提醒"
                    @click="emit('remind', item, false)"
                  >
                    <Bell :size="13" />
                  </button>
                  <button
                    type="button"
                    class="icon-btn"
                    title="右下角自定义卡片提醒"
                    @click="emit('remind', item, true)"
                  >
                    <Sparkles :size="13" />
                  </button>
                  <button
                    type="button"
                    class="icon-btn"
                    title="编辑"
                    @click="emit('edit', item)"
                  >
                    <Edit3 :size="13" />
                  </button>
                  <button
                    type="button"
                    class="icon-btn"
                    title="删除"
                    @click="emit('delete', item)"
                  >
                    <Trash2 :size="13" />
                  </button>
                </div>
              </div>

              <div class="task-meta">
                <span style="display: inline-flex; align-items: center; gap: 4px">
                  <span class="cat-dot" :style="{ background: eventColor(item) }" />
                  {{ CATEGORY_MAP[item.category]?.label }}
                </span>
                <span :style="{ color: PRIORITY_MAP[item.priority]?.color }">
                  {{ PRIORITY_MAP[item.priority]?.label }}
                </span>
                <span v-if="item.dueTime" class="mono" style="display: inline-flex; align-items: center; gap: 3px">
                  <Clock :size="11" />
                  {{ item.dueTime }}
                </span>
                <span
                  v-if="item.recurrenceType !== 'none'"
                  style="display: inline-flex; align-items: center; gap: 3px; color: var(--wb-accent)"
                >
                  <Repeat :size="11" />
                  {{
                    describeRecurrence(
                      item.recurrenceType,
                      item.recurrenceInterval,
                      item.recurrenceWeekdays,
                      item.recurrenceEndDate,
                    )
                  }}
                </span>
                <button
                  type="button"
                  class="btn-ghost"
                  style="font-size: 11px; padding: 1px 6px; margin-left: auto"
                  @click="expandedNotes[item.occurrenceKey] = !expandedNotes[item.occurrenceKey]"
                >
                  子任务 ({{ item.subtasks.filter((s) => s.completed).length }}/{{ item.subtasks.length }})
                </button>
              </div>

              <div
                v-if="expandedNotes[item.occurrenceKey] || item.subtasks.length > 0"
                style="
                  padding-left: 26px;
                  padding-top: 6px;
                  border-top: 1px solid var(--wb-border);
                  display: flex;
                  flex-direction: column;
                  gap: 5px;
                "
              >
                <label
                  v-for="sub in item.subtasks"
                  :key="sub.id"
                  style="
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    font-size: 12px;
                    cursor: pointer;
                    color: var(--wb-text-secondary);
                  "
                >
                  <input
                    type="checkbox"
                    :checked="sub.completed"
                    @change="emit('toggle-subtask', sub.id, !sub.completed)"
                  />
                  <span :style="sub.completed ? 'text-decoration:line-through;opacity:0.6' : ''">
                    {{ sub.title }}
                  </span>
                </label>

                <form
                  v-if="expandedNotes[item.occurrenceKey]"
                  style="display: flex; gap: 6px; margin-top: 2px"
                  @submit.prevent="submitInlineSubtask(item.todoId)"
                >
                  <input
                    v-model="newSubtaskDraft[item.todoId]"
                    type="text"
                    class="field-input"
                    style="flex: 1; height: 26px; font-size: 11.5px"
                    placeholder="添加子任务并回车..."
                  />
                  <button type="submit" class="btn-secondary" style="padding: 2px 8px; font-size: 11px">
                    添加
                  </button>
                </form>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>
