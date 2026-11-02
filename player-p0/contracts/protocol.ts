/** DRAFT v1. P0 contract only; not registered as Lumora IPC. */
export type UUID = string;
export type WorkKind = 'movie' | 'series' | 'documentary' | 'anime' | 'variety' | 'homevideo' | 'other';
export interface MediaContext {
  work_id: number; // SQLite ID, NOT the UI's "movie:12" string
  work_kind: WorkKind;
  media_file_id: number; // resolved ONCE by Lumora; immutable during a session
  episode_id: number | null;
}
export interface OpenRequest {
  schemaVersion: 1;
  request_id: UUID;
  context: MediaContext;
  location: { uri: string; type: string }; // private integration -> Core only
  startPolicy: 'from-start'; // history is informational, not resume position
}
export type PlaybackState = 'opening' | 'playing' | 'paused' | 'buffering' | 'seeking' | 'ended' | 'stopped' | 'error';
export type Action = 'queryState' | 'queryCapabilities' | 'queryTracks' | 'play' | 'pause' | 'stop' | 'seek' | 'setVolume' | 'selectTrack';
export type ControlledCommand = {
  schemaVersion: 1;
  request_id: UUID;
  session_id: UUID;
} & (
  { action: 'queryState' | 'queryCapabilities' | 'queryTracks' | 'play' | 'pause' | 'stop'; args: Record<string, never> }
  | { action: 'seek'; args: { position_sec: number } }
  | { action: 'setVolume'; args: { volume: number } } // 0..100
  | { action: 'selectTrack'; args: { track_type: 'audio'; track_id: number } | { track_type: 'sub'; track_id: number | null } } // only subtitles can be disabled
);
export interface Capability {
  engine: string;
  commands: Action[];
  video: { fullscreen: boolean; hwdec: 'active' | 'software' | 'unknown'; hdr: 'unknown' | 'sdr-tonemap' | 'passthrough' };
}
export interface Track { id: number; type: 'audio' | 'sub'; language: string | null; title: string | null; selected: boolean }
export interface Snapshot {
  schemaVersion: 1;
  session_id: UUID;
  last_sequence: number;
  context: MediaContext;
  state: PlaybackState;
  position_sec: number | null;
  duration_sec: number | null;
  volume: number;
  error: { code: string; retryable: boolean } | null;
  // No URL, HTTP headers, filesystem path, arbitrary mpv property or command.
}
export type EventPayload =
  | { type: 'started'; payload: { played_at: number } } // first real playback, unix seconds
  | { type: 'stateChanged'; payload: { state: PlaybackState } }
  | { type: 'progress'; payload: { position_sec: number; duration_sec: number | null } }
  | { type: 'ended'; payload: { reason: 'eof' } }
  | { type: 'stopped'; payload: { reason: 'user' | 'replaced' | 'shutdown' } }
  | { type: 'error'; payload: { code: string; retryable: boolean } };
export type PlaybackEvent = {
  schemaVersion: 1;
  event_id: UUID;
  session_id: UUID;
  sequence: number; // 1-based; assigned by the single event service, ALL event kinds
  occurred_at: string; // RFC3339 UTC
  context: MediaContext;
} & EventPayload;
export type Reply<T> = {
  schemaVersion: 1; request_id: UUID; session_id: UUID;
} & ({ ok: true; data: T } | { ok: false; error: { code: string; retryable: boolean } });
export interface HistoryRecord { work_id: number; media_file_id: number; played_at: number }
export interface HistoryPort {
  recordStarted(event: Extract<PlaybackEvent, { type: 'started' }>): Promise<Reply<{ history_id: number }>>;
  list(context: Pick<MediaContext, 'work_id' | 'media_file_id'>): Promise<HistoryRecord[]>;
}
export interface EngineAdapter {
  open(privateLocation: OpenRequest['location']): Promise<void>;
  control(command: ControlledCommand): Promise<void>;
  snapshot(): Promise<Pick<Snapshot, 'position_sec' | 'duration_sec' | 'volume' | 'error'>>;
  dispose(): Promise<void>;
}
