// Presentation-only title normalization for the Cinema title rail.
export function cinemaTitle(raw){const name=String(raw||'当前影片').split(/[\\/]/).pop().replace(/\.[^.]+$/,'');const clean=name.replace(/[._]+/g,' ').replace(/\b(2160p|1080p|720p|WEB[- ]?DL|Blu[- ]?Ray|HDR|HEVC|H\.?265|AAC|x264|x265)\b.*$/i,'').trim();return clean||name||'当前影片';}
