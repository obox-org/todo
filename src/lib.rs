mod date;

use date::{parse_weekdays, project_occurrences, CivilDate};
use obox_ext_sdk::{
    obox_export_extension, ExtensionContext, NotificationAction, OboxApi, OboxDatabaseHandle,
    ShowNotificationOptions,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

const EXT_ID: &str = "todo.community";
const DB_NAME: &str = "todo.db";

static ID_SEQ: AtomicU64 = AtomicU64::new(1);

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn gen_id(prefix: &str) -> String {
    let seq = ID_SEQ.fetch_add(1, Ordering::Relaxed);
    format!("{prefix}-{}-{seq}", now_ms())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SubtaskRecord {
    id: String,
    todo_id: String,
    title: String,
    completed: bool,
    sort_order: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TodoRecord {
    id: String,
    title: String,
    notes: String,
    category: String,
    priority: String,
    start_date: String,
    due_time: String,
    recurrence_type: String,
    recurrence_interval: i64,
    recurrence_weekdays: Vec<u32>,
    recurrence_end_date: String,
    reminder_enabled: bool,
    reminder_minutes: i64,
    color: String,
    created_at: i64,
    updated_at: i64,
    subtasks: Vec<SubtaskRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct OccurrenceItem {
    occurrence_key: String,
    todo_id: String,
    date: String,
    completed: bool,
    reminded: bool,
    title: String,
    notes: String,
    category: String,
    priority: String,
    start_date: String,
    due_time: String,
    recurrence_type: String,
    recurrence_interval: i64,
    recurrence_weekdays: Vec<u32>,
    recurrence_end_date: String,
    reminder_enabled: bool,
    reminder_minutes: i64,
    color: String,
    subtasks: Vec<SubtaskRecord>,
}

fn open_db(obox: &OboxApi) -> Result<OboxDatabaseHandle, String> {
    obox.db.open(EXT_ID, Some(DB_NAME))
}

fn ensure_schema(db: &OboxDatabaseHandle) -> Result<(), String> {
    db.exec(
        r#"
        CREATE TABLE IF NOT EXISTS todos (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            notes TEXT NOT NULL DEFAULT '',
            category TEXT NOT NULL DEFAULT 'work',
            priority TEXT NOT NULL DEFAULT 'medium',
            start_date TEXT NOT NULL,
            due_time TEXT NOT NULL DEFAULT '',
            recurrence_type TEXT NOT NULL DEFAULT 'none',
            recurrence_interval INTEGER NOT NULL DEFAULT 1,
            recurrence_weekdays TEXT NOT NULL DEFAULT '',
            recurrence_end_date TEXT NOT NULL DEFAULT '',
            reminder_enabled INTEGER NOT NULL DEFAULT 0,
            reminder_minutes INTEGER NOT NULL DEFAULT 0,
            color TEXT NOT NULL DEFAULT '',
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS todo_occurrences (
            todo_id TEXT NOT NULL,
            occurrence_date TEXT NOT NULL,
            completed INTEGER NOT NULL DEFAULT 0,
            completed_at INTEGER,
            reminded INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (todo_id, occurrence_date)
        );

        CREATE TABLE IF NOT EXISTS todo_subtasks (
            id TEXT PRIMARY KEY,
            todo_id TEXT NOT NULL,
            title TEXT NOT NULL,
            completed INTEGER NOT NULL DEFAULT 0,
            sort_order INTEGER NOT NULL DEFAULT 0
        );

        CREATE INDEX IF NOT EXISTS idx_todos_start_date ON todos(start_date);
        CREATE INDEX IF NOT EXISTS idx_occurrences_date ON todo_occurrences(occurrence_date);
        CREATE INDEX IF NOT EXISTS idx_subtasks_todo ON todo_subtasks(todo_id);
        "#,
    )?;
    Ok(())
}

fn val_str(row: &Value, key: &str, default: &str) -> String {
    row.get(key)
        .and_then(Value::as_str)
        .map(String::from)
        .unwrap_or_else(|| default.to_string())
}

fn val_i64(row: &Value, key: &str, default: i64) -> i64 {
    row.get(key)
        .and_then(|v| v.as_i64().or_else(|| v.as_f64().map(|f| f as i64)))
        .unwrap_or(default)
}

fn val_bool(row: &Value, key: &str) -> bool {
    match row.get(key) {
        Some(Value::Bool(b)) => *b,
        Some(v) => v.as_i64().unwrap_or(0) != 0,
        None => false,
    }
}

fn load_subtasks_map(db: &OboxDatabaseHandle) -> Result<HashMap<String, Vec<SubtaskRecord>>, String> {
    let rows = db.query(
        "SELECT id, todo_id, title, completed, sort_order FROM todo_subtasks ORDER BY sort_order ASC, id ASC",
        &[],
    )?;
    let mut map: HashMap<String, Vec<SubtaskRecord>> = HashMap::new();
    for row in rows {
        let sub = SubtaskRecord {
            id: val_str(&row, "id", ""),
            todo_id: val_str(&row, "todo_id", ""),
            title: val_str(&row, "title", ""),
            completed: val_bool(&row, "completed"),
            sort_order: val_i64(&row, "sort_order", 0),
        };
        map.entry(sub.todo_id.clone()).or_default().push(sub);
    }
    Ok(map)
}

fn load_all_todos(db: &OboxDatabaseHandle) -> Result<Vec<TodoRecord>, String> {
    let subtasks_map = load_subtasks_map(db)?;
    let rows = db.query(
        "SELECT id, title, notes, category, priority, start_date, due_time, recurrence_type, recurrence_interval, recurrence_weekdays, recurrence_end_date, reminder_enabled, reminder_minutes, color, created_at, updated_at FROM todos ORDER BY start_date ASC, due_time ASC, created_at DESC",
        &[],
    )?;
    let mut todos = Vec::with_capacity(rows.len());
    for row in rows {
        let id = val_str(&row, "id", "");
        let subtasks = subtasks_map.get(&id).cloned().unwrap_or_default();
        todos.push(TodoRecord {
            id,
            title: val_str(&row, "title", ""),
            notes: val_str(&row, "notes", ""),
            category: val_str(&row, "category", "work"),
            priority: val_str(&row, "priority", "medium"),
            start_date: val_str(&row, "start_date", ""),
            due_time: val_str(&row, "due_time", ""),
            recurrence_type: val_str(&row, "recurrence_type", "none"),
            recurrence_interval: val_i64(&row, "recurrence_interval", 1).max(1),
            recurrence_weekdays: parse_weekdays(&val_str(&row, "recurrence_weekdays", "")),
            recurrence_end_date: val_str(&row, "recurrence_end_date", ""),
            reminder_enabled: val_bool(&row, "reminder_enabled"),
            reminder_minutes: val_i64(&row, "reminder_minutes", 0),
            color: val_str(&row, "color", ""),
            created_at: val_i64(&row, "created_at", 0),
            updated_at: val_i64(&row, "updated_at", 0),
            subtasks,
        });
    }
    Ok(todos)
}

fn load_occurrence_states(
    db: &OboxDatabaseHandle,
    start_date: &str,
    end_date: &str,
) -> Result<HashMap<(String, String), (bool, bool)>, String> {
    let rows = db.query(
        "SELECT todo_id, occurrence_date, completed, reminded FROM todo_occurrences WHERE occurrence_date >= ? AND occurrence_date <= ?",
        &[json!(start_date), json!(end_date)],
    )?;
    let mut map = HashMap::new();
    for row in rows {
        let todo_id = val_str(&row, "todo_id", "");
        let date = val_str(&row, "occurrence_date", "");
        let completed = val_bool(&row, "completed");
        let reminded = val_bool(&row, "reminded");
        map.insert((todo_id, date), (completed, reminded));
    }
    Ok(map)
}

fn project_todos_in_range(
    db: &OboxDatabaseHandle,
    start_str: &str,
    end_str: &str,
    search: Option<&str>,
    category: Option<&str>,
    priority: Option<&str>,
    status: Option<&str>,
) -> Result<(Vec<OccurrenceItem>, Vec<TodoRecord>), String> {
    let range_start = CivilDate::parse(start_str)
        .ok_or_else(|| format!("Invalid startDate: {start_str}"))?;
    let range_end =
        CivilDate::parse(end_str).ok_or_else(|| format!("Invalid endDate: {end_str}"))?;

    let todos = load_all_todos(db)?;
    let occ_states = load_occurrence_states(db, start_str, end_str)?;

    let search_lower = search.map(|s| s.trim().to_lowercase()).filter(|s| !s.is_empty());
    let cat_filter = category.filter(|s| !s.is_empty() && *s != "all");
    let prio_filter = priority.filter(|s| !s.is_empty() && *s != "all");
    let status_filter = status.filter(|s| !s.is_empty() && *s != "all");

    let mut items = Vec::new();
    for todo in &todos {
        if let Some(c) = cat_filter {
            if todo.category != c {
                continue;
            }
        }
        if let Some(p) = prio_filter {
            if todo.priority != p {
                continue;
            }
        }
        if let Some(ref q) = search_lower {
            let hit = todo.title.to_lowercase().contains(q)
                || todo.notes.to_lowercase().contains(q)
                || todo.subtasks.iter().any(|st| st.title.to_lowercase().contains(q));
            if !hit {
                continue;
            }
        }

        let Some(start) = CivilDate::parse(&todo.start_date) else {
            continue;
        };
        let end_date = if todo.recurrence_end_date.trim().is_empty() {
            None
        } else {
            CivilDate::parse(&todo.recurrence_end_date)
        };

        let dates = project_occurrences(
            start,
            range_start,
            range_end,
            &todo.recurrence_type,
            todo.recurrence_interval,
            &todo.recurrence_weekdays,
            end_date,
        );

        for d in dates {
            let date_str = d.format();
            let (completed, reminded) = occ_states
                .get(&(todo.id.clone(), date_str.clone()))
                .copied()
                .unwrap_or((false, false));

            if let Some(sf) = status_filter {
                if sf == "active" && completed {
                    continue;
                }
                if sf == "completed" && !completed {
                    continue;
                }
            }

            items.push(OccurrenceItem {
                occurrence_key: format!("{}@{}", todo.id, date_str),
                todo_id: todo.id.clone(),
                date: date_str,
                completed,
                reminded,
                title: todo.title.clone(),
                notes: todo.notes.clone(),
                category: todo.category.clone(),
                priority: todo.priority.clone(),
                start_date: todo.start_date.clone(),
                due_time: todo.due_time.clone(),
                recurrence_type: todo.recurrence_type.clone(),
                recurrence_interval: todo.recurrence_interval,
                recurrence_weekdays: todo.recurrence_weekdays.clone(),
                recurrence_end_date: todo.recurrence_end_date.clone(),
                reminder_enabled: todo.reminder_enabled,
                reminder_minutes: todo.reminder_minutes,
                color: todo.color.clone(),
                subtasks: todo.subtasks.clone(),
            });
        }
    }

    items.sort_by(|a, b| {
        a.date
            .cmp(&b.date)
            .then_with(|| a.completed.cmp(&b.completed))
            .then_with(|| {
                let ta = if a.due_time.is_empty() { "99:99" } else { a.due_time.as_str() };
                let tb = if b.due_time.is_empty() { "99:99" } else { b.due_time.as_str() };
                ta.cmp(tb)
            })
            .then_with(|| priority_rank(&a.priority).cmp(&priority_rank(&b.priority)))
    });

    Ok((items, todos))
}

fn priority_rank(p: &str) -> u8 {
    match p {
        "high" => 0,
        "medium" => 1,
        _ => 2,
    }
}

fn sanitize_category(raw: &str) -> &'static str {
    match raw {
        "work" => "work",
        "personal" => "personal",
        "study" => "study",
        "health" => "health",
        _ => "other",
    }
}

fn sanitize_priority(raw: &str) -> &'static str {
    match raw {
        "high" => "high",
        "low" => "low",
        _ => "medium",
    }
}

fn sanitize_recurrence(raw: &str) -> &'static str {
    match raw {
        "daily" => "daily",
        "weekly" => "weekly",
        "monthly" => "monthly",
        _ => "none",
    }
}

fn weekdays_to_csv(val: Option<&Value>) -> String {
    match val {
        Some(Value::Array(arr)) => {
            let mut nums: Vec<u32> = arr
                .iter()
                .filter_map(|v| v.as_u64().map(|n| n as u32))
                .filter(|d| (1..=7).contains(d))
                .collect();
            nums.sort_unstable();
            nums.dedup();
            nums.iter()
                .map(|n| n.to_string())
                .collect::<Vec<_>>()
                .join(",")
        }
        Some(Value::String(s)) => parse_weekdays(s)
            .iter()
            .map(|n| n.to_string())
            .collect::<Vec<_>>()
            .join(","),
        _ => String::new(),
    }
}

fn escape_html(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

fn build_custom_reminder_html(title: &str, subtitle: &str, body: &str, priority: &str) -> String {
    let accent = match priority {
        "high" => "#ef4444",
        "low" => "#10b981",
        _ => "#3b82f6",
    };
    let badge = match priority {
        "high" => "高优先级",
        "low" => "低优先级",
        _ => "普通优先级",
    };
    format!(
        r#"<div style="box-sizing:border-box;width:100%;height:100%;padding:14px 16px;display:flex;flex-direction:column;justify-content:space-between;background:var(--wb-surface-elevated,#1b1f27);color:var(--wb-text,#eef1f6);border-left:4px solid {accent};">
  <div>
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;padding-right:24px;">
      <span style="display:inline-block;padding:2px 7px;border-radius:4px;font-size:10px;font-weight:600;background:{accent}22;color:{accent};">{badge}</span>
      <span style="font-size:11px;color:var(--wb-text-muted,#8b949e);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">{sub}</span>
    </div>
    <div style="font-size:13px;font-weight:600;line-height:1.35;margin-bottom:4px;">{ttl}</div>
    <div style="font-size:11.5px;color:var(--wb-text-secondary,#b1bac4);line-height:1.45;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">{bdy}</div>
  </div>
  <div style="display:flex;align-items:center;justify-content:flex-end;gap:8px;margin-top:8px;">
    <button onclick="window.oboxNotification && window.oboxNotification.close()" style="border:1px solid var(--wb-border-strong,#353c48);background:var(--wb-surface,#21262d);color:var(--wb-text,#eef1f6);border-radius:6px;padding:4px 10px;font-size:11px;cursor:pointer;">稍后</button>
    <button onclick="window.oboxNotification && (window.oboxNotification.emitAction('complete'), window.oboxNotification.close())" style="border:none;background:{accent};color:#ffffff;border-radius:6px;padding:4px 12px;font-size:11px;font-weight:600;cursor:pointer;">标记完成</button>
  </div>
</div>"#,
        accent = accent,
        badge = badge,
        sub = escape_html(subtitle),
        ttl = escape_html(title),
        bdy = escape_html(body),
    )
}

fn activate_ext(ctx: &mut ExtensionContext, obox: &OboxApi) -> Result<Value, String> {
    let db = open_db(obox)?;
    ensure_schema(&db)?;
    ctx.logger.info("Todo Planner Rust + SQLite3 backend activated (data/todo.db)");

    // 1. todo.listRange
    let api_list = obox.clone();
    ctx.subscriptions
        .push(obox.commands.register_command("todo.listRange", move |args| {
            let p = args.first().cloned().unwrap_or_else(|| json!({}));
            let start_date = p.get("startDate").and_then(Value::as_str).unwrap_or("2026-01-01");
            let end_date = p.get("endDate").and_then(Value::as_str).unwrap_or("2026-12-31");
            let search = p.get("search").and_then(Value::as_str);
            let category = p.get("category").and_then(Value::as_str);
            let priority = p.get("priority").and_then(Value::as_str);
            let status = p.get("status").and_then(Value::as_str);

            let db = open_db(&api_list)?;
            ensure_schema(&db)?;
            let (items, todos) =
                project_todos_in_range(&db, start_date, end_date, search, category, priority, status)?;
            Ok(json!({ "ok": true, "items": items, "todos": todos }))
        }));

    // 2. todo.create
    let api_create = obox.clone();
    ctx.subscriptions
        .push(obox.commands.register_command("todo.create", move |args| {
            let p = args.first().cloned().unwrap_or_else(|| json!({}));
            let title = p
                .get("title")
                .and_then(Value::as_str)
                .map(str::trim)
                .unwrap_or("");
            if title.is_empty() {
                return Err("待办标题不能为空".to_string());
            }
            let start_date = p
                .get("startDate")
                .and_then(Value::as_str)
                .map(str::trim)
                .unwrap_or("");
            if CivilDate::parse(start_date).is_none() {
                return Err(format!("无效的开始日期: {start_date}"));
            }

            let id = gen_id("todo");
            let notes = p.get("notes").and_then(Value::as_str).unwrap_or("");
            let category = sanitize_category(p.get("category").and_then(Value::as_str).unwrap_or("work"));
            let priority = sanitize_priority(p.get("priority").and_then(Value::as_str).unwrap_or("medium"));
            let due_time = p.get("dueTime").and_then(Value::as_str).unwrap_or("").trim();
            let rec_type = sanitize_recurrence(
                p.get("recurrenceType").and_then(Value::as_str).unwrap_or("none"),
            );
            let rec_interval = p
                .get("recurrenceInterval")
                .and_then(Value::as_i64)
                .unwrap_or(1)
                .max(1);
            let rec_weekdays = weekdays_to_csv(p.get("recurrenceWeekdays"));
            let rec_end_date = p
                .get("recurrenceEndDate")
                .and_then(Value::as_str)
                .map(str::trim)
                .unwrap_or("");
            let reminder_enabled = if p
                .get("reminderEnabled")
                .and_then(Value::as_bool)
                .unwrap_or(false)
            {
                1
            } else {
                0
            };
            let reminder_minutes = p.get("reminderMinutes").and_then(Value::as_i64).unwrap_or(0).max(0);
            let color = p.get("color").and_then(Value::as_str).unwrap_or("");
            let ts = now_ms();

            let db = open_db(&api_create)?;
            ensure_schema(&db)?;
            db.run(
                "INSERT INTO todos (id, title, notes, category, priority, start_date, due_time, recurrence_type, recurrence_interval, recurrence_weekdays, recurrence_end_date, reminder_enabled, reminder_minutes, color, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                &[
                    json!(id),
                    json!(title),
                    json!(notes),
                    json!(category),
                    json!(priority),
                    json!(start_date),
                    json!(due_time),
                    json!(rec_type),
                    json!(rec_interval),
                    json!(rec_weekdays),
                    json!(rec_end_date),
                    json!(reminder_enabled),
                    json!(reminder_minutes),
                    json!(color),
                    json!(ts),
                    json!(ts),
                ],
            )?;

            if let Some(subtasks) = p.get("subtasks").and_then(Value::as_array) {
                for (idx, item) in subtasks.iter().enumerate() {
                    let st_title = item
                        .get("title")
                        .and_then(Value::as_str)
                        .or_else(|| item.as_str())
                        .map(str::trim)
                        .unwrap_or("");
                    if st_title.is_empty() {
                        continue;
                    }
                    let st_completed = if item.get("completed").and_then(Value::as_bool).unwrap_or(false)
                    {
                        1
                    } else {
                        0
                    };
                    let st_id = gen_id("sub");
                    db.run(
                        "INSERT INTO todo_subtasks (id, todo_id, title, completed, sort_order) VALUES (?, ?, ?, ?, ?)",
                        &[json!(st_id), json!(id), json!(st_title), json!(st_completed), json!(idx as i64)],
                    )?;
                }
            }

            Ok(json!({ "ok": true, "id": id }))
        }));

    // 3. todo.update
    let api_update = obox.clone();
    ctx.subscriptions
        .push(obox.commands.register_command("todo.update", move |args| {
            let p = args.first().cloned().unwrap_or_else(|| json!({}));
            let id = p.get("id").and_then(Value::as_str).unwrap_or("").trim();
            if id.is_empty() {
                return Err("Missing todo id".to_string());
            }
            let title = p.get("title").and_then(Value::as_str).map(str::trim).unwrap_or("");
            if title.is_empty() {
                return Err("待办标题不能为空".to_string());
            }
            let start_date = p.get("startDate").and_then(Value::as_str).map(str::trim).unwrap_or("");
            if CivilDate::parse(start_date).is_none() {
                return Err(format!("无效的开始日期: {start_date}"));
            }

            let notes = p.get("notes").and_then(Value::as_str).unwrap_or("");
            let category = sanitize_category(p.get("category").and_then(Value::as_str).unwrap_or("work"));
            let priority = sanitize_priority(p.get("priority").and_then(Value::as_str).unwrap_or("medium"));
            let due_time = p.get("dueTime").and_then(Value::as_str).unwrap_or("").trim();
            let rec_type = sanitize_recurrence(
                p.get("recurrenceType").and_then(Value::as_str).unwrap_or("none"),
            );
            let rec_interval = p
                .get("recurrenceInterval")
                .and_then(Value::as_i64)
                .unwrap_or(1)
                .max(1);
            let rec_weekdays = weekdays_to_csv(p.get("recurrenceWeekdays"));
            let rec_end_date = p
                .get("recurrenceEndDate")
                .and_then(Value::as_str)
                .map(str::trim)
                .unwrap_or("");
            let reminder_enabled = if p
                .get("reminderEnabled")
                .and_then(Value::as_bool)
                .unwrap_or(false)
            {
                1
            } else {
                0
            };
            let reminder_minutes = p.get("reminderMinutes").and_then(Value::as_i64).unwrap_or(0).max(0);
            let color = p.get("color").and_then(Value::as_str).unwrap_or("");
            let ts = now_ms();

            let db = open_db(&api_update)?;
            ensure_schema(&db)?;
            db.run(
                "UPDATE todos SET title=?, notes=?, category=?, priority=?, start_date=?, due_time=?, recurrence_type=?, recurrence_interval=?, recurrence_weekdays=?, recurrence_end_date=?, reminder_enabled=?, reminder_minutes=?, color=?, updated_at=? WHERE id=?",
                &[
                    json!(title),
                    json!(notes),
                    json!(category),
                    json!(priority),
                    json!(start_date),
                    json!(due_time),
                    json!(rec_type),
                    json!(rec_interval),
                    json!(rec_weekdays),
                    json!(rec_end_date),
                    json!(reminder_enabled),
                    json!(reminder_minutes),
                    json!(color),
                    json!(ts),
                    json!(id),
                ],
            )?;

            if let Some(subtasks) = p.get("subtasks").and_then(Value::as_array) {
                db.run("DELETE FROM todo_subtasks WHERE todo_id = ?", &[json!(id)])?;
                for (idx, item) in subtasks.iter().enumerate() {
                    let st_title = item
                        .get("title")
                        .and_then(Value::as_str)
                        .or_else(|| item.as_str())
                        .map(str::trim)
                        .unwrap_or("");
                    if st_title.is_empty() {
                        continue;
                    }
                    let st_completed = if item.get("completed").and_then(Value::as_bool).unwrap_or(false)
                    {
                        1
                    } else {
                        0
                    };
                    let st_id = item
                        .get("id")
                        .and_then(Value::as_str)
                        .filter(|s| !s.trim().is_empty())
                        .map(String::from)
                        .unwrap_or_else(|| gen_id("sub"));
                    db.run(
                        "INSERT INTO todo_subtasks (id, todo_id, title, completed, sort_order) VALUES (?, ?, ?, ?, ?)",
                        &[json!(st_id), json!(id), json!(st_title), json!(st_completed), json!(idx as i64)],
                    )?;
                }
            }

            Ok(json!({ "ok": true, "id": id }))
        }));

    // 4. todo.delete
    let api_delete = obox.clone();
    ctx.subscriptions
        .push(obox.commands.register_command("todo.delete", move |args| {
            let p = args.first().cloned().unwrap_or_else(|| json!({}));
            let id = p.get("id").and_then(Value::as_str).unwrap_or("").trim();
            if id.is_empty() {
                return Err("Missing todo id".to_string());
            }
            let db = open_db(&api_delete)?;
            ensure_schema(&db)?;
            db.run("DELETE FROM todo_subtasks WHERE todo_id = ?", &[json!(id)])?;
            db.run("DELETE FROM todo_occurrences WHERE todo_id = ?", &[json!(id)])?;
            db.run("DELETE FROM todos WHERE id = ?", &[json!(id)])?;
            Ok(json!({ "ok": true }))
        }));

    // 5. todo.toggleOccurrence
    let api_toggle = obox.clone();
    ctx.subscriptions
        .push(obox.commands.register_command("todo.toggleOccurrence", move |args| {
            let p = args.first().cloned().unwrap_or_else(|| json!({}));
            let todo_id = p.get("todoId").and_then(Value::as_str).unwrap_or("").trim();
            let date = p.get("date").and_then(Value::as_str).unwrap_or("").trim();
            let completed = p.get("completed").and_then(Value::as_bool).unwrap_or(true);
            if todo_id.is_empty() || CivilDate::parse(date).is_none() {
                return Err("Invalid todoId or date".to_string());
            }
            let db = open_db(&api_toggle)?;
            ensure_schema(&db)?;
            let comp_int = if completed { 1 } else { 0 };
            let comp_at: Value = if completed { json!(now_ms()) } else { Value::Null };
            db.run(
                "INSERT INTO todo_occurrences (todo_id, occurrence_date, completed, completed_at, reminded) VALUES (?, ?, ?, ?, 0) ON CONFLICT(todo_id, occurrence_date) DO UPDATE SET completed = excluded.completed, completed_at = excluded.completed_at",
                &[json!(todo_id), json!(date), json!(comp_int), comp_at],
            )?;
            Ok(json!({ "ok": true, "todoId": todo_id, "date": date, "completed": completed }))
        }));

    // 6. Subtask CRUD
    let api_st_add = obox.clone();
    ctx.subscriptions
        .push(obox.commands.register_command("todo.addSubtask", move |args| {
            let p = args.first().cloned().unwrap_or_else(|| json!({}));
            let todo_id = p.get("todoId").and_then(Value::as_str).unwrap_or("").trim();
            let title = p.get("title").and_then(Value::as_str).unwrap_or("").trim();
            if todo_id.is_empty() || title.is_empty() {
                return Err("Invalid todoId or subtask title".to_string());
            }
            let db = open_db(&api_st_add)?;
            ensure_schema(&db)?;
            let id = gen_id("sub");
            db.run(
                "INSERT INTO todo_subtasks (id, todo_id, title, completed, sort_order) VALUES (?, ?, ?, 0, (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM todo_subtasks WHERE todo_id = ?))",
                &[json!(id), json!(todo_id), json!(title), json!(todo_id)],
            )?;
            Ok(json!({ "ok": true, "id": id }))
        }));

    let api_st_toggle = obox.clone();
    ctx.subscriptions
        .push(obox.commands.register_command("todo.toggleSubtask", move |args| {
            let p = args.first().cloned().unwrap_or_else(|| json!({}));
            let id = p.get("id").and_then(Value::as_str).unwrap_or("").trim();
            let completed = if p.get("completed").and_then(Value::as_bool).unwrap_or(false) {
                1
            } else {
                0
            };
            let db = open_db(&api_st_toggle)?;
            ensure_schema(&db)?;
            db.run("UPDATE todo_subtasks SET completed = ? WHERE id = ?", &[json!(completed), json!(id)])?;
            Ok(json!({ "ok": true }))
        }));

    let api_st_del = obox.clone();
    ctx.subscriptions
        .push(obox.commands.register_command("todo.deleteSubtask", move |args| {
            let p = args.first().cloned().unwrap_or_else(|| json!({}));
            let id = p.get("id").and_then(Value::as_str).unwrap_or("").trim();
            let db = open_db(&api_st_del)?;
            ensure_schema(&db)?;
            db.run("DELETE FROM todo_subtasks WHERE id = ?", &[json!(id)])?;
            Ok(json!({ "ok": true }))
        }));

    // 7. todo.stats
    let api_stats = obox.clone();
    ctx.subscriptions
        .push(obox.commands.register_command("todo.stats", move |args| {
            let p = args.first().cloned().unwrap_or_else(|| json!({}));
            let today = p.get("today").and_then(Value::as_str).unwrap_or("2026-01-01");
            let week_start = p.get("weekStart").and_then(Value::as_str).unwrap_or(today);
            let week_end = p.get("weekEnd").and_then(Value::as_str).unwrap_or(today);
            let month_start = p.get("monthStart").and_then(Value::as_str).unwrap_or(today);
            let month_end = p.get("monthEnd").and_then(Value::as_str).unwrap_or(today);

            let db = open_db(&api_stats)?;
            ensure_schema(&db)?;
            let (today_items, todos) = project_todos_in_range(&db, today, today, None, None, None, None)?;
            let (week_items, _) = project_todos_in_range(&db, week_start, week_end, None, None, None, None)?;
            let (month_items, _) = project_todos_in_range(&db, month_start, month_end, None, None, None, None)?;

            let today_done = today_items.iter().filter(|i| i.completed).count();
            let week_done = week_items.iter().filter(|i| i.completed).count();
            let month_done = month_items.iter().filter(|i| i.completed).count();
            let recurring_count = todos.iter().filter(|t| t.recurrence_type != "none").count();

            Ok(json!({
                "ok": true,
                "todayTotal": today_items.len(),
                "todayCompleted": today_done,
                "weekTotal": week_items.len(),
                "weekCompleted": week_done,
                "monthTotal": month_items.len(),
                "monthCompleted": month_done,
                "recurringCount": recurring_count,
                "totalSeries": todos.len()
            }))
        }));

    // 8. todo.triggerReminder (fires real bottom-right desktop notification via obox.window.show_notification)
    let api_remind = obox.clone();
    ctx.subscriptions
        .push(obox.commands.register_command("todo.triggerReminder", move |args| {
            let p = args.first().cloned().unwrap_or_else(|| json!({}));
            let todo_id = p.get("todoId").and_then(Value::as_str).unwrap_or("");
            let date = p.get("date").and_then(Value::as_str).unwrap_or("");
            let title = p.get("title").and_then(Value::as_str).unwrap_or("待办提醒");
            let subtitle = p.get("subtitle").and_then(Value::as_str).unwrap_or("待办事项提醒");
            let body = p.get("body").and_then(Value::as_str).unwrap_or("您有一项待办事件即将开始");
            let priority = p.get("priority").and_then(Value::as_str).unwrap_or("medium");
            let custom = p.get("custom").and_then(Value::as_bool).unwrap_or(false);

            let notif_id = if !todo_id.is_empty() && !date.is_empty() {
                format!("todo-remind:{todo_id}@{date}")
            } else {
                gen_id("todo-remind")
            };

            let opts = if custom {
                ShowNotificationOptions {
                    id: Some(notif_id),
                    title: Some(title.to_string()),
                    custom_html: Some(build_custom_reminder_html(title, subtitle, body, priority)),
                    width: Some(360),
                    height: Some(152),
                    duration_ms: Some(10_000),
                    source: Some(EXT_ID.to_string()),
                    ..Default::default()
                }
            } else {
                let tone = match priority {
                    "high" => "warning",
                    "low" => "success",
                    _ => "info",
                };
                ShowNotificationOptions {
                    id: Some(notif_id),
                    title: Some(title.to_string()),
                    subtitle: Some(subtitle.to_string()),
                    body: Some(body.to_string()),
                    tone: Some(tone.to_string()),
                    icon: Some("Bell".to_string()),
                    actions: Some(vec![
                        NotificationAction {
                            id: "snooze".to_string(),
                            label: "稍后提醒".to_string(),
                            primary: Some(false),
                        },
                        NotificationAction {
                            id: "complete".to_string(),
                            label: "标记完成".to_string(),
                            primary: Some(true),
                        },
                    ]),
                    duration_ms: Some(10_000),
                    source: Some(EXT_ID.to_string()),
                    ..Default::default()
                }
            };

            let id = api_remind.window.show_notification(&opts)?;
            Ok(json!({ "ok": true, "notificationId": id }))
        }));

    // 9. todo.checkDueReminders (polls due tasks for today and pushes bottom-right reminders)
    let api_check = obox.clone();
    ctx.subscriptions
        .push(obox.commands.register_command("todo.checkDueReminders", move |args| {
            let p = args.first().cloned().unwrap_or_else(|| json!({}));
            let today = p.get("today").and_then(Value::as_str).unwrap_or("");
            let now_time = p.get("nowTime").and_then(Value::as_str).unwrap_or("");
            if CivilDate::parse(today).is_none() || now_time.len() < 5 {
                return Ok(json!({ "ok": true, "triggered": 0 }));
            }
            let db = open_db(&api_check)?;
            ensure_schema(&db)?;
            let (items, _) = project_todos_in_range(&db, today, today, None, None, None, Some("active"))?;
            let mut triggered = 0u32;
            for item in items {
                if !item.reminder_enabled || item.reminded || item.due_time.is_empty() {
                    continue;
                }
                if item.due_time.as_str() <= now_time {
                    db.run(
                        "INSERT INTO todo_occurrences (todo_id, occurrence_date, completed, completed_at, reminded) VALUES (?, ?, 0, NULL, 1) ON CONFLICT(todo_id, occurrence_date) DO UPDATE SET reminded = 1",
                        &[json!(item.todo_id), json!(item.date)],
                    )?;
                    let subtitle = format!("{} {} · 待办提醒", item.date, item.due_time);
                    let body = if item.notes.is_empty() {
                        "已到计划时间，点击即可标记完成。".to_string()
                    } else {
                        item.notes.clone()
                    };
                    let opts = ShowNotificationOptions {
                        id: Some(format!("todo-remind:{}@{}", item.todo_id, item.date)),
                        title: Some(item.title.clone()),
                        subtitle: Some(subtitle),
                        body: Some(body),
                        tone: Some(if item.priority == "high" { "warning" } else { "info" }.to_string()),
                        icon: Some("Bell".to_string()),
                        actions: Some(vec![
                            NotificationAction {
                                id: "complete".to_string(),
                                label: "标记完成".to_string(),
                                primary: Some(true),
                            },
                        ]),
                        duration_ms: Some(12_000),
                        source: Some(EXT_ID.to_string()),
                        ..Default::default()
                    };
                    let _ = api_check.window.show_notification(&opts);
                    triggered += 1;
                }
            }
            Ok(json!({ "ok": true, "triggered": triggered }))
        }));

    Ok(json!({ "ready": true, "db": DB_NAME }))
}

fn deactivate_ext() {}

obox_export_extension!(activate_ext, deactivate_ext);
