
export async function runLegacyCheck() {
    const status = document.querySelector('#status');
    const ipc = document.querySelector('#ipc');
    const invoke = window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke;
    if (!invoke) { ipc.textContent = 'Frontend IPC: global invoke unavailable.'; return; }
    const result = { schemaVersion: 1, source: 'actual-webview-frontend', status: 'FAIL', rejected_version: false, rejected_action: false };
    try {
      result.hwnd = await invoke('window_handle');
      status.textContent = `Tauri HWND ${result.hwnd}; querying durable engine evidence.`;
      const requestId = crypto.randomUUID();
      result.open_request_id = crypto.randomUUID();
      result.open_ack = await invoke('p1_open_playback', { schemaVersion: 1, requestId: result.open_request_id });
      try { await invoke('p1_query_evidence', { schemaVersion: 2, requestId, action: 'queryEvidence' }); } catch { result.rejected_version = true; }
      try { await invoke('p1_query_evidence', { schemaVersion: 1, requestId, action: 'arbitraryEngineCommand' }); } catch { result.rejected_action = true; }
      for (let i = 0; i < 25; i++) {
        await new Promise(resolve => setTimeout(resolve, 200));
        try { result.response = JSON.parse(await invoke('p1_query_evidence', { schemaVersion: 1, requestId, action: 'queryEvidence' })); } catch { continue; }
        if (result.response.started_event_id || result.response.latest_type === 'error') break;
      }
      const response = result.response;
      result.status = result.open_ack === result.open_request_id && response && response.open_request_id === result.open_request_id && response.schemaVersion === 1 && response.request_id === requestId && response.replay?.status === 'duplicate' && response.replay_event_count_before === 1 && response.replay_event_count_after === 1 && result.rejected_version && result.rejected_action ? 'PASS' : 'FAIL';
    } catch (error) { result.error = String(error); }
    ipc.textContent = `Frontend IPC: ${result.status}`;
    await invoke('p1_frontend_result', { result: JSON.stringify(result) });
}
