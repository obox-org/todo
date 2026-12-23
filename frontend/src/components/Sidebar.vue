<script setup lang="ts">
import {
  Calendar as CalendarIcon,
  CalendarDays,
  CalendarRange,
  CheckSquare,
  Plus,
  Repeat,
  Sun,
} from 'lucide-vue-next';
import { CATEGORIES, type CategoryId, type TodoStats, type ViewMode } from '../types';

const props = defineProps<{
  activeView: ViewMode;
  activeCategory: CategoryId | 'all';
  stats: TodoStats;
}>();

const emit = defineEmits<{
  (e: 'update:activeView', v: ViewMode): void;
  (e: 'update:activeCategory', c: CategoryId | 'all'): void;
  (e: 'create'): void;
}>();

const todayPercent = () => {
  if (props.stats.todayTotal === 0) return 0;
  return Math.round((props.stats.todayCompleted / props.stats.todayTotal) * 100);
};
</script>

<template>
  <aside class="sidebar">
    <div class="sidebar-brand">
      <div class="brand-title">
        <div class="brand-icon">
          <CheckSquare :size="15" />
        </div>
        <span>待办事项</span>
      </div>
      <span class="mono" style="font-size: 10.5px; color: var(--wb-text-muted)">SQLite3</span>
    </div>

    <button type="button" class="btn-primary" @click="emit('create')">
      <Plus :size="14" />
      <span>新建待办</span>
    </button>

    <div>
      <div class="nav-section-label">视图</div>
      <nav class="nav-list">
        <button
          type="button"
          class="nav-item"
          :class="{ active: activeView === 'daily' }"
          @click="emit('update:activeView', 'daily')"
        >
          <span class="nav-item-left">
            <Sun :size="15" />
            <span>每日</span>
          </span>
          <span class="nav-count mono">
            {{ stats.todayTotal - stats.todayCompleted }}/{{ stats.todayTotal }}
          </span>
        </button>

        <button
          type="button"
          class="nav-item"
          :class="{ active: activeView === 'weekly' }"
          @click="emit('update:activeView', 'weekly')"
        >
          <span class="nav-item-left">
            <CalendarRange :size="15" />
            <span>每周</span>
          </span>
          <span class="nav-count mono">
            {{ stats.weekTotal - stats.weekCompleted }}/{{ stats.weekTotal }}
          </span>
        </button>

        <button
          type="button"
          class="nav-item"
          :class="{ active: activeView === 'monthly' }"
          @click="emit('update:activeView', 'monthly')"
        >
          <span class="nav-item-left">
            <CalendarDays :size="15" />
            <span>每月</span>
          </span>
          <span class="nav-count mono">
            {{ stats.monthTotal - stats.monthCompleted }}/{{ stats.monthTotal }}
          </span>
        </button>

        <button
          type="button"
          class="nav-item"
          :class="{ active: activeView === 'calendar' }"
          @click="emit('update:activeView', 'calendar')"
        >
          <span class="nav-item-left">
            <CalendarIcon :size="15" />
            <span>日历</span>
          </span>
          <span class="nav-count" style="font-size: 10.5px">Outlook</span>
        </button>
      </nav>
    </div>

    <div>
      <div class="nav-section-label">分类筛选</div>
      <nav class="nav-list">
        <button
          type="button"
          class="nav-item"
          :class="{ active: activeCategory === 'all' }"
          @click="emit('update:activeCategory', 'all')"
        >
          <span class="nav-item-left">
            <span class="cat-dot" style="background: var(--wb-text-muted)" />
            <span>全部分类</span>
          </span>
        </button>
        <button
          v-for="cat in CATEGORIES"
          :key="cat.id"
          type="button"
          class="nav-item"
          :class="{ active: activeCategory === cat.id }"
          @click="emit('update:activeCategory', cat.id)"
        >
          <span class="nav-item-left">
            <span class="cat-dot" :style="{ background: cat.color }" />
            <span>{{ cat.label }}</span>
          </span>
        </button>
      </nav>
    </div>

    <div class="sidebar-footer">
      <div style="display: flex; align-items: center; justify-content: space-between; font-size: 11.5px">
        <span style="color: var(--wb-text-secondary)">今日完成度</span>
        <span class="mono" style="font-weight: 600">{{ todayPercent() }}%</span>
      </div>
      <div class="progress-track">
        <div class="progress-fill" :style="{ width: todayPercent() + '%' }" />
      </div>
      <div
        style="
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-size: 11px;
          color: var(--wb-text-muted);
        "
      >
        <span style="display: inline-flex; align-items: center; gap: 4px">
          <Repeat :size="12" />
          循环事件
        </span>
        <span class="mono">{{ stats.recurringCount }} 项</span>
      </div>
    </div>
  </aside>
</template>
