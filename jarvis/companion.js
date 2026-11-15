import {taskNames} from './task-ui.js';
import {action,connect} from './client.js';
export const labels={idle:'待机中',listening:'倾听中',thinking:'思考中',speaking:'交流中',working:'工作中',sleeping:'休息中'};
export function pixels(element) {
  const map=['..###..','.#####.','#######','##.#.##','#######','.##.##.','..###..'];
  element.replaceChildren(...map.flatMap((row,y)=>[...row].map((cell,x)=>{
    const p=document.createElement('span');p.className='pixel';
    if(cell==='#')p.classList.add(x===3&&y===3?'core':'lit');
    if(y===3&&(x===2||x===4))p.classList.add('eye');
    return p;
  })));
}
export function renderCompanion(root,s) {
  root.className='companion '+s.companion.currentState;
  const task=[...(s.tasks||[])].reverse().find(t=>t.status==='running');root.dataset.task=task?(taskNames[task.name]||'执行中'):'';
  root.title=task?'Jarvis · '+(taskNames[task.name]||'执行中'):'';
  root.setAttribute('aria-label','Jarvis · '+labels[s.companion.currentState]);
  document.documentElement.dataset.theme=s.settings.theme;
  document.documentElement.classList.toggle('reduce-motion',s.settings.reduceMotion);
}
export function activate(root,{drag=false}={}) {
  let start=null,moved=false;
  root.addEventListener('pointerdown',e=>{start={x:e.screenX,y:e.screenY};moved=false;});
  root.addEventListener('pointermove',e=>{
    if(!start||!(e.buttons&1))return;
    if(Math.hypot(e.screenX-start.x,e.screenY-start.y)>5){moved=true;start=null;if(drag)action('drag').catch(showError);}
  });
  root.addEventListener('click',()=>{if(!moved)action('open').catch(showError);});
  root.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();action('open').catch(showError);}});
}
export function showError(error){const out=document.querySelector('[role=status]');if(out)out.textContent=String(error?.message||error);}
if(document.body.dataset.companion==='floating') {
  const root=document.querySelector('.companion');pixels(root.querySelector('.pixel-character'));activate(root,{drag:true});
  connect(s=>{renderCompanion(root,s);document.querySelector('#floatingStatus').textContent=s.settings.showStatus?labels[s.companion.currentState]:'';}).catch(showError);
  document.querySelectorAll('[data-op]').forEach(b=>b.addEventListener('click',()=>action(b.dataset.op,b.dataset.mode?{mode:b.dataset.mode}:{}).catch(showError)));
}
