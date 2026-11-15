import {action,native} from './client.js';
import {taskNames,errorText} from './task-ui.js';
let context=null,off,timer;
const report=e=>{document.querySelector('#appStatus').textContent=errorText(String(e?.message||e));};
const call=(name,args={})=>action('capability',{name,arguments:args}).catch(report);
export function attachIntegration(){
 if(!native)return;
 const strip=document.createElement('div');strip.className='context-strip';strip.id='lumoraContext';
 strip.innerHTML='<span data-context role="status">正在连接 Lumora…</span><button data-browse>片库</button><button data-search>搜索</button>';
 const form=document.createElement('form');form.className='library-search';form.hidden=true;form.id='librarySearch';
 form.innerHTML='<input aria-label="搜索私人片库" placeholder="片名关键字" maxlength="200"><select aria-label="媒体类型"><option value="movie">电影</option><option value="series">剧集</option><option value="documentary">纪录片</option><option value="">全部类型</option></select><button>查找</button><button type="button" data-scifi>科幻电影</button>';
 document.querySelector('.assistant-header').after(strip,form);
 strip.querySelector('[data-browse]').onclick=()=>call('navigate_to_library');
 strip.querySelector('[data-search]').onclick=()=>{form.hidden=!form.hidden;if(!form.hidden)form.querySelector('input').focus();};
 form.onsubmit=e=>{e.preventDefault();const kind=form.querySelector('select').value;call('search_media',{query:form.querySelector('input').value,...(kind?{kind}:{}),limit:8});};
 form.querySelector('[data-scifi]').onclick=()=>call('search_media',{kind:'movie',genre:'科幻',limit:8});
 document.querySelector('#messageList').addEventListener('click',e=>{
  const media=e.target.closest('[data-media]'),play=e.target.closest('[data-play]'),confirm=e.target.closest('[data-confirm]'),reject=e.target.closest('[data-reject]');
  if(media)call('navigate_to_media',{id:media.dataset.media});
  if(play)call('play_media',{id:play.dataset.play});
  if(confirm)action('task_confirm',{taskId:confirm.dataset.confirm}).catch(report);
  if(reject)action('task_reject',{taskId:reject.dataset.reject}).catch(report);
 });
 const render=()=>{
  const a=context?.application,fresh=a?.available&&Date.now()<context.expiresAt;
  const p=context?.playback;const playback=p?.available?((p.media?.title||'播放器')+' · '+({playing:'播放中',paused:'已暂停',stopped:'已停止',idle:'空闲',loading:'加载中',ended:'已结束',error:'播放失败'}[p.playbackState]||p.playbackState)):'外部播放器状态不可观测';
  strip.querySelector('[data-context]').textContent=fresh?'Lumora · '+({home:'影院首页',library:'媒体库',channel:'频道',detail:'媒体详情',settings:'设置',personal:'个人片库',profile:'个人资料',messages:'消息'}[a.currentPage]||a.currentPage)+' · '+playback:'Lumora 页面不可用 · '+playback;
  strip.dataset.available=String(!!fresh);
  const status=document.querySelector('#lumoraConnection');if(status)status.textContent=fresh?'已连接':'不可用';
 };
 const refresh=()=>action('context_query').then(c=>{context=c;render();}).catch(report);
 window.__TAURI__.event.listen('jarvis:context',e=>{context=e.payload;render();}).then(fn=>off=fn);
 void refresh();timer=setInterval(render,1000);
 addEventListener('beforeunload',()=>{off?.();clearInterval(timer);},{once:true});
}
export function renderTaskStatus(s){
 if(!native)return;
 const t=[...(s.tasks||[])].reverse().find(t=>t.status==='running');
 const badge=document.querySelector('#activityBadge span');if(t&&badge)badge.textContent=taskNames[t.name]||'执行中';
}
