// RECONSTRUCTED_FOR_CINEMA_UI_BASELINE — lightweight inline linear icons.
const paths={play:'<path d="m8 5 11 7-11 7z"/>',pause:'<path d="M8 5v14M16 5v14"/>',stop:'<rect x="6" y="6" width="12" height="12" rx="1"/>',mute:'<path d="M4 10v4h4l5 4V6l-5 4zM17 9l4 6m0-6-4 6"/>',volume:'<path d="M4 10v4h4l5 4V6l-5 4zM17 9a5 5 0 0 1 0 6m2-9a9 9 0 0 1 0 12"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',minimize:'<path d="M5 12h14"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',settings:'<circle cx="12" cy="12" r="3"/><path d="m19 12 2 1-2 4-2-1-3 2v2H10v-2l-3-2-2 1-2-4 2-1V9L3 8l2-4 2 1 3-2V1h4v2l3 2 2-1 2 4-2 1z"/>',fullscreen:'<path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4"/>',maximize:'<rect x="5" y="5" width="14" height="14" rx="1"/>'};
paths.audio='<path d="M5 10v4h3l5 4V6l-5 4zM17 9v6m4-9v12"/>';
paths.subtitle='<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M6 13h5m2 0h5M6 16h3m2 0h7"/>';
paths.previous='<path d="M6 5v14M19 6l-9 6 9 6z"/>';
paths.next='<path d="M18 5v14M5 6l9 6-9 6z"/>';
export function icon(name){return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths[name]||''}</svg>`;}
