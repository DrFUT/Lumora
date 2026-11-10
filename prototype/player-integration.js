/* Small application playback strip, using the business port only. */
(function(){
 let timer=null,busy=false,editing=false,snapshot=null,bar=null;
 const labels={playing:'正在播放',paused:'已暂停',opening:'正在打开',buffering:'正在缓冲',seeking:'正在跳转',stopped:'已停止',ended:'播放结束',error:'播放连接中断'};
 const time=n=>{n=Math.floor(n||0);return `${Math.floor(n/60)}:${String(n%60).padStart(2,'0')}`;};
 function render(s){
  snapshot=s;if(!s?.session_id)return;
  if(!bar){bar=document.createElement('aside');bar.className='lumora-playback-strip';bar.setAttribute('aria-label','当前播放');bar.innerHTML='<span data-play-title></span><span data-play-status></span><button type="button" data-play-toggle>暂停</button><input aria-label="播放进度" type="range" min="0" step="1"><span data-play-time></span><button type="button" data-play-stop>停止</button><button type="button" data-play-hide aria-label="收起播放状态">×</button>';document.body.append(bar);
   bar.querySelector('[data-play-toggle]').onclick=()=>act(()=>snapshot.state==='paused'?window.LumoraPlayback.play():window.LumoraPlayback.pause());
   bar.querySelector('[data-play-stop]').onclick=()=>act(()=>window.LumoraPlayback.stop());
   bar.querySelector('[data-play-hide]').onclick=()=>{bar.hidden=true;clearInterval(timer);timer=null;};
   const range=bar.querySelector('input');range.onpointerdown=()=>editing=true;range.onpointercancel=()=>editing=false;range.onchange=()=>act(async()=>{try{await window.LumoraPlayback.seek(Number(range.value));}finally{editing=false;}});
  }
  const c=s.context,title=window.MOCK?.getWork?.(`${c.work_kind}:${c.work_id}`)?.title||'当前影片';
  bar.querySelector('[data-play-title]').textContent=title;bar.querySelector('[data-play-status]').textContent=labels[s.state]||s.state;
  const terminal=['error','ended','stopped'].includes(s.state),range=bar.querySelector('input');
  bar.querySelector('[data-play-toggle]').textContent=s.state==='paused'?'继续':'暂停';
  for(const el of bar.querySelectorAll('button:not([data-play-hide]),input'))el.disabled=busy||terminal;
  range.max=String(s.engine?.duration_sec||1);if(!editing)range.value=String(s.engine?.position_sec||0);
  bar.querySelector('[data-play-time]').textContent=`${time(s.engine?.position_sec)} / ${time(s.engine?.duration_sec)}`;
 }
 async function refresh(){if(busy||document.hidden)return;try{render(await window.LumoraPlayback.queryState());}catch{}}
 async function act(fn){if(busy)return;busy=true;try{await fn();}catch(e){if(typeof toast==='function')toast(e.message);}finally{busy=false;await refresh();}}
 window.addEventListener('lumora-playback-opened',e=>{render(e.detail);bar.hidden=false;if(!timer)timer=setInterval(refresh,1000);});
 window.addEventListener('beforeunload',()=>clearInterval(timer));
})();
