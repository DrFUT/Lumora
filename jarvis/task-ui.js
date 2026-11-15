const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const taskNames={search_media:'搜索片库',get_media_detail:'媒体详情',get_recent_media:'最近媒体',get_media_categories:'媒体分类',get_current_playback:'当前播放',pause_playback:'暂停播放',resume_playback:'恢复播放',stop_playback:'停止播放',seek_playback:'跳转进度',set_playback_volume:'设置音量',play_media:'启动播放',navigate_to_media:'打开详情',navigate_to_library:'打开片库',navigate_home:'返回影院',get_lumora_context:'应用上下文'};
export const errorText=e=>({playback_api_unavailable:'当前播放器不提供可观测的实时播放接口',player_unavailable:'没有可用播放器',not_found:'媒体不存在或已移除',ipc_failed:'媒体服务暂时不可用',unavailable:'Lumora 页面当前不可用',timeout:'请求超时，可稍后重试',cancelled:'已取消',outcome_unknown:'已停止等待；操作可能已经生效，请核对播放器状态',interrupted:'上次执行已中断',confirmation_expired:'确认已过期，请重新发起',navigation_failed:'页面未能打开',playback_start_failed:'播放器启动失败',playback_failed:'播放器操作失败',stale_session:'播放会话已变化，请重新操作',unsupported_operation:'当前播放器不支持此操作'}[e]||e||'未知错误');
const statuses={running:'正在执行',completed:'已完成',failed:'未完成',cancelled:'已取消',awaiting_confirmation:'等待确认',confirmed:'已确认',interrupted:'已中断',outcome_unknown:'结果待核实'};
export function taskMarkup(messageId,snapshot){
 return (snapshot?.tasks||[]).filter(t=>t.messageId===messageId).map(t=>{
  const waiting=t.status==='awaiting_confirmation',expired=waiting&&Date.now()-t.timestamp>=60000;
  const items=t.result?.items||(t.result?.item?[t.result.item]:[]);
  const cards=items.map(w=>'<div class="media-result"><button data-media="'+esc(w.id)+'"><b>'+esc(w.title)+'</b><small>'+esc([w.year,w.kind].filter(Boolean).join(' · '))+'</small></button><button data-play="'+esc(w.id)+'" aria-label="启动播放 '+esc(w.title)+'">播放</button></div>').join('');
  return '<section class="task-result" aria-label="Lumora 能力结果"><div class="task-heading"><i class="'+esc(t.status)+'"></i>'+esc(taskNames[t.name]||t.name)+'<span>'+esc(expired?'确认已过期':statuses[t.status]||t.status)+'</span></div>'+(t.error?'<p class="task-error">'+esc(errorText(t.error))+'</p>':'')+cards+(waiting?'<div class="task-confirm"><span>'+(t.name==='stop_playback'?'停止当前播放':'启动 '+esc(t.args.id))+' · 可能打断当前播放</span><button data-confirm="'+esc(t.id)+'" '+(expired||snapshot.busy?'disabled':'')+'>确认执行</button><button data-reject="'+esc(t.id)+'">取消</button></div>':'')+'</section>';
 }).join('');
}
