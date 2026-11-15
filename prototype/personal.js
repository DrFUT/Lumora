/* Personal pages use the existing IPC bridge and database. No mock persistence. */
let personalReturn = null, personalSeq = 0, personalAlbum = null;
let personalAlbums = [];
const CINEMA_PREF_KEY = 'lumora.cinema.preferences.v1';
const CINEMA_BOOL_KEYS = ['kenBurns','depth','autoRotate','idleFade','perfMode'];
function loadCinemaPreferences() {
  try {
    const p=JSON.parse(localStorage.getItem(CINEMA_PREF_KEY)||'{}')||{};
    for(const key of CINEMA_BOOL_KEYS) if(typeof p[key]==='boolean') state[key]=p[key];
    if(['auto','center','golden'].includes(p.heroLayout)) state.heroLayout=p.heroLayout;
    if(Number.isInteger(p.ambLevel)&&p.ambLevel>=0&&p.ambLevel<=3) state.ambLevel=p.ambLevel;
  } catch (_) { /* damaged/unavailable storage keeps defaults */ }
}
function saveCinemaPreferences() {
  syncCinemaControls();
  try { localStorage.setItem(CINEMA_PREF_KEY,JSON.stringify(Object.fromEntries(
    [...CINEMA_BOOL_KEYS,'heroLayout','ambLevel'].map(k=>[k,state[k]])))); }
  catch (_) { toast('当前环境无法保存观影偏好，本次设置仍然生效'); }
}
function syncCinemaControls() {
  document.querySelectorAll('[data-toggle]').forEach(button=>{
    button.setAttribute('role','switch');button.setAttribute('aria-checked',String(!!state[button.dataset.toggle]));
    button.querySelector('.switch')?.classList.toggle('is-on',!!state[button.dataset.toggle]);
  });
  document.querySelectorAll('[data-layout]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.layout===state.heroLayout)));
  document.querySelectorAll('#ambSeg [data-amb]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.amb)===state.ambLevel)));
}
function applyMotion() {
  document.body.classList.toggle('no-motion',!state.kenBurns);
  document.querySelectorAll('#heroNear > div').forEach(el=>el.style.animation=state.kenBurns?'':'none');
}
async function personalRequest(request) {
  const result=await mediaInvoke('personal_library',{request});
  if(!result?.ok) throw new Error(result?.error?.code==='internal'?'暂时无法读取或保存，请重试':result?.error?.message||'暂时无法连接片库，请重试');
  return result.data;
}
function personalArt(work) {
  try { return cardArtForSlot(work,'thumb')?.url||''; } catch (_) { return ''; }
}
function personalPoster(work) {
  const src=personalArt(work);return src?`<img src="${detailSafeText(src)}" alt="" loading="lazy">`:'<span aria-hidden="true">▶</span>';
}
function personalAlbumCover(album) {
  return album?.cover
    ? `<img src="${detailSafeText(album.cover)}" alt="" loading="lazy">`
    : (album?.works?.length ? album.works.map(w=>personalPoster(w)).join('') : '<span aria-hidden="true">＋</span>');
}
function personalEmpty(title,copy,action='') {
  return `<div class="personal-empty"><span class="empty-orbit" aria-hidden="true">◌</span><h2>${title}</h2><p>${copy}</p>${action}</div>`;
}
function leavePersonal(restore=false) {
  if(!personalReturn) return;
  const previous=personalReturn;personalReturn=null;++personalSeq;
  document.querySelector('#personalPage').hidden=true;document.querySelector('#main').hidden=false;
  document.body.classList.remove('is-personal');document.body.classList.toggle('is-list',previous.isList);
  state.mode=previous.mode;window.LumoraNavigationChanged?.();
  if(restore) {
    window.scrollTo({top:previous.y,behavior:'auto'});updateScrollState();armIdle();
    document.querySelector('#avatarBtn').focus({preventScroll:true});
  }
}
async function openPersonal(kind='albums',id=null) {
  leaveOtherSecondaryPages('personal');closeUserMenu();
  if(!personalReturn) personalReturn={mode:state.mode,y:window.scrollY,isList:document.body.classList.contains('is-list')};
  state.mode='personal';window.LumoraNavigationChanged?.();personalAlbum=id;stopRotate();stopChanRotate();disarmIdle();
  document.body.classList.add('is-personal','is-list');document.querySelector('#main').hidden=true;
  const page=document.querySelector('#personalPage');page.hidden=false;
  const seq=++personalSeq;
  page.innerHTML=`<header class="personal-head"><button class="settings-back" data-personal-back>‹ ${id?'我的专辑':'返回影院'}</button><p class="page-eyebrow">YOUR CINEMA</p><h1 tabindex="-1">${kind==='history'?'播放历史':'我的专辑'}</h1><p>${kind==='history'?'每一段故事，都留下足迹':'把喜欢的故事，放在一起 · 可创建多张专辑'}</p></header><div class="personal-body" aria-live="polite">正在读取…</div>`;
  page.querySelector('[data-personal-back]').onclick=()=>id?openPersonal('albums'):leavePersonal(true);
  window.scrollTo({top:0,behavior:'auto'});updateScrollState();page.querySelector('h1').focus({preventScroll:true});
  const body=page.querySelector('.personal-body');
  try {
    if(kind==='history') { await renderHistory(body,seq);return; }
    if(id) {
      const {album}=await personalRequest({action:'get',id});if(seq!==personalSeq)return;
      page.querySelector('h1').textContent=album.title;
      page.querySelector('.personal-head > p:last-child').textContent=`${album.count} 部作品`;
      body.innerHTML='<div class="personal-toolbar"><button class="btn btn-primary" data-album-add>＋ 添加作品</button><button class="btn btn-ghost" data-album-new>新建专辑</button><button class="btn btn-ghost" data-album-cover>设置封面</button><button class="btn btn-ghost" data-album-rename>重命名</button><button class="personal-text-button" data-album-delete>删除专辑</button></div><div class="personal-work-grid"></div>';
      body.querySelector('[data-album-add]').onclick=()=>openWorkPicker(id);
      body.querySelector('[data-album-new]').onclick=()=>albumNameDialog();
      body.querySelector('[data-album-cover]').onclick=()=>albumCoverDialog(album);
      body.querySelector('[data-album-rename]').onclick=()=>albumNameDialog(album);
      body.querySelector('[data-album-delete]').onclick=()=>deleteAlbumDialog(album);
      const grid=body.querySelector('.personal-work-grid');
      if(!album.works.length) grid.innerHTML=personalEmpty('留一席给喜欢的电影','从媒体库添加作品，开始整理你的专属片单。');
      for(const work of album.works) {
        const cell=document.createElement('div');cell.className='personal-work';
        cell.innerHTML=`<button class="personal-poster" data-detail="${detailSafeText(work.id)}">${personalPoster(work)}<b>${detailSafeText(work.title)}</b></button><button class="personal-text-button" aria-label="移出专辑：${detailSafeText(work.title)}">移出专辑</button>`;
        cell.querySelector('.personal-text-button').onclick=async(e)=>{
          e.currentTarget.disabled=true;
          try { await personalRequest({action:'remove',id,workIds:[work.id]});openPersonal('albums',id); }
          catch(err){toast(err.message);if(cell.isConnected)cell.querySelector('.personal-text-button').disabled=false;}
        };grid.appendChild(cell);
      }
    } else {
      const {albums}=await personalRequest({action:'list'});if(seq!==personalSeq)return;personalAlbums=albums;
      body.innerHTML='<div class="personal-toolbar"><button class="btn btn-primary" data-album-new>＋ 新建专辑</button></div><div class="album-grid"></div>';
      body.querySelector('[data-album-new]').onclick=()=>albumNameDialog();
      const grid=body.querySelector('.album-grid');
      if(!albums.length) grid.innerHTML=personalEmpty('你的故事，自成一辑','按导演、心情或一次电影之夜，创建第一张专辑。');
      for(const album of albums) {
        const card=document.createElement('button');card.className='album-tile';card.dataset.albumId=album.id;
        card.innerHTML=`<span class="album-covers">${personalAlbumCover(album)}</span><b>${detailSafeText(album.title)}</b><small>${album.count} 部作品</small>`;
        card.onclick=()=>openPersonal('albums',album.id);grid.appendChild(card);
      }
    }
  } catch(err) {
    if(seq===personalSeq) {body.innerHTML=personalEmpty('暂时无法打开',detailSafeText(err.message),'<button class="btn btn-ghost" data-personal-retry>重试</button>');body.querySelector('[data-personal-retry]').onclick=()=>openPersonal(kind,id);}
  }
}
async function renderHistory(body,seq) {
  let offset=0,loading=false,lastDay='';
  body.innerHTML='<div class="history-list"></div><button class="btn btn-ghost" data-history-more>加载更多</button><p class="personal-status" role="status"></p>';
  const list=body.querySelector('.history-list'),more=body.querySelector('[data-history-more]'),status=body.querySelector('.personal-status');
  const load=async()=>{
    if(loading)return;loading=true;more.disabled=true;status.textContent='正在读取…';
    try {
      const data=await personalRequest({action:'history',offset,limit:40});if(seq!==personalSeq)return;
      for(const entry of data.entries) {
        const date=new Date(entry.startedAt*1000),day=date.toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric'});
        if(day!==lastDay){const heading=document.createElement('h2');heading.textContent=day;list.appendChild(heading);lastDay=day;}
        const row=document.createElement('button');row.className='history-item';row.dataset.detail=entry.work.id;
        const progress=entry.completed?'已看完':entry.position>0?`看到 ${Math.floor(entry.position/60)} 分钟`:'已开始观看';
        row.innerHTML=`<span class="history-poster">${personalPoster(entry.work)}</span><span><b>${detailSafeText(entry.work.title)}</b><small>${[entry.work.year,entry.episode,progress].filter(Boolean).map(detailSafeText).join(' · ')}</small></span><time datetime="${date.toISOString()}">${date.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})}</time><span aria-hidden="true">›</span>`;
        list.appendChild(row);
      }
      offset+=data.entries.length;more.hidden=!data.hasMore;status.textContent='';
      if(!offset)list.innerHTML=personalEmpty('还没有播放记录','从片库选择一部影片，开始你的第一场放映。');
    } catch(err){if(seq===personalSeq){status.textContent=err.message;more.hidden=false;more.textContent='重试';}}
    finally{loading=false;more.disabled=false;}
  };
  more.onclick=load;await load();
}
function personalDialog(title,html) {
  const previous=document.activeElement,dialog=document.createElement('dialog');dialog.className='personal-dialog';
  const headingId='personal-dialog-'+Math.random().toString(36).slice(2);dialog.setAttribute('aria-labelledby',headingId);
  dialog.innerHTML=`<header><h2 id="${headingId}">${detailSafeText(title)}</h2><button class="btn-icon" data-dialog-close aria-label="关闭">×</button></header>${html}<p class="personal-status" role="status"></p>`;
  document.body.appendChild(dialog);disarmIdle();
  dialog.querySelector('[data-dialog-close]').onclick=()=>dialog.close();
  dialog.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation();});
  dialog.addEventListener('close',()=>{dialog.remove();if(previous?.isConnected)previous.focus({preventScroll:true});armIdle();},{once:true});
  dialog.showModal();return dialog;
}
function busyForm(dialog,callback) {
  const form=dialog.querySelector('form');
  form.onsubmit=async e=>{
    e.preventDefault();if(dialog.dataset.busy)return;dialog.dataset.busy='1';
    const submit=form.querySelector('[type="submit"]');submit.disabled=true;
    try{await callback(form);}
    catch(err){dialog.querySelector('.personal-status').textContent=err.message;}
    finally{delete dialog.dataset.busy;submit.disabled=false;}
  };
}
function albumNameDialog(album=null) {
  const dialog=personalDialog(album?'重命名专辑':'新建专辑',`<form><label>专辑名称<input name="title" maxlength="80" required value="${detailSafeText(album?.title||'')}" autocomplete="off"></label><button class="btn btn-primary" type="submit">${album?'保存':'创建专辑'}</button></form>`);
  busyForm(dialog,async form=>{const data=await personalRequest({action:album?'rename':'create',...(album?{id:album.id}:{}),title:form.elements.title.value});dialog.close();openPersonal('albums',data.album.id);});
}
function deleteAlbumDialog(album) {
  const dialog=personalDialog('删除专辑',`<p>删除「${detailSafeText(album.title)}」？影片和播放记录会保留。</p><form><button class="btn btn-ghost" type="button" data-cancel>取消</button><button class="btn btn-primary" type="submit">删除专辑</button></form>`);
  dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();
  busyForm(dialog,async()=>{await personalRequest({action:'delete',id:album.id});dialog.close();openPersonal('albums');});
}
function albumCoverDialog(album) {
  const choices=(album.works||[]).filter(w=>personalArt(w));
  const dialog=personalDialog('设置专辑封面',`<p>选择专辑中的一张海报作为封面。之后仍可随时更换或恢复拼贴。</p><div class="album-cover-picker">${choices.length?choices.map(w=>`<button type="button" class="album-cover-choice" data-cover-work="${detailSafeText(w.id)}"><span class="history-poster">${personalPoster(w)}</span><b>${detailSafeText(w.title)}</b></button>`).join(''):'<p>专辑中暂无可用海报。</p>'}</div><form><button class="btn btn-ghost" type="button" data-cover-clear>恢复拼贴</button><button class="btn btn-primary" type="submit" data-cover-save disabled>保存封面</button></form>`);
  let picked=null;
  dialog.querySelectorAll('[data-cover-work]').forEach(button=>button.onclick=()=>{
    picked=button.dataset.coverWork;dialog.querySelectorAll('[data-cover-work]').forEach(x=>x.classList.toggle('is-selected',x===button));dialog.querySelector('[data-cover-save]').disabled=false;
  });
  dialog.querySelector('[data-cover-clear]').onclick=async()=>{try{await personalRequest({action:'cover',id:album.id,coverWorkId:null});dialog.close();openPersonal('albums',album.id);}catch(err){dialog.querySelector('.personal-status').textContent=err.message;}};
  busyForm(dialog,async()=>{if(!picked)throw new Error('请选择一张海报');await personalRequest({action:'cover',id:album.id,coverWorkId:picked});dialog.close();openPersonal('albums',album.id);});
}
async function openAlbumPicker(workIds) {
  const dialog=personalDialog('加入专辑','<div class="album-picker-list">正在读取专辑…</div><form><label>新建专辑<input name="title" maxlength="80" required placeholder="为这组故事取个名字" autocomplete="off"></label><button class="btn btn-primary" type="submit">创建并加入</button></form>');
  busyForm(dialog,async form=>{await personalRequest({action:'create',title:form.elements.title.value,workIds});dialog.close();toast('已创建专辑并加入作品');if(state.mode==='personal')openPersonal('albums');});
  try {
    const {albums}=await personalRequest({action:'list'});if(!dialog.isConnected)return;
    const list=dialog.querySelector('.album-picker-list');list.replaceChildren();
    if(!albums.length)list.innerHTML='<p>还没有专辑，先创建一张吧。</p>';
    const picked=new Set(), submit=document.createElement('button');
    submit.type='button';submit.className='btn btn-primary';submit.textContent='加入所选专辑（0）';submit.disabled=true;list.after(submit);
    const update=()=>{submit.textContent=`加入所选专辑（${picked.size}）`;submit.disabled=!picked.size;};
    for(const album of albums) {
      const label=document.createElement('label');label.className='album-picker-item';label.innerHTML=`<input type="checkbox"><span>${detailSafeText(album.title)}</span><small>${album.count} 部</small>`;
      const checkbox=label.querySelector('input');checkbox.onchange=()=>{checkbox.checked?picked.add(album.id):picked.delete(album.id);update();};list.appendChild(label);
    }
    submit.onclick=async()=>{if(dialog.dataset.busy||!picked.size)return;dialog.dataset.busy='1';submit.disabled=true;try{for(const id of picked)await personalRequest({action:'add',id,workIds});dialog.close();toast(`已加入 ${picked.size} 个专辑`);if(state.mode==='personal')openPersonal('albums');}catch(err){dialog.querySelector('.personal-status').textContent=err.message;submit.disabled=false;}finally{delete dialog.dataset.busy;}};
  } catch(err){if(dialog.isConnected)dialog.querySelector('.album-picker-list').textContent=err.message;}
}
function openWorkPicker(albumId) {
  const dialog=personalDialog('从片库添加作品','<label>搜索影片<input type="search" data-work-query placeholder="搜索片名" autocomplete="off"></label><div class="work-picker-list"></div><button class="personal-text-button" data-work-more hidden>加载更多</button><form><button class="btn btn-primary" type="submit">添加所选作品（0）</button></form>');
  const picked=new Set(),submit=dialog.querySelector('[type="submit"]'),list=dialog.querySelector('.work-picker-list'),more=dialog.querySelector('[data-work-more]');
  let offset=0,query='',token=0,loading=false;
  const load=async(reset=false)=>{
    if(loading&&!reset)return;const current=++token;loading=true;more.disabled=true;
    if(reset){offset=0;list.replaceChildren();}
    try{
      const data=await personalRequest({action:'candidates',query,offset});if(!dialog.isConnected||current!==token)return;
      if(!offset&&!data.works.length)list.innerHTML='<p>没有找到作品。可以换个片名，或先添加媒体。</p>';
      for(const work of data.works){
        const label=document.createElement('label');label.className='work-picker-item';label.innerHTML=`<input type="checkbox" ${picked.has(work.id)?'checked':''}><span class="history-poster">${personalPoster(work)}</span><span>${detailSafeText(work.title)}<small>${detailSafeText(work.year||'')}</small></span>`;
        label.querySelector('input').onchange=e=>{e.target.checked?picked.add(work.id):picked.delete(work.id);submit.textContent=`添加所选作品（${picked.size}）`;submit.disabled=!picked.size;};list.appendChild(label);
      }offset+=data.works.length;more.hidden=!data.hasMore;
    }catch(err){if(current===token&&dialog.isConnected)dialog.querySelector('.personal-status').textContent=err.message;}
    finally{if(current===token){loading=false;more.disabled=false;}}
  };
  submit.disabled=true;let timer;
  dialog.querySelector('[data-work-query]').oninput=e=>{query=e.target.value;clearTimeout(timer);timer=setTimeout(()=>load(true),200);};
  dialog.addEventListener('close',()=>clearTimeout(timer),{once:true});more.onclick=()=>load();
  busyForm(dialog,async()=>{if(!picked.size)throw new Error('请先选择作品');await personalRequest({action:'add',id:albumId,workIds:[...picked]});dialog.close();openPersonal('albums',albumId);});
  load(true);
}
