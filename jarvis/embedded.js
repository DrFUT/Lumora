import './lumora-bridge.js';
import {action,connect,native} from './client.js';
import {pixels,renderCompanion,activate} from './companion.js';
if(native) {
 const css=document.createElement('link');css.rel='stylesheet';css.href=new URL('./embedded.css',import.meta.url).href;document.head.append(css);
 const host=document.createElement('aside');host.id='jarvisEmbedded';host.hidden=true;
 host.innerHTML='<div class="companion" role="button" tabindex="0"><div class="pixel-character" aria-hidden="true"></div></div><nav aria-label="Jarvis"><button data-open>Jarvis</button><button data-float>悬浮</button><button data-hide aria-label="隐藏 Jarvis">×</button></nav>';
 document.body.append(host);pixels(host.querySelector('.pixel-character'));activate(host.querySelector('.companion'));
 const launcher=document.createElement('button');launcher.id='jarvisLauncher';launcher.textContent='J';launcher.setAttribute('aria-label','恢复 Jarvis');document.body.append(launcher);
 host.querySelector('[data-open]').onclick=()=>action('open');
 host.querySelector('[data-float]').onclick=()=>action('mode',{mode:'floating'});
 host.querySelector('[data-hide]').onclick=()=>action('mode',{mode:'hidden'});
 launcher.onclick=()=>action('mode',{mode:'restore'});
 connect(s=>{host.hidden=s.companion.displayMode!=='embedded';launcher.hidden=s.companion.displayMode!=='hidden';renderCompanion(host.querySelector('.companion'),s);}).catch(()=>{host.hidden=true;launcher.hidden=true;});
}
