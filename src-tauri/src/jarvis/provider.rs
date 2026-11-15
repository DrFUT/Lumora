use futures_util::StreamExt;
use serde_json::{json, Value};
use std::time::Duration;

#[derive(Debug, Default)]
struct SseState {
    done: bool,
    finished: bool,
}
const MAX_SSE_BUFFER: usize = 1024 * 1024;
const MAX_OUTPUT: usize = 4 * 1024 * 1024;

pub fn validate_base(base: &str) -> Result<(), String> {
    let _ = endpoint(base, "/v1/models")?;
    Ok(())
}

fn endpoint(base: &str, path: &str) -> Result<reqwest::Url, String> {
    let mut url = reqwest::Url::parse(base.trim_end_matches('/'))
        .map_err(|_| "provider_invalid_url".to_string())?;
    let secure = url.scheme() == "https";
    let loopback = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    if !secure && !(url.scheme() == "http" && loopback) {
        return Err("provider_insecure_url".into());
    }
    if !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err("provider_invalid_url".into());
    }
    let mut prefix = url.path().trim_end_matches('/').to_string();
    if prefix.ends_with("/v1") {
        prefix.truncate(prefix.len() - 3);
    }
    url.set_path(&format!("{}{}", prefix, path));
    Ok(url)
}
pub async fn test_connection(
    client: &reqwest::Client,
    base: &str,
    key: &str,
    timeout: Duration,
) -> Result<(), String> {
    let response = client
        .get(endpoint(base, "/v1/models")?)
        .bearer_auth(key)
        .timeout(timeout)
        .send()
        .await
        .map_err(|_| "provider_request_failed".to_string())?;
    if !response.status().is_success() {
        return Err(format!("provider_http_{}", response.status().as_u16()));
    }
    let body: Value = response
        .json()
        .await
        .map_err(|_| "provider_invalid_response".to_string())?;
    if !body.get("data").is_some_and(Value::is_array) {
        return Err("provider_invalid_response".into());
    }
    Ok(())
}
fn parse_frames(buffer: &mut Vec<u8>, incoming: &[u8]) -> Result<(Vec<String>, SseState), String> {
    if buffer.len().saturating_add(incoming.len()) > MAX_SSE_BUFFER {
        return Err("provider_response_too_large".into());
    }
    buffer.extend_from_slice(incoming);
    let mut text = Vec::new();
    let mut state = SseState::default();
    loop {
        let lf = buffer.windows(2).position(|w| w == b"\n\n").map(|p| (p, 2));
        let crlf = buffer
            .windows(4)
            .position(|w| w == b"\r\n\r\n")
            .map(|p| (p, 4));
        let Some((end, sep)) = [lf, crlf].into_iter().flatten().min_by_key(|(p, _)| *p) else {
            break;
        };
        let frame: Vec<u8> = buffer.drain(..end + sep).collect();
        let frame = String::from_utf8(frame).map_err(|_| "provider_invalid_utf8".to_string())?;
        for line in frame.split('\n') {
            let line = line.trim_end_matches('\r');
            let Some(data) = line.strip_prefix("data:") else {
                continue;
            };
            let data = data.trim();
            if data == "[DONE]" {
                state.done = true;
                continue;
            }
            let value: Value =
                serde_json::from_str(data).map_err(|_| "provider_invalid_response".to_string())?;
            if value
                .pointer("/error/message")
                .and_then(Value::as_str)
                .is_some()
            {
                return Err("provider_model_error".into());
            }
            if value
                .pointer("/choices/0/finish_reason")
                .and_then(|v| (!v.is_null()).then_some(v))
                .is_some()
            {
                state.finished = true;
            }
            if let Some(content) = value
                .pointer("/choices/0/delta/content")
                .and_then(Value::as_str)
            {
                text.push(content.to_string());
            }
        }
    }
    Ok((text, state))
}
#[cfg(test)]
pub fn parse_sse_chunk(buffer: &mut String, incoming: &str) -> Vec<String> {
    let mut bytes = buffer.as_bytes().to_vec();
    if let Ok((out, _)) = parse_frames(&mut bytes, incoming.as_bytes()) {
        *buffer = String::from_utf8(bytes).unwrap_or_default();
        out
    } else {
        Vec::new()
    }
}
pub async fn stream_chat(
    client: &reqwest::Client,
    base_url: &str,
    api_key: &str,
    model: &str,
    messages: Vec<Value>,
    timeout: Duration,
    mut emit: impl FnMut(String) + Send,
) -> Result<String, String> {
    if model.trim().is_empty() || api_key.is_empty() {
        return Err("provider_not_configured".into());
    }
    let response = client
        .post(endpoint(base_url, "/v1/chat/completions")?)
        .bearer_auth(api_key)
        .json(&json!({"model":model,"messages":messages,"stream":true}))
        .timeout(timeout)
        .send()
        .await
        .map_err(|_| "provider_request_failed".to_string())?;
    if !response.status().is_success() {
        return Err(format!("provider_http_{}", response.status().as_u16()));
    }
    let mut stream = response.bytes_stream();
    let mut buffer = Vec::new();
    let mut full = String::new();
    let mut state = SseState::default();
    while let Some(part) = stream.next().await {
        let part = part.map_err(|_| "provider_stream_failed".to_string())?;
        let (chunks, current) = parse_frames(&mut buffer, &part)?;
        state.done |= current.done;
        state.finished |= current.finished;
        for chunk in chunks {
            if full.len() + chunk.len() > MAX_OUTPUT {
                return Err("provider_response_too_large".into());
            }
            full.push_str(&chunk);
            emit(chunk);
        }
        if state.done {
            break;
        }
    }
    if !buffer.is_empty() {
        return Err("provider_truncated_response".into());
    }
    if !state.done && !state.finished {
        return Err("provider_truncated_response".into());
    }
    if full.is_empty() {
        return Err("provider_empty_response".into());
    }
    Ok(full)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn parses_crlf() {
        let mut b = String::new();
        assert!(parse_sse_chunk(
            &mut b,
            "data: {\"choices\":[{\"delta\":{\"content\":\"你\"}}]}\r\n"
        )
        .is_empty());
        assert_eq!(parse_sse_chunk(&mut b,"\r\ndata: {\"choices\":[{\"delta\":{\"content\":\"好\"},\"finish_reason\":null}]}\r\n\r\ndata: [DONE]\r\n\r\n"),vec!["你","好"]);
    }
    #[test]
    fn rejects_bad_endpoint() {
        assert!(endpoint("http://example.com", "/v1/chat/completions").is_err());
        assert!(endpoint("https://example.com?x=1", "/v1/chat/completions").is_err());
    }
    #[test]
    fn bounds_unterminated_frame() {
        let mut b = Vec::new();
        assert!(parse_frames(&mut b, &vec![b'x'; MAX_SSE_BUFFER + 1]).is_err());
    }
}

#[cfg(test)]
mod byte_tests {
    use super::*;
    #[test]
    fn utf8_survives_each_possible_network_split() {
        let frame = "data: {\"choices\":[{\"delta\":{\"content\":\"你好🌙\"}}]}\r\n\r\n";
        for split in 0..=frame.len() {
            let mut buffer = Vec::new();
            let (mut a, _) = parse_frames(&mut buffer, &frame.as_bytes()[..split]).unwrap();
            let (b, _) = parse_frames(&mut buffer, &frame.as_bytes()[split..]).unwrap();
            a.extend(b);
            assert_eq!(a, vec!["你好🌙"]);
            assert!(buffer.is_empty());
        }
    }
    #[test]
    fn malformed_and_model_error_are_normalized() {
        assert_eq!(
            parse_frames(&mut Vec::new(), b"data: not-json\n\n").unwrap_err(),
            "provider_invalid_response"
        );
        assert_eq!(
            parse_frames(
                &mut Vec::new(),
                b"data: {\"error\":{\"message\":\"private body\"}}\n\n"
            )
            .unwrap_err(),
            "provider_model_error"
        );
    }
}
