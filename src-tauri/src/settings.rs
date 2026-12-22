use directories::ProjectDirs;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct SkinCustomizations {
    pub accent_color: String,
    pub font_family: String,
    pub font_size: u8,
    pub bg_image: String,
    pub opacity: f32,
    pub reduced_motion: bool,
    pub disable_effects: bool,
}

impl Default for SkinCustomizations {
    fn default() -> Self {
        Self {
            accent_color: "".to_string(),
            font_family: "Malgun Gothic, Pretendard, Segoe UI, sans-serif".to_string(),
            font_size: 14,
            bg_image: "".to_string(),
            opacity: 1.0,
            reduced_motion: false,
            disable_effects: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct WindowBounds {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

impl Default for WindowBounds {
    fn default() -> Self {
        Self {
            x: 120,
            y: 120,
            width: 380,
            height: 520,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AppSettings {
    pub skin_id: String,
    pub active_custom_skin_id: Option<String>,
    pub lightweight_mode: bool,
    pub animation_fps: u8,
    pub custom: SkinCustomizations,
    pub volume: f32,
    pub muted: bool,
    pub repeat_mode: String, // "off" | "all" | "one"
    pub shuffle: bool,
    pub speed: f32,
    pub eq_enabled: bool,
    pub eq_gains: [f32; 10],
    pub normalize_enabled: bool,
    pub vinyl_noise_enabled: bool,
    pub output_device: Option<String>,
    pub wasapi_exclusive: bool,
    pub close_to_tray: bool,
    pub auto_resume_play: bool,
    pub remember_position: bool,
    pub seek_step_sec: u32,
    pub include_subfolders: bool,
    pub support_archives: bool,
    pub auto_load_sibling_tracks: bool,
    pub open_file_mode: String, // "append" | "replace"
    pub show_title_in_taskbar: bool,
    pub show_track_toast: bool,
    pub recent_limit_enabled: bool,
    pub recent_limit_count: usize,
    pub recent_period_enabled: bool,
    pub recent_period_value: u32,
    pub recent_period_unit: String, // "day" | "week" | "month"
    pub most_limit_enabled: bool,
    pub most_limit_count: usize,
    pub most_min_plays_enabled: bool,
    pub most_min_plays: i32,
    pub last_track_path: Option<String>,
    pub last_position_sec: f64,
    pub last_queue: Vec<String>,
    pub last_queue_index: usize,
    pub watched_folders: Vec<String>,
    pub toolbar_current: Vec<String>,
    pub toolbar_available: Vec<String>,
    pub lyrics_window_bounds: WindowBounds,
    pub playlist_window_bounds: WindowBounds,
    pub osd_window_bounds: WindowBounds,
    pub main_window_bounds: Option<WindowBounds>,
    pub settings_window_bounds: Option<WindowBounds>,
    pub lyrics_open: bool,
    pub playlist_open: bool,
    pub associated_extensions: Vec<String>,
    pub assoc_notify: bool,
    pub language: String,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            skin_id: "01-ongi-classic".to_string(),
            active_custom_skin_id: None,
            lightweight_mode: false,
            animation_fps: 60,
            custom: SkinCustomizations::default(),
            volume: 0.8,
            muted: false,
            repeat_mode: "off".to_string(),
            shuffle: false,
            speed: 1.0,
            eq_enabled: false,
            eq_gains: [0.0; 10],
            normalize_enabled: false,
            vinyl_noise_enabled: false,
            output_device: None,
            wasapi_exclusive: false,
            close_to_tray: false,
            auto_resume_play: false,
            remember_position: true,
            seek_step_sec: 5,
            include_subfolders: true,
            support_archives: true,
            auto_load_sibling_tracks: true,
            open_file_mode: "append".to_string(),
            show_title_in_taskbar: true,
            show_track_toast: true,
            recent_limit_enabled: true,
            recent_limit_count: 100,
            recent_period_enabled: true,
            recent_period_value: 2,
            recent_period_unit: "week".to_string(),
            most_limit_enabled: true,
            most_limit_count: 100,
            most_min_plays_enabled: true,
            most_min_plays: 3,
            last_track_path: None,
            last_position_sec: 0.0,
            last_queue: Vec::new(),
            last_queue_index: 0,
            watched_folders: Vec::new(),
            toolbar_current: vec![
                "open_file".into(),
                "add_folder".into(),
                "skin".into(),
                "eq".into(),
                "lyrics".into(),
                "mini".into(),
                "settings".into(),
            ],
            toolbar_available: vec![
                "ab_repeat".into(),
                "speed".into(),
                "detach_lyrics".into(),
                "detach_playlist".into(),
                "osd_lyrics".into(),
                "duplicates".into(),
                "batch_edit".into(),
                "formats".into(),
                "backup".into(),
            ],
            lyrics_window_bounds: WindowBounds { x: 140, y: 140, width: 380, height: 500 },
            playlist_window_bounds: WindowBounds { x: 540, y: 140, width: 420, height: 560 },
            osd_window_bounds: WindowBounds { x: 300, y: 680, width: 680, height: 96 },
            main_window_bounds: None,
            settings_window_bounds: None,
            lyrics_open: false,
            playlist_open: false,
            associated_extensions: Vec::new(),
            assoc_notify: true,
            language: "ko".to_string(),
        }
    }
}

pub fn data_dir() -> PathBuf {
    if let Ok(custom) = std::env::var("ONGI_PROFILE_DIR") {
        let p = PathBuf::from(custom);
        let _ = fs::create_dir_all(&p);
        return p;
    }
    if let Some(proj) = ProjectDirs::from("com", "ONGI", "ONGI_Music_Player_Antigravity") {
        let p = proj.data_local_dir().to_path_buf();
        let _ = fs::create_dir_all(&p);
        return p;
    }
    let fallback = std::env::temp_dir().join("ONGI_Music_Player_Antigravity");
    let _ = fs::create_dir_all(&fallback);
    fallback
}

pub fn settings_path() -> PathBuf {
    data_dir().join("ongi_settings.json")
}

pub fn load_settings() -> AppSettings {
    let path = settings_path();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(parsed) = serde_json::from_str::<AppSettings>(&raw) {
            return parsed;
        }
    }
    AppSettings::default()
}

pub fn save_settings(settings: &AppSettings) -> Result<(), String> {
    let path = settings_path();
    let json = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    fs::write(&path, json).map_err(|e| e.to_string())
}
