# Todo Planner (`todo.community`)

Desktop Todo micro-app extension for **obox**, engineered with a **Rust** native backend (`runtime: "rust"`), persistent local storage (`<extensionDir>/storage/todos.json`), and a **React + Vite + TypeScript** frontend compliant with `DESIGN.md`.

## Features

- **Rust Native Storage Engine**: Persists all task series, recurring occurrence states, and subtasks atomically in `<extensionDir>/storage/todos.json` (with automatic one-time migration from legacy `data/todo.db`).
- **Four Workbench Views**: Daily, Weekly, Monthly Agenda, and Outlook-style Month Calendar with Day Inspector.
- **Recurring Schedules & Subtasks**: Daily, Weekly (custom weekday mask), and Monthly recurrence rules with per-occurrence completion state and inline subtask management.
- **Desktop Notifications**: Bottom-right reminders powered by `obox.window.showNotification`.
- **Full Theme & i18n Parity**: Automatically inherits `--wb-*` semantic tokens (Light, Dark, and iOS 27 Liquid Glass) and host language (`zh-CN` / `en-US`).
