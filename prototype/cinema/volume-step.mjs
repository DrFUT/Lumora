// RECONSTRUCTED_FOR_CINEMA_UI_BASELINE — shared input normalization.
export function clampVolume(value){return Math.max(0,Math.min(100,Number.isFinite(value)?value:100));}
export function volumeFromKey(current,key,step=5){return clampVolume(current+(key==='ArrowUp'?step:key==='ArrowDown'?-step:0));}
export function volumeFromWheel(current,delta,step=5){return clampVolume(current+(delta>0?step:delta<0?-step:0));}
