use super::model::{Conversation, Message, Snapshot};
use serde_json::{json, Value};
use std::{
    sync::atomic::{AtomicU64, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};
static SEQ: AtomicU64 = AtomicU64::new(1);
pub fn now() -> String {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
        .to_string()
}
pub(super) fn unique_id(prefix: &str) -> String {
    format!(
        "{}-{}-{}",
        prefix,
        now(),
        SEQ.fetch_add(1, Ordering::Relaxed)
    )
}
pub fn new_conversation(s: &mut Snapshot) -> String {
    let t = now();
    let key = unique_id("conversation");
    s.conversations.insert(
        0,
        Conversation {
            id: key.clone(),
            title: "新对话".into(),
            created_at: t.clone(),
            updated_at: t,
            model_id: s.provider.model_id.clone(),
            status: "active".into(),
            messages: Vec::new(),
        },
    );
    s.active_conversation_id = key.clone();
    key
}
pub fn select(s: &mut Snapshot, key: &str) -> Result<(), String> {
    if !s.conversations.iter().any(|v| v.id == key) {
        return Err("conversation_missing".into());
    }
    s.active_conversation_id = key.into();
    Ok(())
}
pub fn rename(s: &mut Snapshot, key: &str, title: &str) -> Result<(), String> {
    let title = title.trim();
    if title.is_empty() || title.chars().count() > 200 {
        return Err("invalid_title".into());
    }
    let c = s
        .conversations
        .iter_mut()
        .find(|v| v.id == key)
        .ok_or("conversation_missing")?;
    c.title = title.into();
    c.updated_at = now();
    Ok(())
}
pub fn delete(s: &mut Snapshot, key: &str) -> Result<(), String> {
    if s.conversations.iter().any(|v| {
        v.id == key
            && v.messages
                .iter()
                .any(|m| matches!(m.status.as_str(), "pending" | "streaming"))
    }) {
        return Err("conversation_busy".into());
    }
    s.conversations.retain(|v| v.id != key);
    if s.active_conversation_id == key {
        s.active_conversation_id = s
            .conversations
            .first()
            .map(|v| v.id.clone())
            .unwrap_or_default();
    }
    Ok(())
}
pub fn begin(
    s: &mut Snapshot,
    conversation_id: &str,
    content: &str,
) -> Result<(String, Vec<Value>), String> {
    let content = content.trim();
    if s.busy {
        return Err("request_busy".into());
    }
    if content.is_empty() || content.chars().count() > 12000 {
        return Err("invalid_message_length".into());
    }
    let key = if conversation_id.is_empty() {
        new_conversation(s)
    } else {
        select(s, conversation_id)?;
        conversation_id.into()
    };
    let t = now();
    let user_id = unique_id("message");
    let assistant_id = unique_id("request");
    let conv = s
        .conversations
        .iter_mut()
        .find(|v| v.id == key)
        .ok_or("conversation_missing")?;
    let budget = 24000 - content.chars().count();
    let mut context = super::model::context(&conv.messages, budget);
    // Always include the current user turn; clients cannot supply or mix history.
    context.push(json!({"role":"user","content":content}));
    conv.messages.push(Message {
        id: user_id,
        conversation_id: key.clone(),
        role: "user".into(),
        content: content.into(),
        timestamp: t.clone(),
        status: "completed".into(),
        error_code: None,
    });
    conv.messages.push(Message {
        id: assistant_id.clone(),
        conversation_id: key.clone(),
        role: "assistant".into(),
        content: String::new(),
        timestamp: t,
        status: "pending".into(),
        error_code: None,
    });
    if conv.title == "新对话" {
        conv.title = content.chars().take(40).collect();
    }
    conv.model_id = s.provider.model_id.clone();
    conv.updated_at = now();
    s.active_conversation_id = key;
    s.busy = true;
    s.companion.current_state = "thinking".into();
    Ok((assistant_id, context))
}
pub fn delta(s: &mut Snapshot, request_id: &str, text: &str) {
    for c in &mut s.conversations {
        if let Some(m) = c.messages.iter_mut().find(|m| m.id == request_id) {
            m.content.push_str(text);
            m.status = "streaming".into();
            c.updated_at = now();
            s.companion.current_state = "speaking".into();
            break;
        }
    }
}
pub fn finish(s: &mut Snapshot, request_id: &str, result: Result<String, String>) {
    for c in &mut s.conversations {
        if let Some(m) = c.messages.iter_mut().find(|m| m.id == request_id) {
            match result {
                Ok(text) => {
                    m.content = text;
                    m.status = "completed".into();
                    m.error_code = None;
                    s.companion.current_state = "speaking".into();
                }
                Err(e) => {
                    m.status = if e == "cancelled" {
                        "cancelled".into()
                    } else {
                        "failed".into()
                    };
                    m.error_code = Some(e);
                    s.companion.current_state = "idle".into();
                }
            }
            c.updated_at = now();
            c.status = "active".into();
            break;
        }
    }
    s.busy = false;
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn includes_current_turn_and_keeps_partial_on_cancel() {
        let mut s = Snapshot::default();
        let key = new_conversation(&mut s);
        let (request, ctx) = begin(&mut s, &key, "hello").unwrap();
        assert_eq!(ctx, vec![json!({"role":"user","content":"hello"})]);
        delta(&mut s, &request, "part");
        finish(&mut s, &request, Err("cancelled".into()));
        assert_eq!(s.conversations[0].messages[1].content, "part");
        assert_eq!(s.conversations[0].messages[1].status, "cancelled");
        assert!(!s.busy);
    }
    #[test]
    fn context_is_scoped_to_conversation_and_history_survives_switch() {
        let mut s = Snapshot::default();
        let one = new_conversation(&mut s);
        let (r, _) = begin(&mut s, &one, "first").unwrap();
        finish(&mut s, &r, Ok("answer".into()));
        let two = new_conversation(&mut s);
        assert_ne!(one, two);
        let (r, ctx) = begin(&mut s, &two, "second").unwrap();
        assert_eq!(ctx.len(), 1);
        select(&mut s, &one).unwrap();
        finish(&mut s, &r, Ok("other".into()));
        let (_, ctx) = begin(&mut s, &one, "follow up").unwrap();
        assert_eq!(ctx.len(), 3);
        assert_eq!(ctx[1]["content"], "answer");
        assert_eq!(ctx[2]["content"], "follow up");
    }
    #[test]
    fn crud_and_busy_guards() {
        let mut s = Snapshot::default();
        let key = new_conversation(&mut s);
        rename(&mut s, &key, "renamed").unwrap();
        assert_eq!(s.conversations[0].title, "renamed");
        assert!(begin(&mut s, &key, "   ").is_err());
        assert!(begin(&mut s, &key, &"x".repeat(12001)).is_err());
        let (r, _) = begin(&mut s, &key, "hello").unwrap();
        assert!(delete(&mut s, &key).is_err());
        finish(&mut s, &r, Err("interrupted".into()));
        delete(&mut s, &key).unwrap();
        assert!(s.active_conversation_id.is_empty());
        assert!(s.conversations.is_empty());
    }
}
