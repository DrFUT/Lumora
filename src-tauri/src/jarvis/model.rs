use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

pub const CHARACTER_STATES: [&str; 6] = [
    "idle",
    "listening",
    "thinking",
    "speaking",
    "working",
    "sleeping",
];
pub fn resolve_mode(requested: &str, _current: &str, last: &str) -> Result<String, String> {
    let target = if requested == "restore" {
        last
    } else {
        requested
    };
    match target {
        "floating" | "embedded" | "hidden" => Ok(target.into()),
        _ => Err("invalid_display_mode".into()),
    }
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Companion {
    pub current_state: String,
    pub display_mode: String,
    pub last_display_mode: String,
    pub pinned: bool,
    pub position: Option<Point>,
}
impl Default for Companion {
    fn default() -> Self {
        Self {
            current_state: "idle".into(),
            display_mode: "embedded".into(),
            last_display_mode: "embedded".into(),
            pinned: true,
            position: None,
        }
    }
}
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Point {
    pub x: i32,
    pub y: i32,
}
#[derive(Clone, Copy)]
pub struct Area {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}
pub fn clamp_position(p: Point, areas: &[Area], width: u32, height: u32) -> Point {
    let area = areas
        .iter()
        .find(|m| {
            p.x >= m.x
                && p.y >= m.y
                && p.x < m.x.saturating_add(m.width as i32)
                && p.y < m.y.saturating_add(m.height as i32)
        })
        .or(areas.first());
    if let Some(a) = area {
        Point {
            x: p.x.clamp(
                a.x,
                a.x.saturating_add(a.width.saturating_sub(width) as i32),
            ),
            y: p.y.clamp(
                a.y,
                a.y.saturating_add(a.height.saturating_sub(height) as i32),
            ),
        }
    } else {
        p
    }
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub theme: String,
    pub show_status: bool,
    pub reduce_motion: bool,
    pub background_companion: bool,
}
impl Default for Settings {
    fn default() -> Self {
        Self {
            theme: "midnight".into(),
            show_status: true,
            reduce_motion: false,
            background_companion: false,
        }
    }
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ProviderConfig {
    pub provider: String,
    pub base_url: String,
    pub model_id: String,
    pub timeout_seconds: u64,
    pub key_configured: bool,
    pub credential_ref: String,
    pub connected: bool,
}
impl Default for ProviderConfig {
    fn default() -> Self {
        Self {
            provider: "openai-compatible".into(),
            base_url: String::new(),
            model_id: String::new(),
            timeout_seconds: 60,
            key_configured: false,
            credential_ref: "jarvis:provider".into(),
            connected: false,
        }
    }
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Message {
    pub id: String,
    pub conversation_id: String,
    pub role: String,
    pub content: String,
    pub timestamp: String,
    pub status: String,
    pub error_code: Option<String>,
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Conversation {
    pub id: String,
    pub title: String,
    pub created_at: String,
    pub updated_at: String,
    pub model_id: String,
    pub status: String,
    pub messages: Vec<Message>,
}
#[derive(Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Snapshot {
    pub revision: u64,
    pub active_conversation_id: String,
    pub conversations: Vec<Conversation>,
    pub companion: Companion,
    pub settings: Settings,
    pub provider: ProviderConfig,
    pub busy: bool,
    pub legacy_imported: bool,
    pub tasks: Vec<super::capabilities::Task>,
}

pub fn context(messages: &[Message], budget: usize) -> Vec<Value> {
    let mut out = Vec::new();
    let mut used = 0;
    for m in messages.iter().rev() {
        if m.status != "completed" || !matches!(m.role.as_str(), "user" | "assistant") {
            continue;
        }
        let cost = m.content.chars().count();
        if used + cost > budget {
            break;
        }
        used += cost;
        out.push(json!({"role":m.role,"content":m.content}));
        if out.len() >= 40 {
            break;
        }
    }
    out.reverse();
    // A clipped context must start with a user turn, never an orphan assistant.
    while out.first().is_some_and(|m| m["role"] == "assistant") {
        out.remove(0);
    }
    out
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn hidden_restores_previous_carrier() {
        assert_eq!(
            resolve_mode("restore", "hidden", "floating").unwrap(),
            "floating"
        );
    }
    #[test]
    fn unknown_display_is_rejected() {
        assert!(resolve_mode("sideways", "embedded", "floating").is_err());
    }
    #[test]
    fn clamp_respects_negative_monitor_origin() {
        let a = [
            Area {
                x: -1920,
                y: 0,
                width: 1920,
                height: 1080,
            },
            Area {
                x: 0,
                y: 0,
                width: 2560,
                height: 1440,
            },
        ];
        assert_eq!(
            clamp_position(Point { x: -20, y: 1040 }, &a, 200, 200),
            Point { x: -200, y: 880 }
        );
        assert_eq!(
            clamp_position(Point { x: 9999, y: 9999 }, &a, 200, 200),
            Point { x: -200, y: 880 }
        );
    }
    #[test]
    fn context_skips_partial_and_bounds_history() {
        let msg = |id: &str, role: &str, content: &str, status: &str| Message {
            id: id.into(),
            conversation_id: "c".into(),
            role: role.into(),
            content: content.into(),
            timestamp: "1".into(),
            status: status.into(),
            error_code: None,
        };
        let m = vec![
            msg("1", "user", "old", "completed"),
            msg("2", "assistant", "partial", "failed"),
            msg("3", "user", "new", "completed"),
        ];
        assert_eq!(context(&m, 3), vec![json!({"role":"user","content":"new"})]);
    }
}
