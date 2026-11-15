import {taskMarkup} from './task-ui.js';
import {attachIntegration,renderTaskStatus} from './integration-ui.js';
import { activeConversation, addConversation, appendMessage, createMessage, selectConversation, setActivity, setCompanion, setDraft, setSettings, updateMessage } from './state.js';
import { loadState as loadPersisted, saveState } from './storage.js';
import { action, native, connect } from './client.js';

const $ = (id) => document.getElementById(id);
const els = {
  list:$('conversationList'), count:$('conversationCount'), title:$('conversationTitle'),
  messages:$('messageList'), empty:$('emptyState'), input:$('messageInput'), composer:$('composer'),
  activity:$('activityBadge'), stop:$('stopButton'), companion:$('companion'), character:$('pixelCharacter'),
  companionLabel:$('companionStateLabel'), companionStatus:$('companionStatus'), companionCard:$('companionCard'),
  pinned:$('pinnedInput'), quick:$('quickPanel'), quickInput:$('quickInput'), quickForm:$('quickForm'),
  settings:$('settingsPanel'), showCompanion:$('showCompanionInput'), showStatus:$('showStatusInput'),
  reduceMotion:$('reduceMotionInput'), theme:$('themeInput'), providerStatus:$('providerStatus')
};
const labels = { idle:['待机中','随时可以开始对话'], listening:['倾听中','我在听，请继续'], thinking:['思考中','正在整理你的问题'], speaking:['交流中','正在接收模型响应'], working:['工作中','正在准备下一步'], sleeping:['休息中','点击我可以再次唤起助手'] };
const pixels = ['..###..','.#####.','#######','##.#.##','#######','.##.##.','..###..'];
let state = native ? { conversations:[],activeConversationId:'',companion:{currentState:'idle',visible:true,pinned:true},settings:{},ui:{} } : loadPersisted();
let pending = null;
let snapshot = null;
let lastConversation = null;
const report = e => { $('appStatus').textContent=String(e?.message||e); };
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const time = (v) => { try { return new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit'}).format(new Date(/^\d+$/.test(v)?Number(v):v)); } catch { return ''; } };
const persist = () => { if (!native) saveState(state); };
function renderRail() {
  const list = [...state.conversations].sort((a,b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  els.count.textContent = String(list.length);
  els.list.innerHTML = list.map((c) => `<button class="conversation-item ${c.id===state.activeConversationId?'active':''}" data-conversation="${esc(c.id)}"><span>${esc(c.title)}</span><small>${c.messages.length ? `${c.messages.length} 条消息 · ${time(c.updatedAt)}` : '还没有消息'}</small></button>`).join('');
}
function renderMessages() {
  const c = activeConversation(state) || { title:'新对话', messages:[] };
  els.title.textContent = c.title;
  els.messages.innerHTML = c.messages.map((m) => `<article class="message ${m.role}"><div class="message-avatar">${m.role==='user'?'你':'J'}</div><div class="message-body"><div class="message-meta">${m.role==='user'?'你':'Jarvis'} · ${time(m.timestamp)}</div><div class="message-content">${esc(m.content)}</div>${taskMarkup(m.id,snapshot)}${['pending','streaming','thinking'].includes(m.status)?'<div class="message-status">● 正在生成…</div>':m.status==='cancelled'?'<div class="message-status">已停止</div>':['failed','error'].includes(m.status)?'<div class="message-status">请求失败 · '+esc(m.errorCode||'未知错误')+'</div>':''}</div></article>`).join('');
  els.empty.hidden = c.messages.length > 0;
  const changed=lastConversation!==c.id;lastConversation=c.id;
  requestAnimationFrame(() => { if (c.messages.length && (changed || els.messages.scrollHeight-els.messages.scrollTop-els.messages.clientHeight<240)) els.messages.scrollTop = els.messages.scrollHeight; });
}
function renderCompanion() {
  const [label, status] = labels[state.companion.currentState] || labels.idle;
  els.companion.className = `companion ${state.companion.currentState}`;
  els.companionLabel.textContent = label; els.companionStatus.textContent = state.settings.showStatus ? status : '';
  // The assistant shows state information; the character lives in one display carrier.
  els.companionCard.hidden = native || !state.companion.visible; els.pinned.checked = !!state.companion.pinned;
  els.showCompanion.checked = !!state.companion.visible; els.showStatus.checked = !!state.settings.showStatus;
  els.reduceMotion.checked = !!state.settings.reduceMotion; els.theme.value = state.settings.theme;
  document.documentElement.dataset.theme = state.settings.theme;
  document.documentElement.classList.toggle('reduce-motion', !!state.settings.reduceMotion);
  $('companionToggle').textContent = state.companion.visible ? '隐藏 Companion' : '显示 Companion';
  if (els.providerStatus) els.providerStatus.textContent = native ? (state.provider?.keyConfigured ? `${state.provider.modelId || '未选择模型'} · ${state.provider.connected?'已连接':'未测试连接'}` : '尚未配置 API Key') : '浏览器交互预览';
}
function render() {
  renderRail(); renderMessages(); renderCompanion();
  const busy = !!state.ui?.activity && state.ui.activity === 'thinking' || !!pending;
  els.activity.classList.toggle('busy', busy); els.activity.querySelector('span').textContent = busy ? '生成中' : '就绪';
  els.stop.hidden = !(native ? snapshot?.busy : pending);
  $('renameConversation').disabled=!state.activeConversationId;
  $('deleteConversation').disabled=!state.activeConversationId;
}
function applySnapshot(s) {
  snapshot=s;
  const conversations = (s.conversations || []).map((c) => ({ id:c.id, title:c.title, createdAt:c.createdAt, updatedAt:c.updatedAt, messages:(c.messages||[]).map((m) => ({id:m.id, conversationId:m.conversationId, role:m.role, content:m.content, timestamp:m.timestamp, status:m.status, errorCode:m.errorCode})) }));
  state = { ...state, conversations, activeConversationId:s.activeConversationId || conversations[0]?.id || '', companion:{...state.companion, visible:s.companion.displayMode !== 'hidden', currentState:s.companion.currentState, pinned:s.companion.pinned, position:s.companion.position || {x:null,y:null}}, settings:s.settings, provider:s.provider, ui:{...state.ui, activity:s.busy?'thinking':'ready'} };
  if (!s.busy) pending = null;
  render();
  $('displayMode').value=s.companion.displayMode;
  $('backgroundInput').checked=s.settings.backgroundCompanion;
  $('topmostInput').checked=s.companion.pinned;
  $('stateSelect').value=s.companion.currentState;
  $('stateSelect').disabled=s.busy;
  $('modelStatus').textContent=s.provider.keyConfigured?s.provider.modelId:'未配置';
  $('quickStatus').textContent=labels[s.companion.currentState]?.[0]||'就绪';
  renderTaskStatus(s);
}
function pixel() { els.character.innerHTML=''; pixels.forEach((row,y) => [...row].forEach((cell,x) => { const p=document.createElement('span'); p.className='pixel'; if(cell==='#') p.classList.add(x===3&&y===3?'core':'lit'); if((x===2||x===4)&&y===3) p.classList.add('eye'); els.character.appendChild(p); })); }
function localSend(content) {
  const c=activeConversation(state); if(!c)return;
  const user=createMessage({conversationId:c.id,role:'user',content}); state=appendMessage(state,user);
  const reply=createMessage({conversationId:c.id,role:'assistant',content:'正在分析你的问题…',status:'thinking'}); state=appendMessage(state,reply); state=setActivity(state,'thinking'); pending={conversationId:c.id,messageId:reply.id}; persist(); render();
  pending.timer=setTimeout(()=>{if(!pending)return;state=updateMessage(state,c.id,reply.id,{content:'这是 Jarvis 的本地模拟响应。',status:'complete'});pending=null;state=setActivity(state,'ready');persist();render();},700);
}
async function submit(value) {
  const content=String(value||'').trim(); if(!content||pending)return;
  if(!native){localSend(content);return;}
  const c=activeConversation(state);
  pending={conversationId:c?.id||''}; render();
  try { await action('chat',{conversationId:c?.id||'',content}); } catch(e) { pending=null;els.input.value=content;render();report(e); }
}
els.composer.addEventListener('submit',(e)=>{e.preventDefault();const v=els.input.value;els.input.value='';void submit(v);});
els.input.addEventListener('keydown',(e)=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();els.composer.requestSubmit();}});
els.input.addEventListener('input',()=>{els.input.style.height='auto';els.input.style.height=Math.min(140,els.input.scrollHeight)+'px';});
els.stop.addEventListener('click',async()=>{if(native) await action('stop').catch(report); else if(pending){clearTimeout(pending.timer);state=updateMessage(state,pending.conversationId,pending.messageId,{content:'已停止本地响应。',status:'stopped'});pending=null;state=setActivity(state,'ready');persist();render();}});
$('newConversation').addEventListener('click',async()=>{if(native) await action('new_conversation').catch(e=>els.providerStatus.textContent=String(e.message||e)); else {state=addConversation(state);persist();render();}});
els.list.addEventListener('click',async(e)=>{const b=e.target.closest('[data-conversation]');if(!b)return;if(native) await action('select_conversation',{id:b.dataset.conversation}).catch(report);else{state=selectConversation(state,b.dataset.conversation);persist();render();}});
$('companionToggle').addEventListener('click',()=>native?action('mode',{mode:state.companion.visible?'hidden':'restore'}).catch(report):(state=setCompanion(state,{visible:!state.companion.visible}),persist(),render()));
$('hideCompanion').addEventListener('click',()=>native?action('mode',{mode:'hidden'}).catch(report):(state=setCompanion(state,{visible:false}),persist(),render()));
els.companion.addEventListener('click',()=>native?action('open').catch(report):null);
els.pinned.addEventListener('change',()=>native?action('pin',{pinned:els.pinned.checked}).catch(report):(state=setCompanion(state,{pinned:els.pinned.checked}),persist(),render()));
els.showCompanion.addEventListener('change',()=>native?action('mode',{mode:els.showCompanion.checked?'embedded':'hidden'}).catch(report):(state=setCompanion(state,{visible:els.showCompanion.checked}),persist(),render()));
els.showStatus.addEventListener('change',()=>native?action('settings',{...state.settings,showStatus:els.showStatus.checked}).catch(report):(state=setSettings(state,{showStatus:els.showStatus.checked}),persist(),render()));
els.reduceMotion.addEventListener('change',()=>native?action('settings',{...state.settings,reduceMotion:els.reduceMotion.checked}).catch(report):(state=setSettings(state,{reduceMotion:els.reduceMotion.checked}),persist(),render()));
els.theme.addEventListener('change',()=>native?action('settings',{...state.settings,theme:els.theme.value}).catch(report):(state=setSettings(state,{theme:els.theme.value}),persist(),render()));
$('saveProvider').addEventListener('click',async()=>{if(!native)return;try{await action('provider_save',{baseUrl:$('baseUrlInput').value,modelId:$('modelIdInput').value,apiKey:$('apiKeyInput').value,timeoutSeconds:Number($('timeoutInput').value)});els.providerStatus.textContent='已安全保存配置';}catch(e){els.providerStatus.textContent=String(e.message||e);}finally{$('apiKeyInput').value='';}});
$('testProvider').addEventListener('click',async()=>{if(!native)return;try{await action('provider_test');els.providerStatus.textContent='真实连接成功';}catch(e){els.providerStatus.textContent=String(e.message||e);}});
if(native){ connect(applySnapshot).catch(report); }
document.querySelectorAll('[data-suggestion]').forEach((b)=>b.addEventListener('click',()=>{els.input.value=b.dataset.suggestion;els.input.focus();}));
function openSettings(){if(snapshot){$('baseUrlInput').value=snapshot.provider.baseUrl;$('modelIdInput').value=snapshot.provider.modelId;$('timeoutInput').value=snapshot.provider.timeoutSeconds;}els.settings.hidden=false;$('baseUrlInput').focus();}
$('settingsButton').addEventListener('click',openSettings);$('openSettingsCard').addEventListener('click',openSettings);
document.querySelectorAll('[data-close-overlay]').forEach((b)=>b.addEventListener('click',()=>{els.quick.hidden=true;els.settings.hidden=true;}));
$('quickButton').addEventListener('click',()=>{els.quick.hidden=false;els.quickInput.focus();});$('quickReturn').addEventListener('click',()=>{els.quick.hidden=true;});
els.quickForm.addEventListener('submit',(e)=>{e.preventDefault();const v=els.quickInput.value;els.quick.hidden=true;els.input.value=v;els.composer.requestSubmit();els.quickInput.value='';});
for(const id of ['displayMode','backgroundInput','topmostInput','stateSelect']){$(id).addEventListener('change',()=>{const op=id==='displayMode'?'mode':id==='topmostInput'?'pin':id==='stateSelect'?'character':'settings';const args=id==='displayMode'?{mode:$(id).value}:id==='topmostInput'?{pinned:$(id).checked}:id==='stateSelect'?{state:$(id).value}:{...state.settings,backgroundCompanion:$(id).checked};action(op,args).catch(report);});}
$('clearProvider').addEventListener('click',async()=>{try{await action('provider_clear');openSettings();}catch(e){report(e);}});
$('exitApp').addEventListener('click',()=>action('quit').catch(report));
$('openLumora').addEventListener('click',()=>action('main').catch(report));
function editConversation(kind){const c=activeConversation(state);if(!c)return;$('conversationDialog').dataset.kind=kind;$('conversationDialogTitle').textContent=kind==='rename'?'重命名对话':'删除此对话及所有消息？';$('titleInput').hidden=kind!=='rename';$('titleInput').value=c.title;$('conversationDialog').showModal();$('titleInput').focus();}
$('renameConversation').addEventListener('click',()=>editConversation('rename'));
$('deleteConversation').addEventListener('click',()=>editConversation('delete'));
$('conversationForm').addEventListener('submit',async e=>{e.preventDefault();try{await action($('conversationDialog').dataset.kind==='rename'?'rename_conversation':'delete_conversation',{id:state.activeConversationId,title:$('titleInput').value});$('conversationDialog').close();}catch(error){report(error);$('conversationDialog').close();}});
$('cancelConversationEdit').addEventListener('click',()=>$('conversationDialog').close());
addEventListener('keydown',e=>{if(e.key==='Escape'){els.quick.hidden=true;els.settings.hidden=true;}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();els.quick.hidden=false;els.quickInput.focus();}});
pixel(); render(); attachIntegration();
