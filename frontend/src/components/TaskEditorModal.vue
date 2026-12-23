<script setup lang="ts">
import { Bell, Plus, Repeat, Trash2, X } from 'lucide-vue-next';
import { computed, reactive, ref, watch } from 'vue';
import { describeRecurrence, getIsoWeekday } from '../dateUtils';
import {
  CATEGORIES,
  WEEKDAY_SHORT,
  type CategoryId,
  type PriorityLevel,
  type RecurrenceType,
  type TodoFormPayload,
  type TodoOccurrence,
} from '../types';

const props = defineProps<{
  open: boolean;
  defaultDate: string;
  editing: TodoOccurrence | null;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'save', payload: TodoFormPayload): void;
  (e: 'delete', id: string): void;
  (e: 'test-reminder', payload: TodoFormPayload, custom: boolean): void;
}>();

const form = reactive<TodoFormPayload>({
  id: undefined,
  title: '',
  notes: '',
  category: 'work',
  priority: 'medium',
  startDate: props.defaultDate,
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

const newSubtaskText = ref('');

watch(
  () => [props.open, props.editing, props.defaultDate] as const,
  ([isOpen, editing, defDate]) => {
    if (!isOpen) return;
    if (editing) {
      form.id = editing.todoId;
      form.title = editing.title;
      form.notes = editing.notes;
      form.category = editing.category;
      form.priority = editing.priority;
      form.startDate = editing.startDate;
      form.dueTime = editing.dueTime;
      form.recurrenceType = editing.recurrenceType;
      form.recurrenceInterval = Math.max(1, editing.recurrenceInterval || 1);
      form.recurrenceWeekdays = [...editing.recurrenceWeekdays];
      form.recurrenceEndDate = editing.recurrenceEndDate;
      form.reminderEnabled = editing.reminderEnabled;
      form.reminderMinutes = editing.reminderMinutes;
      form.color = editing.color;
      form.subtasks = editing.subtasks.map((s) => ({
        id: s.id,
        title: s.title,
        completed: s.completed,
      }));
    } else {
      form.id = undefined;
      form.title = '';
      form.notes = '';
      form.category = 'work';
      form.priority = 'medium';
      form.startDate = defDate;
      form.dueTime = '';
      form.recurrenceType = 'none';
      form.recurrenceInterval = 1;
      form.recurrenceWeekdays = [getIsoWeekday(defDate)];
      form.recurrenceEndDate = '';
      form.reminderEnabled = false;
      form.reminderMinutes = 0;
      form.color = '';
      form.subtasks = [];
    }
    newSubtaskText.value = '';
  },
  { immediate: true },
);

const recurrenceSummary = computed(() =>
  describeRecurrence(
    form.recurrenceType,
    form.recurrenceInterval,
    form.recurrenceWeekdays,
    form.recurrenceEndDate,
  ),
);

function toggleWeekday(wd: number) {
  const idx = form.recurrenceWeekdays.indexOf(wd);
  if (idx >= 0) {
    if (form.recurrenceWeekdays.length > 1) {
      form.recurrenceWeekdays.splice(idx, 1);
    }
  } else {
    form.recurrenceWeekdays.push(wd);
    form.recurrenceWeekdays.sort((a, b) => a - b);
  }
}

function addSubtask() {
  const title = newSubtaskText.value.trim();
  if (!title) return;
  form.subtasks.push({ title, completed: false });
  newSubtaskText.value = '';
}

function removeSubtask(idx: number) {
  form.subtasks.splice(idx, 1);
}

function submit() {
  if (!form.title.trim()) return;
  emit('save', {
    ...form,
    title: form.title.trim(),
    recurrenceInterval: Math.max(1, Number(form.recurrenceInterval) || 1),
    recurrenceWeekdays: [...form.recurrenceWeekdays],
    subtasks: form.subtasks.map((s) => ({ ...s })),
  });
}
</script>

<template>
  <div v-if="open" class="modal-backdrop" @click.self="emit('close')">
    <div class="modal-card">
      <div class="modal-header">
        <span style="font-size: 14px; font-weight: 600">
          {{ form.id ? '编辑待办事项' : '新建待办事项' }}
        </span>
        <button type="button" class="icon-btn" aria-label="关闭" @click="emit('close')">
          <X :size="16" />
        </button>
      </div>

      <form class="modal-body" @submit.prevent="submit">
        <label class="form-label">
          <span>待办标题 *</span>
          <input
            v-model="form.title"
            type="text"
            class="field-input"
            style="height: 34px; font-size: 13px"
            placeholder="例如：每周技术同步会 / 提交项目里程碑"
            required
          />
        </label>

        <div class="form-grid-2">
          <label class="form-label">
            <span>开始日期</span>
            <input v-model="form.startDate" type="date" class="field-input mono" required />
          </label>
          <label class="form-label">
            <span>计划时间（可选）</span>
            <input v-model="form.dueTime" type="time" class="field-input mono" />
          </label>
        </div>

        <div class="form-grid-2">
          <label class="form-label">
            <span>分类</span>
            <select
              :value="form.category"
              class="field-select"
              @change="form.category = ($event.target as HTMLSelectElement).value as CategoryId"
            >
              <option v-for="c in CATEGORIES" :key="c.id" :value="c.id">{{ c.label }}</option>
            </select>
          </label>
          <label class="form-label">
            <span>优先级</span>
            <select
              :value="form.priority"
              class="field-select"
              @change="form.priority = ($event.target as HTMLSelectElement).value as PriorityLevel"
            >
              <option value="high">高优先级</option>
              <option value="medium">中优先级</option>
              <option value="low">低优先级</option>
            </select>
          </label>
        </div>

        <!-- Recurrence Section -->
        <div
          style="
            padding: 12px;
            border-radius: 8px;
            border: 1px solid var(--wb-border);
            background: var(--wb-surface);
            display: flex;
            flex-direction: column;
            gap: 10px;
          "
        >
          <div style="display: flex; align-items: center; justify-content: space-between">
            <span
              style="
                display: inline-flex;
                align-items: center;
                gap: 6px;
                font-size: 12px;
                font-weight: 600;
              "
            >
              <Repeat :size="14" style="color: var(--wb-accent)" />
              循环重复规则
            </span>
            <span v-if="recurrenceSummary" style="font-size: 11px; color: var(--wb-accent)">
              {{ recurrenceSummary }}
            </span>
          </div>

          <div class="form-grid-2">
            <label class="form-label">
              <span>重复周期</span>
              <select
                :value="form.recurrenceType"
                class="field-select"
                @change="
                  form.recurrenceType = ($event.target as HTMLSelectElement).value as RecurrenceType
                "
              >
                <option value="none">不重复（单次）</option>
                <option value="daily">按天循环（每 N 天）</option>
                <option value="weekly">按周循环（每 N 周）</option>
                <option value="monthly">按月循环（每 N 月）</option>
              </select>
            </label>

            <label v-if="form.recurrenceType !== 'none'" class="form-label">
              <span>
                间隔（每
                {{
                  form.recurrenceType === 'daily'
                    ? '天'
                    : form.recurrenceType === 'weekly'
                      ? '周'
                      : '月'
                }}）
              </span>
              <input
                v-model.number="form.recurrenceInterval"
                type="number"
                min="1"
                max="99"
                class="field-input mono"
              />
            </label>
          </div>

          <div v-if="form.recurrenceType === 'weekly'" style="display: flex; flex-direction: column; gap: 5px">
            <span style="font-size: 11.5px; color: var(--wb-text-secondary)">重复星期</span>
            <div style="display: flex; gap: 6px">
              <button
                v-for="(w, idx) in WEEKDAY_SHORT"
                :key="w"
                type="button"
                class="weekday-btn"
                :class="{ active: form.recurrenceWeekdays.includes(idx + 1) }"
                @click="toggleWeekday(idx + 1)"
              >
                {{ w }}
              </button>
            </div>
          </div>

          <label v-if="form.recurrenceType !== 'none'" class="form-label">
            <span>循环截止日期（留空表示持续重复）</span>
            <input v-model="form.recurrenceEndDate" type="date" class="field-input mono" />
          </label>
        </div>

        <!-- Reminder Section -->
        <div
          style="
            padding: 10px 12px;
            border-radius: 8px;
            border: 1px solid var(--wb-border);
            background: var(--wb-surface);
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
          "
        >
          <label style="display: inline-flex; align-items: center; gap: 8px; cursor: pointer; font-size: 12px">
            <input v-model="form.reminderEnabled" type="checkbox" />
            <Bell :size="13" style="color: var(--wb-accent)" />
            <span>到计划时间时在屏幕右下角弹出提醒</span>
          </label>
          <div style="display: flex; gap: 6px">
            <button
              type="button"
              class="btn-secondary"
              style="font-size: 11px; padding: 3px 8px"
              @click="emit('test-reminder', form, false)"
            >
              测试固定提醒
            </button>
            <button
              type="button"
              class="btn-secondary"
              style="font-size: 11px; padding: 3px 8px"
              @click="emit('test-reminder', form, true)"
            >
              测试自定义提醒
            </button>
          </div>
        </div>

        <!-- Subtasks -->
        <div style="display: flex; flex-direction: column; gap: 6px">
          <span style="font-size: 11.5px; font-weight: 500; color: var(--wb-text-secondary)">
            子任务清单 ({{ form.subtasks.length }})
          </span>
          <div v-for="(st, idx) in form.subtasks" :key="idx" style="display: flex; align-items: center; gap: 6px">
            <input v-model="st.completed" type="checkbox" />
            <input v-model="st.title" type="text" class="field-input" style="flex: 1; height: 28px" />
            <button type="button" class="icon-btn" @click="removeSubtask(idx)">
              <Trash2 :size="13" />
            </button>
          </div>
          <div style="display: flex; gap: 6px">
            <input
              v-model="newSubtaskText"
              type="text"
              class="field-input"
              style="flex: 1; height: 28px"
              placeholder="输入子任务内容..."
              @keydown.enter.prevent="addSubtask"
            />
            <button type="button" class="btn-secondary" @click="addSubtask">
              <Plus :size="13" />
              <span>添加</span>
            </button>
          </div>
        </div>

        <label class="form-label">
          <span>备注</span>
          <textarea
            v-model="form.notes"
            rows="3"
            class="field-textarea"
            placeholder="补充任务细节、链接或准备清单..."
          />
        </label>
      </form>

      <div class="modal-footer">
        <div>
          <button
            v-if="form.id"
            type="button"
            class="btn-danger"
            @click="emit('delete', form.id)"
          >
            <Trash2 :size="13" />
            <span>删除整组待办</span>
          </button>
        </div>
        <div style="display: flex; gap: 8px">
          <button type="button" class="btn-secondary" @click="emit('close')">取消</button>
          <button type="button" class="btn-primary" @click="submit">保存</button>
        </div>
      </div>
    </div>
  </div>
</template>
