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
  Trash2,
} from 'lucide-vue-next';
import { computed, ref } from 'vue';
import {
  describeRecurrence,
  formatChineseDateFull,
  getCalendarGrid,
} from '../dateUtils';
import { CATEGORY_MAP, PRIORITY_MAP, WEEKDAY_SHORT, type TodoOccurrence } from '../types';

const props = defineProps<{
  year: number;
  month: number;
  selectedDate: string;
  items: TodoOccurrence[];
}>();

const emit = defineEmits<{
  (e: 'prev-month'): void;
  (e: 'next-month'): void;
  (e: 'today'): void;
  (e: 'select-date', date: string): void;
  (e: 'create-for-date', date: string): void;
  (e: 'quick-add', date: string, title: string): void;
  (e: 'toggle', item: TodoOccurrence): void;
  (e: 'edit', item: TodoOccurrence): void;
  (e: 'delete', item: TodoOccurrence): void;
  (e: 'remind', item: TodoOccurrence, custom: boolean): void;
  (e: 'toggle-subtask', subtaskId: string, completed: boolean): void;
}>();

const quickTitle = ref('');

const grid = computed(() => getCalendarGrid(props.year, props.month));

const itemsByDate = computed(() => {
  const map = new Map<string, TodoOccurrence[]>();
  for (const item of props.items) {
    const list = map.get(item.date);
    if (list) list.push(item);
    else map.set(item.date, [item]);
  }
  return map;
});

const selectedDayItems = computed(() => itemsByDate.value.get(props.selectedDate) ?? []);
const selectedCompletedCount = computed(
  () => selectedDayItems.value.filter((item) => item.completed).length,
);

function eventColor(item: TodoOccurrence): string {
  return item.color || CATEGORY_MAP[item.category]?.color || '#2563eb';
}

function submitQuickAdd() {
  const title = quickTitle.value.trim();
  if (!title) return;
  emit('quick-add', props.selectedDate, title);
  quickTitle.value = '';
}
</script>

<template>
  <div style="display: flex; flex-direction: column; flex: 1; min-height: 0; overflow: hidden">
    <!-- Outlook-style top calendar toolbar -->
    <header class="view-header">
      <div class="header-left">
        <button type="button" class="btn-secondary" @click="emit('today')">今天</button>
        <div style="display: inline-flex; align-items: center; gap: 2px">
          <button
            type="button"
            class="icon-btn"
            title="上个月"
            aria-label="上个月"
            @click="emit('prev-month')"
          >
            <ChevronLeft :size="16" />
          </button>
          <button
            type="button"
            class="icon-btn"
            title="下个月"
            aria-label="下个月"
            @click="emit('next-month')"
          >
            <ChevronRight :size="16" />
          </button>
        </div>
        <h2 class="header-title mono" style="margin: 0">{{ year }}年 {{ month }}月</h2>
      </div>

      <div class="header-right">
        <div
          style="
            display: flex;
            align-items: center;
            gap: 10px;
            font-size: 11px;
            color: var(--wb-text-muted);
            margin-right: 6px;
          "
        >
          <span
            v-for="(meta, key) in CATEGORY_MAP"
            :key="key"
            style="display: inline-flex; align-items: center; gap: 4px"
          >
            <span class="cat-dot" :style="{ background: meta.color }" />
            {{ meta.label }}
          </span>
        </div>
        <button type="button" class="btn-primary" @click="emit('create-for-date', selectedDate)">
          <Plus :size="14" />
          <span>新建日程</span>
        </button>
      </div>
    </header>

    <div class="outlook-layout">
      <!-- Left: Outlook 7-column Monthly Grid -->
      <div class="outlook-grid-wrap">
        <div class="outlook-weekdays">
          <div
            v-for="(w, idx) in WEEKDAY_SHORT"
            :key="w"
            class="outlook-weekday-cell"
            :class="{ weekend: idx >= 5 }"
          >
            周{{ w }}
          </div>
        </div>

        <div class="outlook-cells">
          <div
            v-for="cell in grid.cells"
            :key="cell.date"
            class="outlook-day-cell"
            :class="{
              'out-month': !cell.inMonth,
              weekend: cell.isWeekend,
              selected: cell.date === selectedDate,
            }"
            @click="emit('select-date', cell.date)"
            @dblclick="emit('create-for-date', cell.date)"
          >
            <div class="day-cell-head">
              <span class="day-num mono" :class="{ today: cell.isToday }">
                {{ cell.day }}
              </span>
              <span
                v-if="(itemsByDate.get(cell.date)?.length ?? 0) > 0"
                class="mono"
                style="font-size: 10px; color: var(--wb-text-muted)"
              >
                {{ itemsByDate.get(cell.date)?.filter((i) => i.completed).length }}/{{
                  itemsByDate.get(cell.date)?.length
                }}
              </span>
            </div>

            <div
              v-for="evt in (itemsByDate.get(cell.date) ?? []).slice(0, 3)"
              :key="evt.occurrenceKey"
              class="cal-event-bar"
              :class="{ done: evt.completed }"
              :style="{ '--evt-color': eventColor(evt) }"
              :title="evt.title"
            >
              <span v-if="evt.dueTime" class="cal-event-time mono">{{ evt.dueTime }}</span>
              <Repeat
                v-if="evt.recurrenceType !== 'none'"
                :size="10"
                style="flex-shrink: 0; opacity: 0.8"
              />
              <span class="cal-event-title">{{ evt.title }}</span>
            </div>

            <div
              v-if="(itemsByDate.get(cell.date)?.length ?? 0) > 3"
              class="cal-overflow mono"
            >
              +{{ (itemsByDate.get(cell.date)?.length ?? 0) - 3 }} 项更多
            </div>
          </div>
        </div>
      </div>

      <!-- Right: Selected Day Agenda Panel (Outlook side inspector) -->
      <aside class="agenda-panel">
        <div class="agenda-header">
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px">
            <div>
              <div style="font-size: 13.5px; font-weight: 600">
                {{ formatChineseDateFull(selectedDate) }}
              </div>
              <div class="mono" style="font-size: 11px; color: var(--wb-text-muted); margin-top: 2px">
                共 {{ selectedDayItems.length }} 项 · 已完成 {{ selectedCompletedCount }} 项
              </div>
            </div>
            <button
              type="button"
              class="btn-secondary"
              style="padding: 4px 8px"
              @click="emit('create-for-date', selectedDate)"
            >
              <Plus :size="13" />
              <span>详细新建</span>
            </button>
          </div>

          <form
            style="display: flex; gap: 6px"
            @submit.prevent="submitQuickAdd"
          >
            <input
              v-model="quickTitle"
              type="text"
              class="field-input"
              style="flex: 1"
              placeholder="快速添加当天待办，按 Enter 保存..."
            />
            <button type="submit" class="btn-primary" style="padding: 0 10px">添加</button>
          </form>
        </div>

        <div class="agenda-list">
          <div
            v-if="selectedDayItems.length === 0"
            style="
              margin: auto;
              text-align: center;
              padding: 36px 16px;
              color: var(--wb-text-muted);
              font-size: 12px;
            "
          >
            这一天暂无待办事项<br />
            <span style="font-size: 11px">可在上方输入标题快速添加，或双击日历日期新建循环日程</span>
          </div>

          <div
            v-for="item in selectedDayItems"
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
                :aria-label="item.completed ? '标记未完成' : '标记完成'"
                @click="emit('toggle', item)"
              >
                <Check v-if="item.completed" :size="11" :stroke-width="3" />
              </button>

              <div style="flex: 1; min-width: 0">
                <div class="task-title" :class="{ done: item.completed }">{{ item.title }}</div>
                <div
                  v-if="item.notes"
                  style="
                    font-size: 11.5px;
                    color: var(--wb-text-secondary);
                    margin-top: 3px;
                    line-height: 1.4;
                  "
                >
                  {{ item.notes }}
                </div>
              </div>

              <div class="task-actions">
                <button
                  type="button"
                  class="icon-btn"
                  title="发送右下角桌面提醒"
                  aria-label="发送右下角桌面提醒"
                  @click="emit('remind', item, false)"
                >
                  <Bell :size="13" />
                </button>
                <button
                  type="button"
                  class="icon-btn"
                  title="编辑"
                  aria-label="编辑"
                  @click="emit('edit', item)"
                >
                  <Edit3 :size="13" />
                </button>
                <button
                  type="button"
                  class="icon-btn"
                  title="删除"
                  aria-label="删除"
                  @click="emit('delete', item)"
                >
                  <Trash2 :size="13" />
                </button>
              </div>
            </div>

            <div class="task-meta">
              <span
                style="display: inline-flex; align-items: center; gap: 4px"
                :style="{ color: PRIORITY_MAP[item.priority]?.color }"
              >
                ● {{ PRIORITY_MAP[item.priority]?.label }}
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
            </div>

            <!-- Inline Subtasks -->
            <div
              v-if="item.subtasks.length > 0"
              style="
                padding-left: 26px;
                display: flex;
                flex-direction: column;
                gap: 4px;
                border-top: 1px solid var(--wb-border);
                padding-top: 6px;
              "
            >
              <label
                v-for="sub in item.subtasks"
                :key="sub.id"
                style="
                  display: flex;
                  align-items: center;
                  gap: 6px;
                  font-size: 11.5px;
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
            </div>
          </div>
        </div>
      </aside>
    </div>
  </div>
</template>
