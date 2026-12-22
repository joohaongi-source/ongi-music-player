use crate::settings::data_dir;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct PhotoTransform {
    pub zoom: f32,
    pub offset_x: f32,
    pub offset_y: f32,
    pub rotation: i32,
    pub flip_h: bool,
    pub fit_mode: String, // "cover" | "contain"
    pub brightness: f32,
    pub contrast: f32,
    pub bg_opacity: f32,
    pub blur_px: f32,
    pub gradient_strength: f32,
    pub spin_picture_disc: bool,
}

impl Default for PhotoTransform {
    fn default() -> Self {
        Self {
            zoom: 1.0,
            offset_x: 0.0,
            offset_y: 0.0,
            rotation: 0,
            flip_h: false,
            fit_mode: "cover".to_string(),
            brightness: 1.0,
            contrast: 1.0,
            bg_opacity: 0.92,
            blur_px: 0.0,
            gradient_strength: 0.42,
            spin_picture_disc: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FreeLayoutWidget {
    pub id: String,
    pub label: String,
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
    pub visible: bool,
    pub locked: bool,
    pub opacity: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct StudioEffectItem {
    pub id: String,
    pub kind: String, // "snow" | "rain" | "stars" | "fireworks" | "bokeh" | "lens_flare" | "film_grain"
    pub style_variant: String, // snow: light/heavy/mixed, rain: drizzle/normal/shower/window_drops, stars: diamond/gold_star/shooting/cluster, fireworks: burst/heart/willow/pastel
    pub x: f32,       // 0..100 (% 중심 좌표)
    pub y: f32,       // 0..100 (% 중심 좌표)
    pub scale: f32,   // 0.4..2.0
    pub intensity: f32, // 0.1..1.0
    pub music_reactive: bool,
    pub enabled: bool,
}

impl Default for StudioEffectItem {
    fn default() -> Self {
        Self {
            id: format!("eff_{}", Utc::now().timestamp_millis()),
            kind: "snow".to_string(),
            style_variant: "mixed".to_string(),
            x: 50.0,
            y: 50.0,
            scale: 1.0,
            intensity: 0.7,
            music_reactive: false,
            enabled: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct StudioTextItem {
    pub id: String,
    pub text: String,
    pub x: f32, // 0..100 (%)
    pub y: f32, // 0..100 (%)
    pub font_size: u8,
    pub color: String,
    pub font_family: String,
    pub bold: bool,
    pub shadow: bool,
    pub bg_pill: bool,
}

impl Default for StudioTextItem {
    fn default() -> Self {
        Self {
            id: format!("txt_{}", Utc::now().timestamp_millis()),
            text: "오늘의 음악".to_string(),
            x: 50.0,
            y: 82.0,
            font_size: 16,
            color: "#ffffff".to_string(),
            font_family: "Malgun Gothic, Pretendard, Segoe UI, sans-serif".to_string(),
            bold: true,
            shadow: true,
            bg_pill: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AutoInfoStickerConfig {
    pub enabled: bool,
    pub preset: String, // "none" | "stamp" | "label" | "polaroid_caption" | "tape_note"
    pub show_title: bool,
    pub show_artist: bool,
    pub show_date: bool,
    pub x: f32, // 0..100 (%)
    pub y: f32, // 0..100 (%)
    pub scale: f32,
    pub color: String,
}

impl Default for AutoInfoStickerConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            preset: "stamp".to_string(),
            show_title: true,
            show_artist: true,
            show_date: true,
            x: 50.0,
            y: 86.0,
            scale: 1.0,
            color: "#ffffff".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct StudioStickerItem {
    pub id: String,
    pub src: String, // "/stickers/..." or "data:image/..."
    pub x: f32,      // 0..100 (%)
    pub y: f32,      // 0..100 (%)
    pub size: f32,   // 28..200 (px)
    pub rotation: f32,
    pub opacity: f32,
    pub animation: String,    // "none" | "wiggle" | "heartbeat" | "sparkle" | "cinema_breathe" | "bounce" | "dance" | "float" | "music_pulse"
    pub entrance: String,     // "none" | "sparkle_in" | "cinema_fade" | "pop_in"
    pub border_width: u8,     // 0..6 (pt)
    pub border_color: String, // "#ffffff" 등
    pub bg_style: String,     // "none" | "glass" | "solid_circle" | "solid_card"
}

impl Default for StudioStickerItem {
    fn default() -> Self {
        Self {
            id: format!("stk_{}", Utc::now().timestamp_millis()),
            src: String::new(),
            x: 78.0,
            y: 26.0,
            size: 74.0,
            rotation: 0.0,
            opacity: 1.0,
            animation: "none".to_string(),
            entrance: "none".to_string(),
            border_width: 0,
            border_color: "#ffffff".to_string(),
            bg_style: "none".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct CustomPhotoSkin {
    pub id: String,
    pub name: String,
    pub template_id: String, // "photo-01-full" .. "photo-10-free"
    pub proposal_id: String, // "A" | "B" | "C" | "custom"
    pub favorite: bool,
    pub photos: Vec<String>, // data URLs or "/studio_samples/..."
    pub thumbnail: String,   // auto-generated preview data URL
    pub dominant_color: String,
    pub secondary_color: String,
    pub text_color: String,
    pub accent_color: String,
    pub panel_bg: String,
    pub font_family: String,
    pub font_size: u8,
    pub icon_style: String, // "classic" | "minimal" | "metallic"
    pub button_opacity: f32,
    pub transform: PhotoTransform,
    pub free_widgets: Vec<FreeLayoutWidget>,
    pub slideshow_interval_sec: u32,
    // Studio V2 decorations
    pub frame_style: String, // "none" | "feather" | "stamp" | "postcard" | "tape" | "minimal_white" | "minimal_line" | "minimal_glass" | "polaroid" | "filmstrip" | "vinyl_jacket"
    pub music_reactive_frame: bool,
    pub effects: Vec<StudioEffectItem>,
    pub texts: Vec<StudioTextItem>,
    pub auto_sticker: AutoInfoStickerConfig,
    pub stickers: Vec<StudioStickerItem>,
    pub created_at: String,
    pub updated_at: String,
}

impl Default for CustomPhotoSkin {
    fn default() -> Self {
        let now = Utc::now().to_rfc3339();
        Self {
            id: format!("skin_{}", Utc::now().timestamp_millis()),
            name: String::new(),
            template_id: "photo-01-full".to_string(),
            proposal_id: "A".to_string(),
            favorite: false,
            photos: Vec::new(),
            thumbnail: String::new(),
            dominant_color: "#2b241f".to_string(),
            secondary_color: "#c86d41".to_string(),
            text_color: "#f8f4ee".to_string(),
            accent_color: "#e68a5c".to_string(),
            panel_bg: "rgba(22, 18, 15, 0.56)".to_string(),
            font_family: "Malgun Gothic, Pretendard, Segoe UI, sans-serif".to_string(),
            font_size: 14,
            icon_style: "classic".to_string(),
            button_opacity: 0.92,
            transform: PhotoTransform::default(),
            free_widgets: Vec::new(),
            slideshow_interval_sec: 8,
            frame_style: "none".to_string(),
            music_reactive_frame: false,
            effects: Vec::new(),
            texts: Vec::new(),
            auto_sticker: AutoInfoStickerConfig::default(),
            stickers: Vec::new(),
            created_at: now.clone(),
            updated_at: now,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct StudioThemePreset {
    pub id: String,
    pub name: String,
    pub category: String, // "계절" | "감성" | "빈티지" | "내 테마" 등
    pub frame_style: String,
    pub music_reactive_frame: bool,
    pub font_family: String,
    pub accent_color: String,
    pub effects: Vec<StudioEffectItem>,
    pub texts: Vec<StudioTextItem>,
    pub auto_sticker: AutoInfoStickerConfig,
    pub stickers: Vec<StudioStickerItem>,
    pub created_at: String,
}

impl Default for StudioThemePreset {
    fn default() -> Self {
        Self {
            id: format!("preset_{}", Utc::now().timestamp_millis()),
            name: "나만의 테마".to_string(),
            category: "내 테마".to_string(),
            frame_style: "minimal_white".to_string(),
            music_reactive_frame: false,
            font_family: "Malgun Gothic, Pretendard, Segoe UI, sans-serif".to_string(),
            accent_color: "#e68a5c".to_string(),
            effects: Vec::new(),
            texts: Vec::new(),
            auto_sticker: AutoInfoStickerConfig::default(),
            stickers: Vec::new(),
            created_at: Utc::now().to_rfc3339(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CustomStickerAsset {
    pub id: String,
    pub name: String,
    pub src: String, // data:image/*
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutoSkinRule {
    pub id: String,
    pub match_type: String, // "track" | "album" | "artist" | "playlist" | "genre" | "folder"
    pub match_value: String,
    pub skin_ids: Vec<String>,
    pub selection_mode: String, // "sequential" | "random"
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AutoSkinConfig {
    pub enabled: bool,
    pub pinned_current: bool,
    pub priority_order: Vec<String>,
    pub rules: Vec<AutoSkinRule>,
}

impl Default for AutoSkinConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            pinned_current: false,
            priority_order: vec![
                "track".into(),
                "album".into(),
                "artist".into(),
                "playlist".into(),
                "genre".into(),
                "folder".into(),
            ],
            rules: Vec::new(),
        }
    }
}

fn skins_dir() -> PathBuf {
    let dir = data_dir().join("custom_skins");
    let _ = fs::create_dir_all(&dir);
    dir
}

fn skins_index_path() -> PathBuf {
    skins_dir().join("skins_index.json")
}

fn auto_skin_path() -> PathBuf {
    skins_dir().join("auto_skin_rules.json")
}

fn studio_presets_path() -> PathBuf {
    skins_dir().join("studio_presets.json")
}

fn custom_stickers_path() -> PathBuf {
    skins_dir().join("custom_stickers.json")
}

fn is_empty_shell_skin(skin: &CustomPhotoSkin) -> bool {
    let has_photo = skin.photos.iter().any(|p| !p.trim().is_empty());
    let has_decor = !skin.effects.is_empty()
        || !skin.texts.is_empty()
        || !skin.stickers.is_empty()
        || skin.auto_sticker.enabled;
    !has_photo && !has_decor
}

pub fn load_custom_skins() -> Vec<CustomPhotoSkin> {
    if let Ok(raw) = fs::read_to_string(skins_index_path()) {
        if let Ok(mut list) = serde_json::from_str::<Vec<CustomPhotoSkin>>(&raw) {
            let before = list.len();
            list.retain(|s| !is_empty_shell_skin(s));
            if list.len() != before {
                let _ = save_custom_skins(&list);
            }
            return list;
        }
    }
    Vec::new()
}

pub fn save_custom_skins(skins: &[CustomPhotoSkin]) -> Result<(), String> {
    let json = serde_json::to_string_pretty(skins).map_err(|e| e.to_string())?;
    fs::write(skins_index_path(), json).map_err(|e| e.to_string())
}

pub fn upsert_custom_skin(mut skin: CustomPhotoSkin) -> Result<Vec<CustomPhotoSkin>, String> {
    if is_empty_shell_skin(&skin) {
        return Err("사진이나 꾸미기 요소가 없는 빈 스킨은 저장할 수 없습니다.".to_string());
    }
    validate_safe_skin(&skin)?;
    skin.updated_at = Utc::now().to_rfc3339();
    let mut list = load_custom_skins();
    if let Some(pos) = list.iter().position(|s| s.id == skin.id) {
        list[pos] = skin;
    } else {
        list.insert(0, skin);
    }
    save_custom_skins(&list)?;
    Ok(list)
}

pub fn delete_custom_skin(skin_id: &str) -> Result<Vec<CustomPhotoSkin>, String> {
    let mut list = load_custom_skins();
    list.retain(|s| s.id != skin_id);
    save_custom_skins(&list)?;
    Ok(list)
}

pub fn export_custom_skin(skin_id: &str, target_path: &str) -> Result<(), String> {
    let list = load_custom_skins();
    let skin = list
        .into_iter()
        .find(|s| s.id == skin_id)
        .ok_or_else(|| "내보낼 스킨을 찾을 수 없습니다.".to_string())?;
    let payload = serde_json::json!({
        "format": "ongi-skin-v2",
        "safe_data_only": true,
        "notice": "이 스킨 파일은 디자인 설정과 이미지 데이터만 포함합니다. 공유 시 이미지 이용 권한을 확인하세요.",
        "skin": skin,
    });
    let json = serde_json::to_string_pretty(&payload).map_err(|e| e.to_string())?;
    fs::write(target_path, json).map_err(|e| e.to_string())
}

pub fn import_custom_skin(source_path: &str) -> Result<CustomPhotoSkin, String> {
    let raw = fs::read_to_string(source_path).map_err(|e| e.to_string())?;
    if raw.to_lowercase().contains("<script") || raw.to_lowercase().contains("javascript:") {
        return Err("보안 정책상 실행 코드가 포함된 스킨 파일은 불러올 수 없습니다.".to_string());
    }
    let v: serde_json::Value = serde_json::from_str(&raw).map_err(|e| format!("스킨 JSON 형식 오류: {}", e))?;
    let skin_val = v.get("skin").unwrap_or(&v);
    let mut skin: CustomPhotoSkin =
        serde_json::from_value(skin_val.clone()).map_err(|e| format!("스킨 데이터 파싱 실패: {}", e))?;
    validate_safe_skin(&skin)?;
    skin.id = format!("skin_imp_{}", Utc::now().timestamp_millis());
    let _ = upsert_custom_skin(skin.clone())?;
    Ok(skin)
}

pub fn backup_all_skins(target_path: &str) -> Result<usize, String> {
    let skins = load_custom_skins();
    let auto_cfg = load_auto_skin_config();
    let presets = load_studio_presets();
    let count = skins.len();
    let payload = serde_json::json!({
        "format": "ongi-skins-backup-v2",
        "exported_at": Utc::now().to_rfc3339(),
        "skins": skins,
        "auto_skin_config": auto_cfg,
        "studio_presets": presets,
    });
    fs::write(target_path, serde_json::to_string_pretty(&payload).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;
    Ok(count)
}

pub fn restore_all_skins(source_path: &str) -> Result<usize, String> {
    let raw = fs::read_to_string(source_path).map_err(|e| e.to_string())?;
    if raw.to_lowercase().contains("<script") || raw.to_lowercase().contains("javascript:") {
        return Err("보안 정책상 실행 코드가 포함된 백업 파일은 복원할 수 없습니다.".to_string());
    }
    let v: serde_json::Value = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
    let skins: Vec<CustomPhotoSkin> = serde_json::from_value(
        v.get("skins").cloned().unwrap_or(serde_json::Value::Array(vec![])),
    )
    .map_err(|e| e.to_string())?;
    for s in &skins {
        validate_safe_skin(s)?;
    }
    save_custom_skins(&skins)?;
    if let Some(ac) = v.get("auto_skin_config") {
        if let Ok(cfg) = serde_json::from_value::<AutoSkinConfig>(ac.clone()) {
            let _ = save_auto_skin_config(&cfg);
        }
    }
    if let Some(pr) = v.get("studio_presets") {
        if let Ok(list) = serde_json::from_value::<Vec<StudioThemePreset>>(pr.clone()) {
            let _ = save_studio_presets(&list);
        }
    }
    Ok(skins.len())
}

pub fn load_auto_skin_config() -> AutoSkinConfig {
    if let Ok(raw) = fs::read_to_string(auto_skin_path()) {
        if let Ok(cfg) = serde_json::from_str::<AutoSkinConfig>(&raw) {
            return cfg;
        }
    }
    AutoSkinConfig::default()
}

pub fn save_auto_skin_config(cfg: &AutoSkinConfig) -> Result<(), String> {
    let json = serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?;
    fs::write(auto_skin_path(), json).map_err(|e| e.to_string())
}

// ===== 사용자 테마 묶음 프리셋 CRUD =====
pub fn load_studio_presets() -> Vec<StudioThemePreset> {
    if let Ok(raw) = fs::read_to_string(studio_presets_path()) {
        if let Ok(list) = serde_json::from_str::<Vec<StudioThemePreset>>(&raw) {
            return list;
        }
    }
    Vec::new()
}

pub fn save_studio_presets(presets: &[StudioThemePreset]) -> Result<(), String> {
    let json = serde_json::to_string_pretty(presets).map_err(|e| e.to_string())?;
    fs::write(studio_presets_path(), json).map_err(|e| e.to_string())
}

pub fn upsert_studio_preset(mut preset: StudioThemePreset) -> Result<Vec<StudioThemePreset>, String> {
    if preset.name.to_lowercase().contains("<script") || preset.font_family.to_lowercase().contains("javascript:") {
        return Err("허용되지 않는 문자열이 포함되어 있습니다.".to_string());
    }
    if preset.id.trim().is_empty() {
        preset.id = format!("preset_{}", Utc::now().timestamp_millis());
    }
    if preset.created_at.trim().is_empty() {
        preset.created_at = Utc::now().to_rfc3339();
    }
    let mut list = load_studio_presets();
    if let Some(pos) = list.iter().position(|p| p.id == preset.id) {
        list[pos] = preset;
    } else {
        list.insert(0, preset);
    }
    save_studio_presets(&list)?;
    Ok(list)
}

pub fn delete_studio_preset(preset_id: &str) -> Result<Vec<StudioThemePreset>, String> {
    let mut list = load_studio_presets();
    list.retain(|p| p.id != preset_id);
    save_studio_presets(&list)?;
    Ok(list)
}

// ===== 사용자 커스텀 이모티콘 CRUD =====
pub fn load_custom_stickers() -> Vec<CustomStickerAsset> {
    if let Ok(raw) = fs::read_to_string(custom_stickers_path()) {
        if let Ok(list) = serde_json::from_str::<Vec<CustomStickerAsset>>(&raw) {
            return list;
        }
    }
    Vec::new()
}

pub fn save_custom_stickers(list: &[CustomStickerAsset]) -> Result<(), String> {
    let json = serde_json::to_string_pretty(list).map_err(|e| e.to_string())?;
    fs::write(custom_stickers_path(), json).map_err(|e| e.to_string())
}

pub fn add_custom_sticker(mut item: CustomStickerAsset) -> Result<Vec<CustomStickerAsset>, String> {
    if !item.src.starts_with("data:image/") {
        return Err("이모티콘은 안전한 이미지 파일(PNG/GIF/WebP/JPG/SVG)만 추가할 수 있습니다.".to_string());
    }
    if item.id.trim().is_empty() {
        item.id = format!("cstk_{}", Utc::now().timestamp_millis());
    }
    if item.created_at.trim().is_empty() {
        item.created_at = Utc::now().to_rfc3339();
    }
    let mut list = load_custom_stickers();
    list.insert(0, item);
    save_custom_stickers(&list)?;
    Ok(list)
}

pub fn delete_custom_sticker(id: &str) -> Result<Vec<CustomStickerAsset>, String> {
    let mut list = load_custom_stickers();
    list.retain(|s| s.id != id);
    save_custom_stickers(&list)?;
    Ok(list)
}

fn validate_safe_skin(skin: &CustomPhotoSkin) -> Result<(), String> {
    for p in &skin.photos {
        if !p.is_empty() && !p.starts_with("data:image/") && !p.starts_with("/studio_samples/") {
            return Err("스킨 사진은 검증된 이미지 데이터(data:image/* 또는 내장 샘플)만 허용됩니다.".to_string());
        }
    }
    for st in &skin.stickers {
        if !st.src.is_empty() && !st.src.starts_with("data:image/") && !st.src.starts_with("/stickers/") {
            return Err("이모티콘은 검증된 이미지 데이터만 허용됩니다.".to_string());
        }
    }
    if skin.name.to_lowercase().contains("<script") || skin.font_family.to_lowercase().contains("javascript:") {
        return Err("허용되지 않는 스크립트 문자열이 포함되어 있습니다.".to_string());
    }
    Ok(())
}
