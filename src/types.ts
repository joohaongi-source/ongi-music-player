export interface SkinCustomizations {
  accent_color: string;
  font_family: string;
  font_size: number;
  bg_image: string;
  opacity: number;
  reduced_motion: boolean;
  disable_effects: boolean;
}

export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AppSettings {
  skin_id: string;
  active_custom_skin_id: string | null;
  lightweight_mode: boolean;
  animation_fps: number;
  custom: SkinCustomizations;
  volume: number;
  muted: boolean;
  repeat_mode: "off" | "all" | "one";
  shuffle: boolean;
  speed: number;
  eq_enabled: boolean;
  eq_gains: number[];
  normalize_enabled: boolean;
  vinyl_noise_enabled: boolean;
  output_device: string | null;
  wasapi_exclusive: boolean;
  close_to_tray: boolean;
  auto_resume_play: boolean;
  remember_position: boolean;
  seek_step_sec: number;
  include_subfolders: boolean;
  support_archives: boolean;
  auto_load_sibling_tracks: boolean;
  open_file_mode: "append" | "replace";
  show_title_in_taskbar: boolean;
  show_track_toast: boolean;
  recent_limit_enabled: boolean;
  recent_limit_count: number;
  recent_period_enabled: boolean;
  recent_period_value: number;
  recent_period_unit: "day" | "week" | "month";
  most_limit_enabled: boolean;
  most_limit_count: number;
  most_min_plays_enabled: boolean;
  most_min_plays: number;
  last_track_path: string | null;
  last_position_sec: number;
  last_queue: string[];
  last_queue_index: number;
  watched_folders: string[];
  toolbar_current: string[];
  toolbar_available: string[];
  lyrics_window_bounds: WindowBounds;
  playlist_window_bounds: WindowBounds;
  osd_window_bounds: WindowBounds;
  main_window_bounds?: WindowBounds | null;
  settings_window_bounds?: WindowBounds | null;
  lyrics_open?: boolean;
  playlist_open?: boolean;
  associated_extensions: string[];
  assoc_notify: boolean;
  language: string;
}

export interface PlaybackState {
  path: string | null;
  playing: boolean;
  paused: boolean;
  position_sec: number;
  duration_sec: number;
  seekable: boolean;
  sample_rate: number;
  channels: number;
  codec_name: string;
  volume: number;
  muted: boolean;
  speed: number;
  ab_start: number | null;
  ab_end: number | null;
  eq_enabled: boolean;
  eq_gains: number[];
  normalize_enabled: boolean;
  vinyl_noise_enabled: boolean;
  output_device: string;
  wasapi_mode: string;
  bit_exact_status: string;
  vu_left: number;
  vu_right: number;
  bass_level: number;
  spectrum_bands: number[];
  track_ended: boolean;
  gapless_switched: boolean;
  last_error: string | null;
  open_to_sound_ms: number | null;
}

export interface TrackRecord {
  id: number;
  path: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  year: number;
  duration_sec: number;
  format: string;
  bitrate: number;
  sample_rate: number;
  file_size: number;
  content_hash: string;
  rating: number;
  favorite: boolean;
  tags: string;
  memo: string;
  play_count: number;
  last_played: string | null;
  missing: boolean;
}

export interface AudioDeviceInfo {
  name: string;
  is_default: boolean;
  default_sample_rate: number;
  channels: number;
  exclusive_note: string;
}

export interface LyricLine {
  time_sec: number | null;
  text: string;
}

export interface LyricsDocument {
  source_path: string | null;
  format: "lrc" | "txt" | "none";
  offset_ms: number;
  lines: LyricLine[];
  raw_text: string;
}

export interface PhotoTransform {
  zoom: number;
  offset_x: number;
  offset_y: number;
  rotation: number;
  flip_h: boolean;
  fit_mode: "cover" | "contain";
  brightness: number;
  contrast: number;
  bg_opacity: number;
  blur_px: number;
  gradient_strength: number;
  spin_picture_disc: boolean;
}

export interface FreeLayoutWidget {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  visible: boolean;
  locked: boolean;
  opacity: number;
}

export interface StudioEffectItem {
  id: string;
  kind: "snow" | "rain" | "stars" | "fireworks" | "bokeh" | "lens_flare" | "film_grain";
  style_variant?: string;
  x: number;
  y: number;
  scale: number;
  intensity: number;
  music_reactive: boolean;
  enabled: boolean;
}

export interface StudioTextItem {
  id: string;
  text: string;
  x: number;
  y: number;
  font_size: number;
  color: string;
  font_family: string;
  bold: boolean;
  shadow: boolean;
  bg_pill: boolean;
}

export interface AutoInfoStickerConfig {
  enabled: boolean;
  preset: "none" | "stamp" | "label" | "polaroid_caption" | "tape_note";
  show_title: boolean;
  show_artist: boolean;
  show_date: boolean;
  x: number;
  y: number;
  scale: number;
  color: string;
}

export interface StudioStickerItem {
  id: string;
  src: string;
  x: number;
  y: number;
  size: number;
  rotation: number;
  opacity: number;
  animation:
    | "none"
    | "wiggle"
    | "heartbeat"
    | "sparkle"
    | "cinema_breathe"
    | "bounce"
    | "dance"
    | "float"
    | "music_pulse";
  entrance?: "none" | "sparkle_in" | "cinema_fade" | "pop_in";
  border_width?: number;
  border_color?: string;
  bg_style?: "none" | "glass" | "solid_circle" | "solid_card";
}

export type FrameStyleId =
  | "none"
  | "feather"
  | "stamp"
  | "postcard"
  | "tape"
  | "minimal_white"
  | "minimal_line"
  | "minimal_glass"
  | "polaroid"
  | "filmstrip";

export interface CustomPhotoSkin {
  id: string;
  name: string;
  template_id: string;
  proposal_id: "A" | "B" | "C" | "custom";
  favorite: boolean;
  photos: string[];
  thumbnail: string;
  dominant_color: string;
  secondary_color: string;
  text_color: string;
  accent_color: string;
  panel_bg: string;
  font_family: string;
  font_size: number;
  icon_style: "classic" | "minimal" | "metallic";
  button_opacity: number;
  transform: PhotoTransform;
  free_widgets: FreeLayoutWidget[];
  slideshow_interval_sec: number;
  frame_style?: FrameStyleId;
  music_reactive_frame?: boolean;
  effects?: StudioEffectItem[];
  texts?: StudioTextItem[];
  auto_sticker?: AutoInfoStickerConfig;
  stickers?: StudioStickerItem[];
  created_at: string;
  updated_at: string;
}

export interface StudioThemePreset {
  id: string;
  name: string;
  category: string;
  frame_style: FrameStyleId;
  music_reactive_frame: boolean;
  font_family: string;
  accent_color: string;
  effects: StudioEffectItem[];
  texts: StudioTextItem[];
  auto_sticker: AutoInfoStickerConfig;
  stickers: StudioStickerItem[];
  created_at: string;
  builtin?: boolean;
  sample_photo?: string;
}

export interface CustomStickerAsset {
  id: string;
  name: string;
  src: string;
  created_at: string;
}

export interface AutoSkinRule {
  id: string;
  match_type: "track" | "album" | "artist" | "playlist" | "genre" | "folder";
  match_value: string;
  skin_ids: string[];
  selection_mode: "sequential" | "random";
  enabled: boolean;
}

export interface AutoSkinConfig {
  enabled: boolean;
  pinned_current: boolean;
  priority_order: string[];
  rules: AutoSkinRule[];
}

export interface FormatSupportRow {
  extension: string;
  container: string;
  codec: string;
  module: string;
  playback: string;
  seek: string;
  tags_cover: string;
  notes: string;
}
