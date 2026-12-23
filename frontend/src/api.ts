import type { TodoFormPayload, TodoOccurrence, TodoStats } from './types';

interface OboxWindowBridge {
  commands?: {
    executeCommand: (cmd: string, ...args: unknown[]) => Promise<unknown>;
  };
  window?: {
    showNotification?: (opts: Record<string, unknown>) => Promise<{ ok: boolean; id: string }>;
    closeNotification?: (id: string) => Promise<boolean>;
    onDidNotificationAction?: (
      cb: (ev: { id: string; actionId: string; payload?: unknown; source?: string }) => void,
    ) => { dispose: () => void };
  };
}

function getObox(): OboxWindowBridge | null {
  const w = window as unknown as { obox?: OboxWindowBridge };
  return w.obox ?? null;
}

async function execCmd<T>(command: string, payload?: Record<string, unknown>): Promise<T> {
  const obox = getObox();
  if (!obox?.commands?.executeCommand) {
    throw new Error('obox runtime is not available');
  }
  const res = (await obox.commands.executeCommand(command, payload ?? {})) as T;
  return res;
}

export const todoApi = {
  async listRange(params: {
    startDate: string;
    endDate: string;
    search?: string;
    category?: string;
    priority?: string;
    status?: string;
  }): Promise<{ ok: boolean; items: TodoOccurrence[] }> {
    const res = await execCmd<{ ok?: boolean; items?: TodoOccurrence[] }>('todo.listRange', params);
    return { ok: Boolean(res?.ok ?? true), items: Array.isArray(res?.items) ? res.items : [] };
  },

  async create(payload: TodoFormPayload): Promise<{ ok: boolean; id: string }> {
    return execCmd('todo.create', payload as unknown as Record<string, unknown>);
  },

  async update(payload: TodoFormPayload): Promise<{ ok: boolean; id: string }> {
    return execCmd('todo.update', payload as unknown as Record<string, unknown>);
  },

  async remove(id: string): Promise<{ ok: boolean }> {
    return execCmd('todo.delete', { id });
  },

  async toggleOccurrence(todoId: string, date: string, completed: boolean): Promise<{ ok: boolean }> {
    return execCmd('todo.toggleOccurrence', { todoId, date, completed });
  },

  async addSubtask(todoId: string, title: string): Promise<{ ok: boolean; id: string }> {
    return execCmd('todo.addSubtask', { todoId, title });
  },

  async toggleSubtask(id: string, completed: boolean): Promise<{ ok: boolean }> {
    return execCmd('todo.toggleSubtask', { id, completed });
  },

  async deleteSubtask(id: string): Promise<{ ok: boolean }> {
    return execCmd('todo.deleteSubtask', { id });
  },

  async stats(params: {
    today: string;
    weekStart: string;
    weekEnd: string;
    monthStart: string;
    monthEnd: string;
  }): Promise<TodoStats> {
    const res = await execCmd<Partial<TodoStats>>('todo.stats', params);
    return {
      todayTotal: res?.todayTotal ?? 0,
      todayCompleted: res?.todayCompleted ?? 0,
      weekTotal: res?.weekTotal ?? 0,
      weekCompleted: res?.weekCompleted ?? 0,
      monthTotal: res?.monthTotal ?? 0,
      monthCompleted: res?.monthCompleted ?? 0,
      recurringCount: res?.recurringCount ?? 0,
      totalSeries: res?.totalSeries ?? 0,
    };
  },

  async triggerReminder(params: {
    todoId?: string;
    date?: string;
    title: string;
    subtitle?: string;
    body?: string;
    priority?: string;
    custom?: boolean;
  }): Promise<void> {
    try {
      await execCmd('todo.triggerReminder', params);
    } catch {
      const obox = getObox();
      if (obox?.window?.showNotification) {
        await obox.window.showNotification({
          title: params.title,
          subtitle: params.subtitle,
          body: params.body,
          tone: params.priority === 'high' ? 'warning' : 'info',
          actions: [{ id: 'complete', label: '标记完成', primary: true }],
        });
      }
    }
  },

  async checkDueReminders(today: string, nowTime: string): Promise<void> {
    try {
      await execCmd('todo.checkDueReminders', { today, nowTime });
    } catch {
      // Ignore polling error if host temporarily unavailable
    }
  },

  onNotificationAction(
    cb: (ev: { id: string; actionId: string; payload?: unknown; source?: string }) => void,
  ): () => void {
    const obox = getObox();
    if (!obox?.window?.onDidNotificationAction) return () => {};
    const disp = obox.window.onDidNotificationAction(cb);
    return () => disp.dispose();
  },
};
