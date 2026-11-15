# Lumora Jarvis integration design

User explicitly authorizes autonomous implementation in the new Worktree, based on the prior read-only baseline audit. Preserve v1.1.1 functionality and native actor/Cinema V2; migrate Jarvis UI/Core/provider/store/tasks/registry/DPAPI from 695af07. No TV changes, old Player/Python, second Jarvis process, destructive Git operations, pushes or release.

Approach: add Jarvis modules and adapt composition roots incrementally, maintaining public play_launch/playback_status/playback_control. A thin Jarvis adapter projects raw service snapshots to its existing Context and maps verified control results. Media titles come from Lumora service queries. An optional expected-session guard runs under the existing open gate. Events from the native service update Jarvis once. No parallel player dispatcher, engine or history writer.

Alternatives rejected: merging old Jarvis tree would regress current shared files; copying old P1 backend violates the requested architecture. Inline execution selected under explicit autonomous instructions; no additional approval gate.

Stage B initially moves provider/store/UI and adapts shared media/deletion hooks without player downgrade. Stage C adds native playback adapter and confirmation/session checks. Stage D adds window lifecycle/asset build integration. Stage E validates baseline regressions and real new-build Windows/WebView2/native PID playback and Jarvis. External model acceptance BLOCKED if no credentials; deterministic protocol fixture is clearly labeled. Mute DEFERRED.
