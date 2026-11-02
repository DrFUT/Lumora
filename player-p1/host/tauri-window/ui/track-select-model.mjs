export function trackSelectModel(tracks, type) {
  const matching = Array.isArray(tracks) ? tracks.filter(track => track?.type === type) : [];
  return {
    value: String(matching.find(track => track.selected)?.id ?? ''),
    options: matching.map(track => ({
      value: String(track.id),
      label: `${track.id}: ${[track.lang, track.title, track.codec].filter(Boolean).join(' · ') || `${type} ${track.id}`}`,
    })),
  };
}
