mod date;

use date::{parse_weekdays, project_occurrences, CivilDate};
use obox_ext_sdk::{
    obox_export_extension, ExtensionContext, NotificationAction, OboxApi, ShowNotificationOptions,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

const EXT_ID: &str = "todo.community";
const LEGACY_DB_NAME: &str = "todo.db";
const STORAGE_DIR_NAME: &str = "storage";
const STORAGE_FILE_NAME: &str = "todos.json";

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
struct CategoryRecord {
    id: String,
    name: String,
    color: String,
    #[serde(default)]
    sort_order: i64,
    #[serde(default)]
    created_at: i64,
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
    #[serde(default)]
    subtasks: Vec<SubtaskRecord>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct OccurrenceState {
    completed: bool,
    completed_at: Option<i64>,
    reminded: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StorageDocument {
    version: u32,
    #[serde(default)]
    categories_initialized: bool,
    #[serde(default)]
    categories: Vec<CategoryRecord>,
    #[serde(default)]
    todos: Vec<TodoRecord>,
    #[serde(default)]
    occurrences: HashMap<String, OccurrenceState>,
}

impl Default for StorageDocument {
    fn default() -> Self {
        Self {
            version: 2,
            categories_initialized: true,
            categories: default_categories(),
            todos: Vec::new(),
            occurrences: HashMap::new(),
        }
    }
}

fn default_categories() -> Vec<CategoryRecord> {
    let ts = now_ms();
    vec![
        CategoryRecord {
            id: "work".to_string(),
            name: "工作".to_string(),
            color: "#3b82f6".to_string(),
            sort_order: 0,
            created_at: ts,
        },
        CategoryRecord {
            id: "personal".to_string(),
            name: "个人".to_string(),
            color: "#8b5cf6".to_string(),
            sort_order: 1,
            created_at: ts,
        },
        CategoryRecord {
            id: "study".to_string(),
            name: "学习".to_string(),
            color: "#06b6d4".to_string(),
            sort_order: 2,
            created_at: ts,
        },
        CategoryRecord {
            id: "health".to_string(),
            name: "健康".to_string(),
            color: "#10b981".to_string(),
            sort_order: 3,
            created_at: ts,
        },
        CategoryRecord {
            id: "other".to_string(),
            name: "其他".to_string(),
            color: "#94a3b8".to_string(),
            sort_order: 4,
            created_at: ts,
        },
    ]
}

fn sanitize_hex_color(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.starts_with('#') {
        let hex = &trimmed[1..];
        if (hex.len() == 6 || hex.len() == 3) && hex.chars().all(|c| c.is_ascii_hexdigit()) {
            return format!("#{}", hex.to_lowercase());
        }
    }
    "#3b82f6".to_string()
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

struct TodoStore {
    storage_dir: PathBuf,
    storage_file: PathBuf,
    doc: StorageDocument,
}

impl TodoStore {
    fn open_at(base_dir: &Path) -> Result<Self, String> {
        let storage_dir = base_dir.join(STORAGE_DIR_NAME);
        fs::create_dir_all(&storage_dir)
            .map_err(|e| format!("Failed to create storage directory: {e}"))?;
        let storage_file = storage_dir.join(STORAGE_FILE_NAME);
        let mut doc = if storage_file.is_file() {
            let raw = fs::read_to_string(&storage_file)
                .map_err(|e| format!("Failed to read storage file: {e}"))?;
            serde_json::from_str::<StorageDocument>(&raw).unwrap_or_default()
        } else {
            StorageDocument::default()
        };
        if !doc.categories_initialized && doc.categories.is_empty() {
            doc.categories = default_categories();
            doc.categories_initialized = true;
        }
        doc.version = 2;
        Ok(Self {
            storage_dir,
            storage_file,
            doc,
        })
    }

    fn save(&self) -> Result<(), String> {
        fs::create_dir_all(&self.storage_dir)
            .map_err(|e| format!("Failed to ensure storage directory: {e}"))?;
        let payload = serde_json::to_string_pretty(&self.doc)
            .map_err(|e| format!("Failed to serialize todo storage: {e}"))?;
        let tmp_file = self.storage_dir.join(format!(
            "{STORAGE_FILE_NAME}.{}.tmp",
            ID_SEQ.fetch_add(1, Ordering::Relaxed)
        ));
        fs::write(&tmp_file, payload.as_bytes())
            .map_err(|e| format!("Failed to write temporary storage file: {e}"))?;
        if fs::rename(&tmp_file, &self.storage_file).is_err() {
            // Fallback for Windows when target file is concurrently scanned
            fs::write(&self.storage_file, payload.as_bytes())
                .map_err(|e| format!("Failed to persist storage file: {e}"))?;
            let _ = fs::remove_file(&tmp_file);
        }
        Ok(())
    }

    fn occ_key(todo_id: &str, date: &str) -> String {
        format!("{todo_id}@{date}")
    }

    fn resolve_category(&self, raw: &str) -> String {
        let trimmed = raw.trim();
        if !trimmed.is_empty() {
            if self.doc.categories.iter().any(|c| c.id == trimmed) {
                return trimmed.to_string();
            }
            return trimmed.to_string();
        }
        self.doc
            .categories
            .first()
            .map(|c| c.id.clone())
            .unwrap_or_else(|| "other".to_string())
    }

    /// Checks whether a single todo record still has any unfinished occurrence.
    fn is_todo_unfinished(&self, todo: &TodoRecord, today_opt: Option<CivilDate>) -> bool {
        if todo.recurrence_type.is_empty() || todo.recurrence_type == "none" {
            let key = Self::occ_key(&todo.id, &todo.start_date);
            return !self
                .doc
                .occurrences
                .get(&key)
                .map(|o| o.completed)
                .unwrap_or(false);
        }

        // Recurring task:
        let Some(start) = CivilDate::parse(&todo.start_date) else {
            return true;
        };
        let end_opt = if todo.recurrence_end_date.trim().is_empty() {
            None
        } else {
            CivilDate::parse(&todo.recurrence_end_date)
        };
        let Some(end) = end_opt else {
            // Open-ended recurring task always has active/upcoming occurrences
            return true;
        };
        if end < start {
            return false;
        }
        // If span exceeds projection cap and end date is today or future, treat as unfinished
        if end.to_epoch_days() - start.to_epoch_days() > 400
            && today_opt.map(|td| end >= td).unwrap_or(true)
        {
            return true;
        }
        let dates = project_occurrences(
            start,
            start,
            end,
            &todo.recurrence_type,
            todo.recurrence_interval,
            &todo.recurrence_weekdays,
            Some(end),
        );
        for d in dates {
            let key = Self::occ_key(&todo.id, &d.format());
            let completed = self
                .doc
                .occurrences
                .get(&key)
                .map(|o| o.completed)
                .unwrap_or(false);
            if !completed {
                return true;
            }
        }
        false
    }

    fn count_unfinished_in_category(&self, category_id: &str, today_str: Option<&str>) -> usize {
        let today_opt = today_str.and_then(CivilDate::parse);
        self.doc
            .todos
            .iter()
            .filter(|t| t.category == category_id && self.is_todo_unfinished(t, today_opt))
            .count()
    }

    fn all_category_unfinished_counts(&self, today_str: Option<&str>) -> HashMap<String, usize> {
        let today_opt = today_str.and_then(CivilDate::parse);
        let mut counts: HashMap<String, usize> = HashMap::new();
        for cat in &self.doc.categories {
            counts.insert(cat.id.clone(), 0);
        }
        for todo in &self.doc.todos {
            if self.is_todo_unfinished(todo, today_opt) {
                *counts.entry(todo.category.clone()).or_insert(0) += 1;
            }
        }
        counts
    }

    fn matches_filters(
        todo: &TodoRecord,
        q: &str,
        category: Option<&str>,
        priority: Option<&str>,
    ) -> bool {
        if let Some(cat) = category {
            if !cat.is_empty() && cat != "all" && todo.category != cat {
                return false;
            }
        }
        if let Some(pri) = priority {
            if !pri.is_empty() && pri != "all" && todo.priority != pri {
                return false;
            }
        }
        if !q.is_empty() {
            let hay = format!(
                "{} {} {}",
                todo.title.to_lowercase(),
                todo.notes.to_lowercase(),
                todo.subtasks
                    .iter()
                    .map(|s| s.title.to_lowercase())
                    .collect::<Vec<_>>()
                    .join(" ")
            );
            if !hay.contains(q) {
                return false;
            }
        }
        true
    }

    fn project_in_range(
        &self,
        start_str: &str,
        end_str: &str,
        search: Option<&str>,
        category: Option<&str>,
        priority: Option<&str>,
        status_filter: Option<&str>,
    ) -> Result<(Vec<OccurrenceItem>, Vec<TodoRecord>), String> {
        let range_start =
            CivilDate::parse(start_str).ok_or_else(|| format!("Invalid startDate: {start_str}"))?;
        let range_end =
            CivilDate::parse(end_str).ok_or_else(|| format!("Invalid endDate: {end_str}"))?;
        let q = search.unwrap_or("").trim().to_lowercase();
        let mut items = Vec::new();
        for todo in &self.doc.todos {
            if !Self::matches_filters(todo, &q, category, priority) {
                continue;
            }
            let Some(start) = CivilDate::parse(&todo.start_date) else {
                continue;
            };
            let end_date = if todo.recurrence_end_date.is_empty() {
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
                let key = Self::occ_key(&todo.id, &date_str);
                let occ = self.doc.occurrences.get(&key);
                let completed = occ.map(|o| o.completed).unwrap_or(false);
                let reminded = occ.map(|o| o.reminded).unwrap_or(false);
                if let Some(sf) = status_filter {
                    if sf == "active" && completed {
                        continue;
                    }
                    if sf == "completed" && !completed {
                        continue;
                    }
                }
                items.push(OccurrenceItem {
                    occurrence_key: key,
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
                    let ta = if a.due_time.is_empty() {
                        "99:99"
                    } else {
                        a.due_time.as_str()
                    };
                    let tb = if b.due_time.is_empty() {
                        "99:99"
                    } else {
                        b.due_time.as_str()
                    };
                    ta.cmp(tb)
                })
                .then_with(|| priority_rank(&a.priority).cmp(&priority_rank(&b.priority)))
        });
        Ok((items, self.doc.todos.clone()))
    }

    fn project_overdue_before(
        &self,
        before_str: &str,
        search: Option<&str>,
        category: Option<&str>,
        priority: Option<&str>,
    ) -> Vec<OccurrenceItem> {
        let Some(before_date) = CivilDate::parse(before_str) else {
            return Vec::new();
        };
        let q = search.unwrap_or("").trim().to_lowercase();
        let mut out = Vec::new();
        for todo in &self.doc.todos {
            if !todo.recurrence_type.is_empty() && todo.recurrence_type != "none" {
                continue;
            }
            if !Self::matches_filters(todo, &q, category, priority) {
                continue;
            }
            let Some(start) = CivilDate::parse(&todo.start_date) else {
                continue;
            };
            if start >= before_date {
                continue;
            }
            let date_str = start.format();
            let key = Self::occ_key(&todo.id, &date_str);
            let occ = self.doc.occurrences.get(&key);
            let completed = occ.map(|o| o.completed).unwrap_or(false);
            if completed {
                continue;
            }
            let reminded = occ.map(|o| o.reminded).unwrap_or(false);
            out.push(OccurrenceItem {
                occurrence_key: key,
                todo_id: todo.id.clone(),
                date: date_str,
                completed: false,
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
        out.sort_by(|a, b| {
            a.date
                .cmp(&b.date)
                .then_with(|| priority_rank(&a.priority).cmp(&priority_rank(&b.priority)))
        });
        out
    }
}

fn val_str(row: &Value, key: &str, default: &str) -> String {
    row.get(key)
        .and_then(Value::as_str)
        .map(String::from)
        .unwrap_or_else(|| default.to_string())
}

fn val_i64(row: &Value, key: &str, default: i64) -> i64 {
    row.get(key).and_then(Value::as_i64).unwrap_or(default)
}

fn val_bool(row: &Value, key: &str) -> bool {
    match row.get(key) {
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(n)) => n.as_i64().unwrap_or(0) != 0,
        _ => false,
    }
}

/// One-time migration from legacy `<extensionDir>/data/todo.db` into `<extensionDir>/storage/todos.json`
fn try_migrate_legacy_sqlite(base_dir: &Path, obox: &OboxApi, store: &mut TodoStore) {
    if store.storage_file.is_file() || !store.doc.todos.is_empty() {
        return;
    }
    let legacy_db = base_dir.join("data").join(LEGACY_DB_NAME);
    if !legacy_db.is_file() {
        return;
    }
    let Ok(db) = obox.db.open(EXT_ID, Some(LEGACY_DB_NAME)) else {
        return;
    };
    let Ok(todo_rows) = db.query("SELECT * FROM todos ORDER BY created_at DESC", &[]) else {
        return;
    };
    if todo_rows.is_empty() {
        return;
    }
    let mut subtasks_by_todo: HashMap<String, Vec<SubtaskRecord>> = HashMap::new();
    if let Ok(sub_rows) = db.query(
        "SELECT id, todo_id, title, completed, sort_order FROM todo_subtasks ORDER BY sort_order ASC",
        &[],
    ) {
        for r in sub_rows {
            let tid = val_str(&r, "todo_id", "");
            if tid.is_empty() {
                continue;
            }
            subtasks_by_todo.entry(tid.clone()).or_default().push(SubtaskRecord {
                id: val_str(&r, "id", ""),
                todo_id: tid,
                title: val_str(&r, "title", ""),
                completed: val_bool(&r, "completed"),
                sort_order: val_i64(&r, "sort_order", 0),
            });
        }
    }
    for r in todo_rows {
        let id = val_str(&r, "id", "");
        if id.is_empty() {
            continue;
        }
        let subtasks = subtasks_by_todo.remove(&id).unwrap_or_default();
        let cat = store.resolve_category(&val_str(&r, "category", "work"));
        store.doc.todos.push(TodoRecord {
            id,
            title: val_str(&r, "title", ""),
            notes: val_str(&r, "notes", ""),
            category: cat,
            priority: sanitize_priority(&val_str(&r, "priority", "medium")).to_string(),
            start_date: val_str(&r, "start_date", ""),
            due_time: val_str(&r, "due_time", ""),
            recurrence_type: sanitize_recurrence(&val_str(&r, "recurrence_type", "none"))
                .to_string(),
            recurrence_interval: val_i64(&r, "recurrence_interval", 1).max(1),
            recurrence_weekdays: parse_weekdays(&val_str(&r, "recurrence_weekdays", "")),
            recurrence_end_date: val_str(&r, "recurrence_end_date", ""),
            reminder_enabled: val_bool(&r, "reminder_enabled"),
            reminder_minutes: val_i64(&r, "reminder_minutes", 0).max(0),
            color: val_str(&r, "color", ""),
            created_at: val_i64(&r, "created_at", now_ms()),
            updated_at: val_i64(&r, "updated_at", now_ms()),
            subtasks,
        });
    }
    if let Ok(occ_rows) = db.query(
        "SELECT todo_id, occurrence_date, completed, completed_at, reminded FROM todo_occurrences",
        &[],
    ) {
        for r in occ_rows {
            let tid = val_str(&r, "todo_id", "");
            let dt = val_str(&r, "occurrence_date", "");
            if tid.is_empty() || dt.is_empty() {
                continue;
            }
            let key = TodoStore::occ_key(&tid, &dt);
            store.doc.occurrences.insert(
                key,
                OccurrenceState {
                    completed: val_bool(&r, "completed"),
                    completed_at: r.get("completed_at").and_then(Value::as_i64),
                    reminded: val_bool(&r, "reminded"),
                },
            );
        }
    }
    let _ = store.save();
}

fn priority_rank(p: &str) -> u8 {
    match p {
        "high" => 0,
        "medium" => 1,
        _ => 2,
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

fn parse_weekdays_val(val: Option<&Value>) -> Vec<u32> {
    match val {
        Some(Value::Array(arr)) => {
            let mut nums: Vec<u32> = arr
                .iter()
                .filter_map(|v| v.as_u64().map(|n| n as u32))
                .filter(|d| (1..=7).contains(d))
                .collect();
            nums.sort_unstable();
            nums.dedup();
            nums
        }
        Some(Value::String(s)) => parse_weekdays(s),
        _ => Vec::new(),
    }
}

fn parse_subtasks_val(todo_id: &str, val: Option<&Value>) -> Vec<SubtaskRecord> {
    let mut out = Vec::new();
    let Some(arr) = val.and_then(Value::as_array) else {
        return out;
    };
    for (idx, item) in arr.iter().enumerate() {
        let st_title = item
            .get("title")
            .and_then(Value::as_str)
            .map(str::trim)
            .unwrap_or("");
        if st_title.is_empty() {
            continue;
        }
        let st_completed = item
            .get("completed")
            .and_then(Value::as_bool)
            .unwrap_or(false);
        let st_id = item
            .get("id")
            .and_then(Value::as_str)
            .filter(|s| !s.trim().is_empty())
            .map(String::from)
            .unwrap_or_else(|| gen_id("sub"));
        out.push(SubtaskRecord {
            id: st_id,
            todo_id: todo_id.to_string(),
            title: st_title.to_string(),
            completed: st_completed,
            sort_order: idx as i64,
        });
    }
    out
}

fn parse_hhmm_minutes(s: &str) -> Option<i64> {
    let trimmed = s.trim();
    let mut parts = trimmed.split(':');
    let h: i64 = parts.next()?.parse().ok()?;
    let m: i64 = parts.next()?.parse().ok()?;
    if !(0..=23).contains(&h) || !(0..=59).contains(&m) {
        return None;
    }
    Some(h * 60 + m)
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
        r#"<div style="box-sizing:border-box;width:100%;height:100%;padding:14px 16px;display:flex;flex-direction:column;justify-content:space-between;background:var(--wb-surface-elevated,#1b1f27);color:var(--wb-text,#eef1f6);border-left:4px solid {accent};">  <div>    <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;padding-right:24px;">      <span style="display:inline-block;padding:2px 7px;border-radius:4px;font-size:10px;font-weight:600;background:{accent}22;color:{accent};">{badge}</span>      <span style="font-size:11px;color:var(--wb-text-muted,#8b949e);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">{sub}</span>    </div>    <div style="font-size:13px;font-weight:600;line-height:1.35;margin-bottom:4px;">{ttl}</div>    <div style="font-size:11.5px;color:var(--wb-text-secondary,#b1bac4);line-height:1.45;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">{bdy}</div>  </div>  <div style="display:flex;align-items:center;justify-content:flex-end;gap:8px;margin-top:8px;">    <button onclick="window.oboxNotification && window.oboxNotification.close()" style="border:1px solid var(--wb-border-strong,#353c48);background:var(--wb-surface,#21262d);color:var(--wb-text,#eef1f6);border-radius:6px;padding:4px 10px;font-size:11px;cursor:pointer;outline:none;">稍后</button>    <button onclick="window.oboxNotification && (window.oboxNotification.emitAction('complete'), window.oboxNotification.close())" style="border:none;background:{accent};color:#ffffff;border-radius:6px;padding:4px 12px;font-size:11px;font-weight:600;cursor:pointer;outline:none;">标记完成</button>  </div></div>"#,
        accent = accent,
        badge = badge,
        sub = escape_html(subtitle),
        ttl = escape_html(title),
        bdy = escape_html(body),
    )
}

fn lock_store(store: &Arc<Mutex<TodoStore>>) -> Result<std::sync::MutexGuard<'_, TodoStore>, String> {
    store
        .lock()
        .map_err(|_| "Todo storage lock poisoned".to_string())
}

fn activate_ext(ctx: &mut ExtensionContext, obox: &OboxApi) -> Result<Value, String> {
    let base_dir = if !ctx.extension_path.trim().is_empty() {
        PathBuf::from(ctx.extension_path.trim())
    } else if !ctx.global_storage_path.trim().is_empty() {
        PathBuf::from(ctx.global_storage_path.trim())
    } else {
        std::env::temp_dir().join("obox-todo")
    };
    let mut initial_store = TodoStore::open_at(&base_dir)?;
    try_migrate_legacy_sqlite(&base_dir, obox, &mut initial_store);
    if !initial_store.storage_file.is_file() {
        initial_store.save()?;
    }
    let storage_file_str = initial_store.storage_file.to_string_lossy().into_owned();
    ctx.logger.info(&format!(
        "Todo Planner backend activated (storage: {storage_file_str})"
    ));

    let shared = Arc::new(Mutex::new(initial_store));

    // 1. todo.listRange
    let st_list = Arc::clone(&shared);
    ctx.subscriptions
        .push(obox.commands.register_command("todo.listRange", move |args| {
            let p = args.first().cloned().unwrap_or_else(|| json!({}));
            let start_date = p.get("startDate").and_then(Value::as_str).unwrap_or("2026-01-01");
            let end_date = p.get("endDate").and_then(Value::as_str).unwrap_or("2026-12-31");
            let search = p.get("search").and_then(Value::as_str);
            let category = p.get("category").and_then(Value::as_str);
            let priority = p.get("priority").and_then(Value::as_str);
            let status = p.get("status").and_then(Value::as_str);
            let include_overdue_before = p.get("includeOverdueBefore").and_then(Value::as_str);
            let today = p.get("today").and_then(Value::as_str);
            let guard = lock_store(&st_list)?;
            let (items, todos) =
                guard.project_in_range(start_date, end_date, search, category, priority, status)?;
            let overdue_items = if let Some(before) = include_overdue_before {
                if status == Some("completed") {
                    Vec::new()
                } else {
                    guard.project_overdue_before(before, search, category, priority)
                }
            } else {
                Vec::new()
            };
            let unfinished_counts = guard.all_category_unfinished_counts(today);
            Ok(json!({
                "ok": true,
                "items": items,
                "overdueItems": overdue_items,
                "todos": todos,
                "categories": guard.doc.categories,
                "categoryUnfinishedCounts": unfinished_counts
            }))
        }));

    // 2. todo.create
    let st_create = Arc::clone(&shared);
    ctx.subscriptions
        .push(obox.commands.register_command("todo.create", move |args| {
            let p = args.first().cloned().unwrap_or_else(|| json!({}));
            let title = p.get("title").and_then(Value::as_str).map(str::trim).unwrap_or("");
            if title.is_empty() {
                return Err("待办标题不能为空".to_string());
            }
            let start_date = p.get("startDate").and_then(Value::as_str).map(str::trim).unwrap_or("");
            if CivilDate::parse(start_date).is_none() {
                return Err(format!("无效的开始日期: {start_date}"));
            }
            let id = gen_id("todo");
            let ts = now_ms();
            let mut guard = lock_store(&st_create)?;
            let category = guard.resolve_category(
                p.get("category").and_then(Value::as_str).unwrap_or(""),
            );
            let record = TodoRecord {
                id: id.clone(),
                title: title.to_string(),
                notes: p.get("notes").and_then(Value::as_str).unwrap_or("").to_string(),
                category,
                priority: sanitize_priority(
                    p.get("priority").and_then(Value::as_str).unwrap_or("medium"),
                )
                .to_string(),
                start_date: start_date.to_string(),
                due_time: p.get("dueTime").and_then(Value::as_str).unwrap_or("").trim().to_string(),
                recurrence_type: sanitize_recurrence(
                    p.get("recurrenceType").and_then(Value::as_str).unwrap_or("none"),
                )
                .to_string(),
                recurrence_interval: p
                    .get("recurrenceInterval")
                    .and_then(Value::as_i64)
                    .unwrap_or(1)
                    .max(1),
                recurrence_weekdays: parse_weekdays_val(p.get("recurrenceWeekdays")),
                recurrence_end_date: p
                    .get("recurrenceEndDate")
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .unwrap_or("")
                    .to_string(),
                reminder_enabled: p
                    .get("reminderEnabled")
                    .and_then(Value::as_bool)
                    .unwrap_or(false),
                reminder_minutes: p
                    .get("reminderMinutes")
                    .and_then(Value::as_i64)
                    .unwrap_or(0)
                    .max(0),
                color: p.get("color").and_then(Value::as_str).unwrap_or("").to_string(),
                created_at: ts,
                updated_at: ts,
                subtasks: parse_subtasks_val(&id, p.get("subtasks")),
            };
            guard.doc.todos.insert(0, record);
            guard.save()?;
            Ok(json!({ "ok": true, "id": id }))
        }));

    // 3. todo.update
    let st_update = Arc::clone(&shared);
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
            let mut guard = lock_store(&st_update)?;
            let resolved_category = guard.resolve_category(
                p.get("category").and_then(Value::as_str).unwrap_or(""),
            );
            let Some(todo) = guard.doc.todos.iter_mut().find(|t| t.id == id) else {
                return Err(format!("Todo not found: {id}"));
            };
            todo.title = title.to_string();
            todo.notes = p.get("notes").and_then(Value::as_str).unwrap_or("").to_string();
            todo.category = resolved_category;
            todo.priority = sanitize_priority(
                p.get("priority").and_then(Value::as_str).unwrap_or("medium"),
            )
            .to_string();
            todo.start_date = start_date.to_string();
            todo.due_time = p.get("dueTime").and_then(Value::as_str).unwrap_or("").trim().to_string();
            todo.recurrence_type = sanitize_recurrence(
                p.get("recurrenceType").and_then(Value::as_str).unwrap_or("none"),
            )
            .to_string();
            todo.recurrence_interval = p
                .get("recurrenceInterval")
                .and_then(Value::as_i64)
                .unwrap_or(1)
                .max(1);
            todo.recurrence_weekdays = parse_weekdays_val(p.get("recurrenceWeekdays"));
            todo.recurrence_end_date = p
                .get("recurrenceEndDate")
                .and_then(Value::as_str)
                .map(str::trim)
                .unwrap_or("")
                .to_string();
            todo.reminder_enabled = p
                .get("reminderEnabled")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            todo.reminder_minutes = p
                .get("reminderMinutes")
                .and_then(Value::as_i64)
                .unwrap_or(0)
                .max(0);
            todo.color = p.get("color").and_then(Value::as_str).unwrap_or("").to_string();
            todo.updated_at = now_ms();
            if p.get("subtasks").is_some() {
                todo.subtasks = parse_subtasks_val(id, p.get("subtasks"));
            }
            guard.save()?;
            Ok(json!({ "ok": true, "id": id }))
        }));

    // 4. todo.delete
    let st_delete = Arc::clone(&shared);
    ctx.subscriptions
        .push(obox.commands.register_command("todo.delete", move |args| {
            let p = args.first().cloned().unwrap_or_else(|| json!({}));
            let id = p.get("id").and_then(Value::as_str).unwrap_or("").trim();
            if id.is_empty() {
                return Err("Missing todo id".to_string());
            }
            let prefix = format!("{id}@");
            let mut guard = lock_store(&st_delete)?;
            guard.doc.todos.retain(|t| t.id != id);
            guard.doc.occurrences.retain(|k, _| !k.starts_with(&prefix));
            guard.save()?;
            Ok(json!({ "ok": true }))
        }));

    // 5. todo.toggleOccurrence
    let st_toggle = Arc::clone(&shared);
    ctx.subscriptions
        .push(obox.commands.register_command("todo.toggleOccurrence", move |args| {
            let p = args.first().cloned().unwrap_or_else(|| json!({}));
            let todo_id = p.get("todoId").and_then(Value::as_str).unwrap_or("").trim();
            let date = p.get("date").and_then(Value::as_str).unwrap_or("").trim();
            let completed = p.get("completed").and_then(Value::as_bool).unwrap_or(true);
            if todo_id.is_empty() || CivilDate::parse(date).is_none() {
                return Err("Invalid todoId or date".to_string());
            }
            let key = TodoStore::occ_key(todo_id, date);
            let mut guard = lock_store(&st_toggle)?;
            let entry = guard.doc.occurrences.entry(key).or_default();
            entry.completed = completed;
            entry.completed_at = if completed { Some(now_ms()) } else { None };
            guard.save()?;
            Ok(json!({ "ok": true, "todoId": todo_id, "date": date, "completed": completed }))
        }));

    // 6. Subtask CRUD
    let st_sub_add = Arc::clone(&shared);
    ctx.subscriptions
        .push(obox.commands.register_command("todo.addSubtask", move |args| {
            let p = args.first().cloned().unwrap_or_else(|| json!({}));
            let todo_id = p.get("todoId").and_then(Value::as_str).unwrap_or("").trim();
            let title = p.get("title").and_then(Value::as_str).unwrap_or("").trim();
            if todo_id.is_empty() || title.is_empty() {
                return Err("Invalid todoId or subtask title".to_string());
            }
            let sub_id = gen_id("sub");
            let mut guard = lock_store(&st_sub_add)?;
            let Some(todo) = guard.doc.todos.iter_mut().find(|t| t.id == todo_id) else {
                return Err(format!("Todo not found: {todo_id}"));
            };
            let next_order = todo.subtasks.iter().map(|s| s.sort_order).max().unwrap_or(-1) + 1;
            todo.subtasks.push(SubtaskRecord {
                id: sub_id.clone(),
                todo_id: todo_id.to_string(),
                title: title.to_string(),
                completed: false,
                sort_order: next_order,
            });
            todo.updated_at = now_ms();
            guard.save()?;
            Ok(json!({ "ok": true, "id": sub_id }))
        }));

    let st_sub_toggle = Arc::clone(&shared);
    ctx.subscriptions
        .push(obox.commands.register_command("todo.toggleSubtask", move |args| {
            let p = args.first().cloned().unwrap_or_else(|| json!({}));
            let id = p.get("id").and_then(Value::as_str).unwrap_or("").trim();
            let completed = p.get("completed").and_then(Value::as_bool).unwrap_or(false);
            let mut guard = lock_store(&st_sub_toggle)?;
            for todo in &mut guard.doc.todos {
                if let Some(sub) = todo.subtasks.iter_mut().find(|s| s.id == id) {
                    sub.completed = completed;
                    todo.updated_at = now_ms();
                    break;
                }
            }
            guard.save()?;
            Ok(json!({ "ok": true }))
        }));

    let st_sub_del = Arc::clone(&shared);
    ctx.subscriptions
        .push(obox.commands.register_command("todo.deleteSubtask", move |args| {
            let p = args.first().cloned().unwrap_or_else(|| json!({}));
            let id = p.get("id").and_then(Value::as_str).unwrap_or("").trim();
            let mut guard = lock_store(&st_sub_del)?;
            for todo in &mut guard.doc.todos {
                let before = todo.subtasks.len();
                todo.subtasks.retain(|s| s.id != id);
                if todo.subtasks.len() != before {
                    todo.updated_at = now_ms();
                    break;
                }
            }
            guard.save()?;
            Ok(json!({ "ok": true }))
        }));

    // 6.5 Category CRUD (with unfinished-task delete guard)
    let st_cat_list = Arc::clone(&shared);
    ctx.subscriptions
        .push(obox.commands.register_command("todo.listCategories", move |args| {
            let p = args.first().cloned().unwrap_or_else(|| json!({}));
            let today = p.get("today").and_then(Value::as_str);
            let guard = lock_store(&st_cat_list)?;
            let counts = guard.all_category_unfinished_counts(today);
            Ok(json!({
                "ok": true,
                "categories": guard.doc.categories,
                "unfinishedCounts": counts
            }))
        }));

    let st_cat_create = Arc::clone(&shared);
    ctx.subscriptions
        .push(obox.commands.register_command("todo.createCategory", move |args| {
            let p = args.first().cloned().unwrap_or_else(|| json!({}));
            let name = p.get("name").and_then(Value::as_str).map(str::trim).unwrap_or("");
            if name.is_empty() {
                return Err("分类名称不能为空".to_string());
            }
            let color = sanitize_hex_color(
                p.get("color").and_then(Value::as_str).unwrap_or("#3b82f6"),
            );
            let mut guard = lock_store(&st_cat_create)?;
            let lower = name.to_lowercase();
            if guard
                .doc
                .categories
                .iter()
                .any(|c| c.name.trim().to_lowercase() == lower)
            {
                return Err("已存在同名分类".to_string());
            }
            let next_order = guard
                .doc
                .categories
                .iter()
                .map(|c| c.sort_order)
                .max()
                .unwrap_or(-1)
                + 1;
            let cat = CategoryRecord {
                id: gen_id("cat"),
                name: name.to_string(),
                color,
                sort_order: next_order,
                created_at: now_ms(),
            };
            guard.doc.categories.push(cat.clone());
            guard.doc.categories_initialized = true;
            guard.save()?;
            Ok(json!({
                "ok": true,
                "category": cat,
                "categories": guard.doc.categories
            }))
        }));

    let st_cat_update = Arc::clone(&shared);
    ctx.subscriptions
        .push(obox.commands.register_command("todo.updateCategory", move |args| {
            let p = args.first().cloned().unwrap_or_else(|| json!({}));
            let id = p.get("id").and_then(Value::as_str).unwrap_or("").trim();
            if id.is_empty() {
                return Err("Missing category id".to_string());
            }
            let name_opt = p
                .get("name")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty());
            let color_opt = p
                .get("color")
                .and_then(Value::as_str)
                .map(sanitize_hex_color);
            let mut guard = lock_store(&st_cat_update)?;
            if let Some(new_name) = name_opt {
                let lower = new_name.to_lowercase();
                if guard
                    .doc
                    .categories
                    .iter()
                    .any(|c| c.id != id && c.name.trim().to_lowercase() == lower)
                {
                    return Err("已存在同名分类".to_string());
                }
            }
            let Some(cat) = guard.doc.categories.iter_mut().find(|c| c.id == id) else {
                return Err(format!("Category not found: {id}"));
            };
            if let Some(new_name) = name_opt {
                cat.name = new_name.to_string();
            }
            if let Some(new_color) = color_opt {
                cat.color = new_color;
            }
            let updated = cat.clone();
            guard.save()?;
            Ok(json!({
                "ok": true,
                "category": updated,
                "categories": guard.doc.categories
            }))
        }));

    let st_cat_delete = Arc::clone(&shared);
    ctx.subscriptions
        .push(obox.commands.register_command("todo.deleteCategory", move |args| {
            let p = args.first().cloned().unwrap_or_else(|| json!({}));
            let id = p.get("id").and_then(Value::as_str).unwrap_or("").trim();
            let today = p.get("today").and_then(Value::as_str);
            if id.is_empty() {
                return Err("Missing category id".to_string());
            }
            let mut guard = lock_store(&st_cat_delete)?;
            if !guard.doc.categories.iter().any(|c| c.id == id) {
                return Err(format!("Category not found: {id}"));
            }
            let unfinished = guard.count_unfinished_in_category(id, today);
            if unfinished > 0 {
                return Ok(json!({
                    "ok": false,
                    "blocked": true,
                    "unfinishedCount": unfinished,
                    "error": format!("该分类下仍有 {unfinished} 项未完成事项，禁止删除")
                }));
            }
            guard.doc.categories.retain(|c| c.id != id);
            guard.doc.categories_initialized = true;
            guard.save()?;
            Ok(json!({
                "ok": true,
                "deletedId": id,
                "categories": guard.doc.categories
            }))
        }));

    // 7. todo.stats
    let st_stats = Arc::clone(&shared);
    ctx.subscriptions
        .push(obox.commands.register_command("todo.stats", move |args| {
            let p = args.first().cloned().unwrap_or_else(|| json!({}));
            let today = p.get("today").and_then(Value::as_str).unwrap_or("2026-01-01");
            let week_start = p.get("weekStart").and_then(Value::as_str).unwrap_or(today);
            let week_end = p.get("weekEnd").and_then(Value::as_str).unwrap_or(today);
            let month_start = p.get("monthStart").and_then(Value::as_str).unwrap_or(today);
            let month_end = p.get("monthEnd").and_then(Value::as_str).unwrap_or(today);
            let guard = lock_store(&st_stats)?;
            let (today_items, todos) = guard.project_in_range(today, today, None, None, None, None)?;
            let (week_items, _) = guard.project_in_range(week_start, week_end, None, None, None, None)?;
            let (month_items, _) = guard.project_in_range(month_start, month_end, None, None, None, None)?;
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

    // 8. todo.triggerReminder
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

    // 9. todo.checkDueReminders
    let st_check = Arc::clone(&shared);
    let api_check = obox.clone();
    ctx.subscriptions
        .push(obox.commands.register_command("todo.checkDueReminders", move |args| {
            let p = args.first().cloned().unwrap_or_else(|| json!({}));
            let today = p.get("today").and_then(Value::as_str).unwrap_or("");
            let now_time = p.get("nowTime").and_then(Value::as_str).unwrap_or("");
            let skip_host_dispatch = p
                .get("skipHostDispatch")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            let Some(now_mins) = parse_hhmm_minutes(now_time) else {
                return Ok(json!({ "ok": true, "triggered": 0, "items": [] }));
            };
            if CivilDate::parse(today).is_none() {
                return Ok(json!({ "ok": true, "triggered": 0, "items": [] }));
            }
            let due_items: Vec<OccurrenceItem> = {
                let mut guard = lock_store(&st_check)?;
                let (items, _) = guard.project_in_range(today, today, None, None, None, Some("active"))?;
                let mut picked = Vec::new();
                for item in items {
                    if !item.reminder_enabled || item.reminded || item.due_time.is_empty() {
                        continue;
                    }
                    let Some(due_mins) = parse_hhmm_minutes(&item.due_time) else {
                        continue;
                    };
                    let trigger_mins = (due_mins - item.reminder_minutes.max(0)).max(0);
                    if now_mins >= trigger_mins {
                        let key = TodoStore::occ_key(&item.todo_id, &item.date);
                        guard.doc.occurrences.entry(key).or_default().reminded = true;
                        picked.push(item);
                    }
                }
                if !picked.is_empty() {
                    guard.save()?;
                }
                picked
            };
            let mut triggered = 0u32;
            if !skip_host_dispatch {
                for item in &due_items {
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
                        duration_ms: Some(12_000),
                        source: Some(EXT_ID.to_string()),
                        ..Default::default()
                    };
                    let _ = api_check.window.show_notification(&opts);
                    triggered += 1;
                }
            } else {
                triggered = due_items.len() as u32;
            }
            Ok(json!({ "ok": true, "triggered": triggered, "items": due_items }))
        }));

    // 10. todo.getStorageInfo
    let st_info = Arc::clone(&shared);
    ctx.subscriptions
        .push(obox.commands.register_command("todo.getStorageInfo", move |_args| {
            let guard = lock_store(&st_info)?;
            Ok(json!({
                "ok": true,
                "engine": "json-storage",
                "storageDir": guard.storage_dir.to_string_lossy(),
                "storageFile": guard.storage_file.to_string_lossy(),
                "totalSeries": guard.doc.todos.len(),
                "occurrenceRecords": guard.doc.occurrences.len(),
                "categoryCount": guard.doc.categories.len()
            }))
        }));

    Ok(json!({ "ready": true, "storage": storage_file_str }))
}

fn deactivate_ext() {}

obox_export_extension!(activate_ext, deactivate_ext);

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn storage_roundtrip_and_projection() {
        let tmp = std::env::temp_dir().join(format!("obox-todo-test-{}", now_ms()));
        let mut store = TodoStore::open_at(&tmp).expect("open storage");
        let todo_id = gen_id("todo");
        store.doc.todos.push(TodoRecord {
            id: todo_id.clone(),
            title: "Daily Standup".to_string(),
            notes: "Sync progress".to_string(),
            category: "work".to_string(),
            priority: "high".to_string(),
            start_date: "2026-05-01".to_string(),
            due_time: "09:30".to_string(),
            recurrence_type: "daily".to_string(),
            recurrence_interval: 1,
            recurrence_weekdays: vec![],
            recurrence_end_date: "2026-05-03".to_string(),
            reminder_enabled: true,
            reminder_minutes: 10,
            color: String::new(),
            created_at: 1,
            updated_at: 1,
            subtasks: vec![SubtaskRecord {
                id: "sub-1".to_string(),
                todo_id: todo_id.clone(),
                title: "Prepare notes".to_string(),
                completed: false,
                sort_order: 0,
            }],
        });
        store.doc.occurrences.insert(
            TodoStore::occ_key(&todo_id, "2026-05-02"),
            OccurrenceState {
                completed: true,
                completed_at: Some(100),
                reminded: false,
            },
        );
        store.save().expect("save storage");

        let reopened = TodoStore::open_at(&tmp).expect("reopen storage");
        assert!(
            reopened.storage_file.ends_with("storage/todos.json")
                || reopened.storage_file.ends_with("storage\\todos.json")
        );
        let (items, _) = reopened
            .project_in_range("2026-05-01", "2026-05-05", None, Some("work"), None, None)
            .expect("project");
        assert_eq!(items.len(), 3);
        assert!(!items[0].completed);
        assert!(items[1].completed);
        assert!(!items[2].completed);
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn category_crud_and_unfinished_delete_guard() {
        let tmp = std::env::temp_dir().join(format!("obox-todo-cat-test-{}", now_ms()));
        let mut store = TodoStore::open_at(&tmp).expect("open storage");
        assert_eq!(store.doc.categories.len(), 5);

        let custom_id = "cat-custom".to_string();
        store.doc.categories.push(CategoryRecord {
            id: custom_id.clone(),
            name: "研发".to_string(),
            color: sanitize_hex_color("#ec4899"),
            sort_order: 5,
            created_at: now_ms(),
        });
        let todo_id = gen_id("todo");
        store.doc.todos.push(TodoRecord {
            id: todo_id.clone(),
            title: "Ship v1.1".to_string(),
            notes: String::new(),
            category: custom_id.clone(),
            priority: "high".to_string(),
            start_date: "2026-05-10".to_string(),
            due_time: String::new(),
            recurrence_type: "none".to_string(),
            recurrence_interval: 1,
            recurrence_weekdays: vec![],
            recurrence_end_date: String::new(),
            reminder_enabled: false,
            reminder_minutes: 0,
            color: String::new(),
            created_at: 1,
            updated_at: 1,
            subtasks: vec![],
        });

        // Unfinished task exists -> must block deletion
        assert_eq!(store.count_unfinished_in_category(&custom_id, Some("2026-05-10")), 1);

        // Complete the task -> now safe to delete
        store.doc.occurrences.insert(
            TodoStore::occ_key(&todo_id, "2026-05-10"),
            OccurrenceState {
                completed: true,
                completed_at: Some(200),
                reminded: false,
            },
        );
        assert_eq!(store.count_unfinished_in_category(&custom_id, Some("2026-05-10")), 0);

        store.save().expect("save");
        let reopened = TodoStore::open_at(&tmp).expect("reopen");
        assert_eq!(reopened.doc.categories.len(), 6);
        assert_eq!(reopened.doc.categories[5].color, "#ec4899");
        let _ = fs::remove_dir_all(&tmp);
    }
}
