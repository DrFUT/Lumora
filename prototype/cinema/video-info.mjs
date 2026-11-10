// RECONSTRUCTED_FOR_CINEMA_UI_BASELINE — derives a display-only HUD from the
// metadata already exposed by the controlled Player queryState snapshot.
function finite(value){if(value===null||value===undefined||value==='')return null;return Number.isFinite(Number(value))?Number(value):null;}
function clock(value){
 const seconds=finite(value);if(seconds===null)return'--:--';
 const total=Math.max(0,Math.floor(seconds)),hours=Math.floor(total/3600),minutes=Math.floor(total/60)%60,rest=total%60;
 return hours?`${hours}:${String(minutes).padStart(2,'0')}:${String(rest).padStart(2,'0')}`:`${String(minutes).padStart(2,'0')}:${String(rest).padStart(2,'0')}`;
}
function selected(tracks,type){return (Array.isArray(tracks)?tracks:[]).find(track=>track?.type===type&&track.selected)|| (Array.isArray(tracks)?tracks:[]).find(track=>track?.type===type)||null;}
export function metricText(value,loaded){return value??(loaded?'不可用':'读取中');}
export function buildVideoInfo(snapshot={},filename='当前影片'){
 const engine=snapshot?.engine||{},params=engine.video_params||{},tracks=Array.isArray(engine.tracks)?engine.tracks:[],stats=engine.runtime_stats||{};
 const position=finite(engine.position_sec),duration=finite(engine.duration_sec),percent=duration&&position!==null?Math.max(0,Math.min(100,position/duration*100)):null;
 const video=selected(tracks,'video'),audio=selected(tracks,'audio'),subtitle=tracks.filter(track=>track?.type==='sub');
 const dimensions=finite(params.w)!==null&&finite(params.h)!==null?`${params.w} × ${params.h}`:null;
 const aspect=params['aspect-name']||(finite(params.w)>0&&finite(params.h)>0?`${(params.w/params.h).toFixed(2)}:1`:null),videoCodec=video?.codec||null;
 const audioCodec=audio?.codec||null,audioTracks=tracks.filter(track=>track?.type==='audio'),subtitleTracks=tracks.filter(track=>track?.type==='sub');
 const detail=track=>[track?.id&&`#${track.id}`,track?.lang,track?.title,track?.codec].filter(Boolean).join(' · ');
 return {
  filename:String(filename||'当前影片'),
  timeline:`${clock(position)} / ${clock(duration)}${percent===null?'':` (${percent.toFixed(1)}%)`}`,
  video:[dimensions,aspect,videoCodec].filter(Boolean).join(' · ')||'暂无视频信息',
  audio:[audio?.codec,engine.current_ao].filter(Boolean).join(' · ')||'暂无音频信息',
  decoder:[engine.hwdec_current,engine.current_vo,params['hw-pixelformat']].filter(Boolean).join(' · ')||'暂无渲染信息',
  tracks:`音频 ${audioTracks.length} · 字幕 ${subtitleTracks.length}`,
  resolution:dimensions,aspect,videoCodec,audioCodec,audioOutput:engine.current_ao||null,audioTracks:audioTracks.length,subtitleTracks:subtitleTracks.length,
  audioDetails:audioTracks.map(detail).filter(Boolean).join(' / ')||'暂无音轨详细信息',
  subtitleDetails:subtitleTracks.map(detail).filter(Boolean).join(' / ')||'暂无字幕轨道详细信息',
  advancedDecoder:engine.hwdec_current||null,advancedVideoOutput:engine.current_vo||null,advancedPixelFormat:params['hw-pixelformat']||null,advancedAudioOutput:engine.current_ao||null,audioDevice:engine.audio_device||null,
  speed:finite(engine.speed)!==null?`${engine.speed}×`:null,
  cpu:finite(stats.cpu_percent)!==null?`${stats.cpu_percent.toFixed(1)}%`:null,
  gpu:finite(stats.gpu_percent)!==null?`${stats.gpu_percent.toFixed(1)}%`:null,
  vram:finite(stats.vram_used_mb)!==null&&finite(stats.vram_total_mb)!==null?`${Math.round(stats.vram_used_mb)} / ${Math.round(stats.vram_total_mb)} MB`:null,
  frames:finite(stats.frame_current)!==null?`${Math.round(stats.frame_current)}${finite(stats.frame_total)!==null?` / ${Math.round(stats.frame_total)}`:''}`:null,
  fps:finite(stats.fps)!==null?`${stats.fps.toFixed(2)} fps`:null,
  bitrate:finite(stats.bitrate_kbps)!==null?`${(stats.bitrate_kbps/1000).toFixed(2)} Mbps${stats.bitrate_source==='average'?'（平均）':''}`:null,
  network:finite(stats.network_kbps)!==null?`${(stats.network_kbps/1000).toFixed(2)} Mbps`:stats.network_source==='local'?'本地文件':null,
 };
}
