# Lumora ↔ Player 契约草案 v1

可执行边界模型见 `player-p0/contracts/protocol.mjs`，类型草案见 `protocol.ts`。它是 P0 草案，不是当前 Lumora 已注册的 IPC。

## 打开请求

```json
{
  "schemaVersion": 1,
  "request_id": "uuid",
  "context": {"work_id": 7, "work_kind": "movie", "media_file_id": 9, "episode_id": null},
  "location": {"uri": "file:///C:/media/a.mp4", "type": "local_file"},
  "startPolicy": "from-start"
}
```

Lumora 在打开前解析并固定 `media_file_id`；播放器不从 URI 反查数据库。P0 默认不做自动续播，因此 `startPolicy` 只有 `from-start`。正式一期记录只提交 `work_id`、`media_file_id`、`played_at`；实时位置可以作为事件/快照，但不是本轮持久化恢复承诺。

## 控制与查询

命令均带 `schemaVersion/request_id/session_id`。白名单为 `queryState`、`queryCapabilities`、`queryTracks`、`play`、`pause`、`stop`、`seek`、`setVolume`。`seek` 要求非负且不超过已知 duration；音量范围 0–100；session 不匹配直接拒绝。播放器不接收任意系统命令或任意 mpv command 字符串。

## 响应与错误

响应带 `request_id` 和 session。错误只包含稳定码、`retryable` 和面向用户的安全信息；原始 URL、HTTP Authorization、文件绝对路径和底层栈信息不得传给 UI/AI。

## 兼容规则

`schemaVersion` 只向前兼容已知可选字段；未知必需版本拒绝。每个 session 的事件序列从 1 开始，重连使用快照加 cursor；旧 session 事件永远不能写入新 session。

