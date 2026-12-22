mod audio_engine;
mod library;
mod lyrics;
mod mf_decoder;
mod settings;
mod skin_studio;

use audio_engine::{AudioDeviceInfo, AudioEngine, AudioVerifyReport, FormatSupportRow, PlaybackState};
use library::{
    BatchRenamePreview, DuplicateGroup, LibraryManager, MissingRelinkCandidate, ScanStatus,
    TrackRecord,
};
use lyrics::LyricsDocument;
use notify::{Event, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use settings::{AppSettings, WindowBounds};
use skin_studio::{AutoSkinConfig, CustomPhotoSkin, CustomStickerAsset, StudioThemePreset};
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, State, WebviewUrl, WebviewWindowBuilder};

struct DockState {
    last_main_pos: Option<(i32, i32)>,
    lyrics_docked: bool,
    playlist_docked: bool,
}

static INTERNAL_WIN_MOVE: AtomicBool = AtomicBool::new(false);
static MAIN_MINIMIZED: AtomicBool = AtomicBool::new(false);
static SNAP_SEQ: AtomicU64 = AtomicU64::new(0);
static SETTINGS_BOUNDS_SEQ: AtomicU64 = AtomicU64::new(0);
static SETTINGS_WIN_INIT: AtomicBool = AtomicBool::new(false);

fn snap_window_to_edges(app: &AppHandle, label: &str) {
    let Some(win) = app.get_webview_window(label) else {
        return;
    };
    let (Ok(Some(mon)), Ok(outer_pos), Ok(inner_pos), Ok(inner_sz)) = (
        win.current_monitor(),
        win.outer_position(),
        win.inner_position(),
        win.inner_size(),
    ) else {
        return;
    };

    let wa = mon.work_area();
    // Exact visible client-area offset from outer window coordinates (works at any Windows DPI!)
    let pad_left = inner_pos.x - outer_pos.x;
    let pad_top = inner_pos.y - outer_pos.y;
    let vis_left = inner_pos.x;
    let vis_top = inner_pos.y;
    let vis_right = vis_left + inner_sz.width as i32;
    let vis_bottom = vis_top + inner_sz.height as i32;

    let wa_left = wa.position.x;
    let wa_top = wa.position.y;
    let wa_right = wa.position.x + wa.size.width as i32;
    let wa_bottom = wa.position.y + wa.size.height as i32;

    let snap_dist = 28i32;
    let mut new_vis_left = vis_left;
    let mut new_vis_top = vis_top;
    let mut snapped = false;

    if (vis_left - wa_left).abs() <= snap_dist {
        new_vis_left = wa_left;
        snapped = true;
    } else if (vis_right - wa_right).abs() <= snap_dist {
        new_vis_left = wa_right - inner_sz.width as i32;
        snapped = true;
    }

    if (vis_top - wa_top).abs() <= snap_dist {
        new_vis_top = wa_top;
        snapped = true;
    } else if (vis_bottom - wa_bottom).abs() <= snap_dist {
        new_vis_top = wa_bottom - inner_sz.height as i32;
        snapped = true;
    }

    if !snapped {
        if label == "main" {
            save_main_window_state(app);
        }
        return;
    }

    let target_outer_x = new_vis_left - pad_left;
    let target_outer_y = new_vis_top - pad_top;
    let dx = target_outer_x - outer_pos.x;
    let dy = target_outer_y - outer_pos.y;
    if dx == 0 && dy == 0 {
        return;
    }

    if INTERNAL_WIN_MOVE.swap(true, Ordering::SeqCst) {
        return;
    }
    let _ = win.set_position(PhysicalPosition::new(target_outer_x, target_outer_y));

    if label == "main" {
        let st = app.state::<AppState>();
        let (ly_d, pl_d) = {
            let mut d = st.dock.lock().unwrap();
            d.last_main_pos = Some((target_outer_x, target_outer_y));
            (d.lyrics_docked, d.playlist_docked)
        };
        if ly_d {
            if let Some(lw) = app.get_webview_window("lyrics") {
                if let Ok(lp) = lw.outer_position() {
                    let _ = lw.set_position(PhysicalPosition::new(target_outer_x, lp.y + dy));
                }
            }
        }
        if pl_d {
            if let Some(pw) = app.get_webview_window("playlist") {
                if let Ok(pp) = pw.outer_position() {
                    let _ = pw.set_position(PhysicalPosition::new(target_outer_x, pp.y + dy));
                }
            }
        }
    }
    INTERNAL_WIN_MOVE.store(false, Ordering::SeqCst);
    if label == "main" {
        save_main_window_state(app);
    }
}

struct AppState {
    audio: Arc<AudioEngine>,
    library: Arc<LibraryManager>,
    settings: Mutex<AppSettings>,
    watcher: Mutex<Option<RecommendedWatcher>>,
    normal_bounds: Mutex<Option<(i32, i32, u32, u32)>>,
    dock: Mutex<DockState>,
}

#[derive(Serialize)]
struct SearchResponse {
    tracks: Vec<TrackRecord>,
    elapsed_ms: f64,
    total_count: usize,
}

#[derive(Serialize)]
struct BenchResponse {
    matched_count: usize,
    search_ms: f64,
    insert_ms: f64,
}

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> AppSettings {
    state.settings.lock().unwrap().clone()
}

#[tauri::command]
fn save_app_settings(app: AppHandle, state: State<'_, AppState>, mut new_settings: AppSettings) -> Result<(), String> {
    let mut guard = state.settings.lock().unwrap();
    // 환경설정/메인 창 위치·크기는 백엔드 창 이벤트에서 최신 값을 관리하므로 프론트엔드 저장 시 덮어쓰지 않음
    new_settings.settings_window_bounds = guard.settings_window_bounds.clone();
    if new_settings.main_window_bounds.is_none() {
        new_settings.main_window_bounds = guard.main_window_bounds.clone();
    }
    settings::save_settings(&new_settings)?;
    *guard = new_settings;
    drop(guard);
    let _ = app.emit("ongi-sync", "settings");
    Ok(())
}

#[tauri::command]
fn get_playback_state(state: State<'_, AppState>) -> PlaybackState {
    state.audio.get_state()
}

#[tauri::command]
fn open_and_play_track(
    state: State<'_, AppState>,
    path: String,
    start_pos_sec: Option<f64>,
    autoplay: Option<bool>,
) -> Result<PlaybackState, String> {
    // Play immediately before any folder scan!
    let pb = state
        .audio
        .load_and_play(&path, start_pos_sec.unwrap_or(0.0), autoplay.unwrap_or(true))?;
    // Register track metadata in background without blocking playback
    let lib = Arc::clone(&state.library);
    let p_clone = path.clone();
    std::thread::spawn(move || {
        let _ = lib.upsert_file(&p_clone);
        lib.record_play(&p_clone);
    });
    Ok(pb)
}

#[tauri::command]
fn preload_next_track(state: State<'_, AppState>, path: Option<String>) {
    state.audio.preload_next(path.as_deref());
}

#[tauri::command]
fn audio_play(state: State<'_, AppState>) -> PlaybackState {
    state.audio.play()
}

#[tauri::command]
fn audio_pause(state: State<'_, AppState>) -> PlaybackState {
    state.audio.pause()
}

#[tauri::command]
fn audio_stop(state: State<'_, AppState>) -> PlaybackState {
    state.audio.stop()
}

#[tauri::command]
fn audio_seek(state: State<'_, AppState>, sec: f64) -> Result<PlaybackState, String> {
    state.audio.seek(sec)
}

#[tauri::command]
fn audio_set_volume(state: State<'_, AppState>, volume: f32) -> PlaybackState {
    state.audio.set_volume(volume)
}

#[tauri::command]
fn audio_set_muted(state: State<'_, AppState>, muted: bool) -> PlaybackState {
    state.audio.set_muted(muted)
}

#[tauri::command]
fn audio_set_speed(state: State<'_, AppState>, speed: f32) -> PlaybackState {
    state.audio.set_speed(speed)
}

#[tauri::command]
fn audio_set_ab_repeat(
    state: State<'_, AppState>,
    start: Option<f64>,
    end: Option<f64>,
) -> PlaybackState {
    state.audio.set_ab_repeat(start, end)
}

#[tauri::command]
fn audio_set_dsp(
    state: State<'_, AppState>,
    eq_enabled: bool,
    eq_gains: [f32; 10],
    normalize_enabled: bool,
    vinyl_noise_enabled: bool,
) -> PlaybackState {
    state
        .audio
        .set_dsp(eq_enabled, eq_gains, normalize_enabled, vinyl_noise_enabled)
}

#[tauri::command]
fn audio_ack_events(state: State<'_, AppState>) {
    state.audio.ack_gapless_and_end();
}

#[tauri::command]
fn list_audio_devices(state: State<'_, AppState>) -> Vec<AudioDeviceInfo> {
    state.audio.list_output_devices()
}

#[tauri::command]
fn set_audio_device(
    state: State<'_, AppState>,
    device_name: Option<String>,
    wasapi_exclusive: bool,
) -> Result<String, String> {
    state.audio.set_output_device(device_name, wasapi_exclusive)
}

#[tauri::command]
fn get_album_cover(path: String) -> Option<String> {
    library::read_album_cover_data_url(&path)
}

#[tauri::command]
fn get_track_info(state: State<'_, AppState>, path: String) -> Result<TrackRecord, String> {
    if let Some(existing) = state.library.get_by_path(&path)? {
        return Ok(existing);
    }
    state.library.upsert_file(&path)
}

#[tauri::command]
fn add_files_to_library(state: State<'_, AppState>, paths: Vec<String>) -> Result<Vec<TrackRecord>, String> {
    let mut out = Vec::new();
    for p in paths {
        if let Ok(rec) = state.library.upsert_file(&p) {
            out.push(rec);
        }
    }
    Ok(out)
}

#[derive(Serialize)]
struct ExpandedAudioResult {
    paths: Vec<String>,
    start_index: usize,
}

#[tauri::command]
fn expand_audio_paths(
    state: State<'_, AppState>,
    inputs: Vec<String>,
    auto_load_siblings: Option<bool>,
) -> ExpandedAudioResult {
    let s = state.settings.lock().unwrap().clone();
    let siblings = auto_load_siblings.unwrap_or(s.auto_load_sibling_tracks);
    let (paths, start_index) =
        library::expand_audio_inputs(&inputs, s.include_subfolders, s.support_archives, siblings);
    ExpandedAudioResult { paths, start_index }
}

#[tauri::command]
fn get_launch_args() -> Vec<String> {
    std::env::args()
        .skip(1)
        .filter(|a| !a.starts_with("--") && Path::new(a).exists())
        .collect()
}

#[tauri::command]
fn scan_folder(state: State<'_, AppState>, folder: String) -> Result<(), String> {
    let (include_sub, support_arc) = {
        let mut s = state.settings.lock().unwrap();
        if !s.watched_folders.contains(&folder) {
            s.watched_folders.push(folder.clone());
            let _ = settings::save_settings(&s);
        }
        (s.include_subfolders, s.support_archives)
    };
    // Start folder watcher
    let lib_for_watch = Arc::clone(&state.library);
    let watch_mode = if include_sub {
        RecursiveMode::Recursive
    } else {
        RecursiveMode::NonRecursive
    };
    if let Ok(mut w) = notify::recommended_watcher(move |res: Result<Event, notify::Error>| {
        if let Ok(ev) = res {
            for p in ev.paths {
                if p.is_file() && library::is_supported_audio_path(&p) {
                    let _ = lib_for_watch.upsert_file(&p.to_string_lossy());
                }
            }
        }
    }) {
        let _ = w.watch(Path::new(&folder), watch_mode);
        *state.watcher.lock().unwrap() = Some(w);
    }
    state
        .library
        .scan_folder_background(folder, include_sub, support_arc)
}

#[tauri::command]
fn scan_control(state: State<'_, AppState>, action: String) -> ScanStatus {
    match action.as_str() {
        "pause" => state.library.set_scan_paused(true),
        "resume" => state.library.set_scan_paused(false),
        "cancel" => state.library.cancel_scan(),
        _ => {}
    }
    state.library.get_scan_status()
}

#[tauri::command]
fn get_scan_status(state: State<'_, AppState>) -> ScanStatus {
    state.library.get_scan_status()
}

#[tauri::command]
fn search_library(
    state: State<'_, AppState>,
    query: String,
    filter_mode: String,
    sort_by: String,
    limit: Option<usize>,
) -> Result<SearchResponse, String> {
    let (tracks, elapsed_ms, total_count) =
        state
            .library
            .search_tracks(&query, &filter_mode, &sort_by, limit.unwrap_or(500))?;
    Ok(SearchResponse {
        tracks,
        elapsed_ms,
        total_count,
    })
}

#[tauri::command]
fn update_track_meta(
    state: State<'_, AppState>,
    track_id: i64,
    rating: i32,
    favorite: bool,
    tags: String,
    memo: String,
) -> Result<(), String> {
    state
        .library
        .update_track_user_meta(track_id, rating, favorite, &tags, &memo)
}

#[tauri::command]
fn remove_track_from_library(state: State<'_, AppState>, track_id: i64) -> Result<(), String> {
    state.library.remove_from_library(track_id)
}

#[tauri::command]
fn find_duplicate_tracks(state: State<'_, AppState>) -> Result<Vec<DuplicateGroup>, String> {
    state.library.find_duplicates()
}

#[tauri::command]
fn check_missing_tracks(state: State<'_, AppState>) -> Result<Vec<MissingRelinkCandidate>, String> {
    let folders = state.settings.lock().unwrap().watched_folders.clone();
    state.library.check_missing_and_candidates(&folders)
}

#[tauri::command]
fn relink_track(state: State<'_, AppState>, track_id: i64, new_path: String) -> Result<(), String> {
    state.library.relink_missing_track(track_id, &new_path)
}

#[tauri::command]
fn preview_batch_edit(
    state: State<'_, AppState>,
    track_ids: Vec<i64>,
    rename_pattern: String,
    override_artist: Option<String>,
    override_album: Option<String>,
) -> Result<Vec<BatchRenamePreview>, String> {
    state.library.preview_batch_edit(
        &track_ids,
        &rename_pattern,
        override_artist.as_deref(),
        override_album.as_deref(),
    )
}

#[tauri::command]
fn apply_batch_edit(
    state: State<'_, AppState>,
    previews: Vec<BatchRenamePreview>,
) -> Result<usize, String> {
    state.library.apply_batch_edit(&previews)
}

#[tauri::command]
fn undo_batch_edit(state: State<'_, AppState>) -> Result<usize, String> {
    state.library.undo_last_batch_edit()
}

#[tauri::command]
fn save_playlist_file(
    state: State<'_, AppState>,
    target_path: String,
    track_paths: Vec<String>,
) -> Result<(), String> {
    state.library.save_playlist_m3u(&target_path, &track_paths)
}

#[tauri::command]
fn load_playlist_file(state: State<'_, AppState>, source_path: String) -> Result<Vec<String>, String> {
    state.library.load_playlist_m3u(&source_path)
}

#[tauri::command]
fn load_lyrics(audio_path: String) -> LyricsDocument {
    lyrics::load_lyrics_for_track(&audio_path)
}

#[tauri::command]
fn import_lyrics_file_cmd(audio_path: String, lyric_file_path: String) -> Result<LyricsDocument, String> {
    lyrics::import_lyrics_file(&audio_path, &lyric_file_path)
}

#[tauri::command]
fn save_lyrics(audio_path: String, raw_text: String, format: String) -> Result<LyricsDocument, String> {
    lyrics::save_lyrics_for_track(&audio_path, &raw_text, &format)
}

#[tauri::command]
fn shift_lyrics_sync(raw_text: String, delta_ms: i64) -> String {
    lyrics::shift_lrc_sync(&raw_text, delta_ms)
}

#[tauri::command]
fn get_format_table() -> Vec<FormatSupportRow> {
    audio_engine::get_format_support_table()
}

#[tauri::command]
fn verify_audio_file(path: String) -> Result<AudioVerifyReport, String> {
    audio_engine::verify_audio_decode(&path)
}

#[tauri::command]
fn run_100k_search_bench(state: State<'_, AppState>, query: String) -> Result<BenchResponse, String> {
    let (matched_count, search_ms, insert_ms) = state.library.benchmark_100k_metadata_search(&query)?;
    Ok(BenchResponse {
        matched_count,
        search_ms,
        insert_ms,
    })
}

#[tauri::command]
fn set_mini_mode(app: AppHandle, state: State<'_, AppState>, mini: bool) -> Result<(), String> {
    let win = app
        .get_webview_window("main")
        .ok_or("메인 창을 찾을 수 없습니다.")?;
    if mini {
        if let (Ok(pos), Ok(size)) = (win.outer_position(), win.outer_size()) {
            *state.normal_bounds.lock().unwrap() = Some((pos.x, pos.y, size.width, size.height));
        }
        let _ = win.set_size(PhysicalSize::new(400u32, 186u32));
        let _ = win.set_always_on_top(true);
    } else {
        let _ = win.set_always_on_top(false);
        if let Some((x, y, w, h)) = *state.normal_bounds.lock().unwrap() {
            let _ = win.set_size(PhysicalSize::new(w, h));
            let _ = win.set_position(PhysicalPosition::new(x, y));
        } else {
            let _ = win.set_size(PhysicalSize::new(440u32, 680u32));
        }
    }
    Ok(())
}

/// 환경설정 창의 현재 위치·크기를 ongi_settings.json에 저장
fn save_settings_window_state(app: &AppHandle) {
    if SETTINGS_WIN_INIT.load(Ordering::SeqCst) {
        return;
    }
    if let Some(sw) = app.get_webview_window("settings") {
        if sw.is_minimized().unwrap_or(false) {
            return;
        }
        if let (Ok(pos), Ok(size)) = (sw.outer_position(), sw.inner_size()) {
            if pos.x > -10000 && pos.y > -10000 && size.width >= 400 && size.height >= 300 {
                let st = app.state::<AppState>();
                let mut s = st.settings.lock().unwrap();
                s.settings_window_bounds = Some(WindowBounds {
                    x: pos.x,
                    y: pos.y,
                    width: size.width,
                    height: size.height,
                });
                let _ = settings::save_settings(&s);
            }
        }
    }
}

/// 환경설정 창 크기/이동 변경 시 200ms 디바운스 후 저장
fn schedule_settings_bounds_save(app: &AppHandle) {
    if SETTINGS_WIN_INIT.load(Ordering::SeqCst) {
        return;
    }
    let seq = SETTINGS_BOUNDS_SEQ.fetch_add(1, Ordering::SeqCst) + 1;
    let app_bg = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(200));
        if SETTINGS_BOUNDS_SEQ.load(Ordering::SeqCst) == seq {
            save_settings_window_state(&app_bg);
        }
    });
}

#[tauri::command]
async fn open_settings_window(app: AppHandle, tab: Option<String>) -> Result<(), String> {
    let tab_name = tab.unwrap_or_else(|| "general".to_string());
    if let Some(existing) = app.get_webview_window("settings") {
        let _ = existing.unminimize();
        let _ = existing.show();
        let _ = existing.set_focus();
        let _ = app.emit("settings-switch-tab", tab_name);
        return Ok(());
    }

    let saved_bounds = {
        let st = app.state::<AppState>();
        let s = st.settings.lock().unwrap();
        s.settings_window_bounds.clone()
    };

    // 기본 초기 크기: 제목 표시줄 포함 외곽 창 기준 612x534 (내부 영역 612x504)
    let mut set_w = 612.0_f64;
    let mut set_h = 504.0_f64;
    let mut x = 100.0_f64;
    let mut y = 100.0_f64;
    let mut restored_physical: Option<(i32, i32, u32, u32)> = None;

    if let Some(b) = saved_bounds.filter(|b| b.x > -10000 && b.y > -10000 && b.width >= 400 && b.height >= 300) {
        let target_mon = app
            .available_monitors()
            .ok()
            .and_then(|mons| {
                let cx = b.x + (b.width as i32 / 2);
                let cy = b.y + (b.height as i32 / 2);
                mons.into_iter().find(|m| {
                    let wa = m.work_area();
                    cx >= wa.position.x
                        && cx < wa.position.x + wa.size.width as i32
                        && cy >= wa.position.y
                        && cy < wa.position.y + wa.size.height as i32
                })
            })
            .or_else(|| {
                app.get_webview_window("main")
                    .and_then(|mw| mw.current_monitor().ok().flatten())
            })
            .or_else(|| app.primary_monitor().ok().flatten());

        let (clamped_x, clamped_y, clamped_w, clamped_h, scale) = if let Some(mon) = target_mon {
            let scale = mon.scale_factor();
            let wa = mon.work_area();
            let title_bar_px = (32.0 * scale).round() as i32;
            let min_w = (500.0 * scale).round() as u32;
            let min_h = (420.0 * scale).round() as u32;
            let max_w = wa.size.width.max(min_w);
            let max_h = wa.size.height.saturating_sub(title_bar_px as u32).max(min_h);
            let cw = b.width.clamp(min_w, max_w);
            let ch = b.height.clamp(min_h, max_h);
            let max_x = (wa.position.x + wa.size.width as i32 - cw as i32).max(wa.position.x);
            let max_y = (wa.position.y + wa.size.height as i32 - ch as i32 - title_bar_px).max(wa.position.y);
            let cx = b.x.clamp(wa.position.x, max_x);
            let cy = b.y.clamp(wa.position.y, max_y);
            (cx, cy, cw, ch, scale)
        } else {
            (b.x, b.y, b.width.max(500), b.height.max(420), 1.0)
        };

        set_w = clamped_w as f64 / scale;
        set_h = clamped_h as f64 / scale;
        x = clamped_x as f64 / scale;
        y = clamped_y as f64 / scale;
        restored_physical = Some((clamped_x, clamped_y, clamped_w, clamped_h));
    } else if let Some(main_win) = app.get_webview_window("main") {
        if let (Ok(pos), Ok(size)) = (main_win.inner_position(), main_win.inner_size()) {
            let scale = main_win.scale_factor().unwrap_or(1.0);
            let mx = pos.x as f64 / scale;
            let my = pos.y as f64 / scale;
            let mw = size.width as f64 / scale;
            let gap = 10.0_f64;

            if let Ok(Some(mon)) = main_win.current_monitor() {
                let wa = mon.work_area();
                let wa_l = wa.position.x as f64 / scale;
                let wa_t = wa.position.y as f64 / scale;
                let wa_r = (wa.position.x + wa.size.width as i32) as f64 / scale;
                let wa_b = (wa.position.y + wa.size.height as i32) as f64 / scale;

                // Open 10px to the right if it fits; otherwise 10px to the left (e.g. player docked on right edge!)
                if mx + mw + gap + set_w <= wa_r {
                    x = mx + mw + gap;
                } else if mx - gap - set_w >= wa_l {
                    x = mx - gap - set_w;
                } else {
                    x = (mx + 24.0).clamp(wa_l, (wa_r - set_w).max(wa_l));
                }
                y = my.clamp(wa_t, (wa_b - (set_h + 30.0)).max(wa_t));
            } else {
                x = mx + mw + gap;
                y = my;
            }
        }
    }

    let init_js = format!("window.__ONGI_INIT_TAB__ = {:?};", tab_name);
    SETTINGS_WIN_INIT.store(true, Ordering::SeqCst);
    let build_res = WebviewWindowBuilder::new(&app, "settings", WebviewUrl::App("index.html".into()))
        .title("ONGI 환경설정")
        .inner_size(set_w, set_h)
        .min_inner_size(500.0, 420.0)
        .position(x, y)
        .resizable(true)
        .initialization_script(&init_js)
        .build();

    match build_res {
        Ok(win) => {
            if let Some((px, py, pw, ph)) = restored_physical {
                let _ = win.set_size(PhysicalSize::new(pw, ph));
                let _ = win.set_position(PhysicalPosition::new(px, py));
            }
            SETTINGS_WIN_INIT.store(false, Ordering::SeqCst);
            Ok(())
        }
        Err(e) => {
            SETTINGS_WIN_INIT.store(false, Ordering::SeqCst);
            Err(e.to_string())
        }
    }
}

#[tauri::command]
async fn close_settings_window(app: AppHandle) -> Result<(), String> {
    save_settings_window_state(&app);
    if let Some(w) = app.get_webview_window("settings") {
        let _ = w.close();
    }
    std::thread::spawn(|| {
        std::thread::sleep(std::time::Duration::from_millis(350));
        mf_decoder::trim_process_tree_memory();
    });
    Ok(())
}

#[tauri::command]
fn set_always_on_top(app: AppHandle, on_top: bool) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.set_always_on_top(on_top);
    }
    Ok(())
}

#[tauri::command]
fn emit_sync_event(app: AppHandle, kind: String) {
    let _ = app.emit("ongi-sync", kind);
}

#[tauri::command]
async fn toggle_detached_window(
    app: AppHandle,
    state: State<'_, AppState>,
    kind: String, // "lyrics" | "playlist" | "osd"
) -> Result<bool, String> {
    let label = match kind.as_str() {
        "lyrics" => "lyrics",
        "playlist" => "playlist",
        "osd" => "osd",
        _ => return Err("알 수 없는 창 종류입니다.".to_string()),
    };

    if let Some(existing) = app.get_webview_window(label) {
        // 닫기 전 창 위치와 열림 상태 저장
        if let (Ok(pos), Ok(size)) = (existing.outer_position(), existing.outer_size()) {
            let mut s = state.settings.lock().unwrap();
            let b = WindowBounds {
                x: pos.x,
                y: pos.y,
                width: size.width,
                height: size.height,
            };
            match label {
                "lyrics" => {
                    s.lyrics_window_bounds = b;
                    s.lyrics_open = false;
                }
                "playlist" => {
                    s.playlist_window_bounds = b;
                    s.playlist_open = false;
                }
                "osd" => s.osd_window_bounds = b,
                _ => {}
            }
            let _ = settings::save_settings(&s);
        }
        let _ = existing.close();
        return Ok(false);
    }

    open_child_window_internal(&app, label)?;
    {
        let mut s = state.settings.lock().unwrap();
        if label == "lyrics" {
            s.lyrics_open = true;
        } else if label == "playlist" {
            s.playlist_open = true;
        }
        let _ = settings::save_settings(&s);
    }
    Ok(true)
}

/// 가사/재생목록/OSD 작업창 생성 및 메인 창 하단 0px 도킹 공통 함수
fn open_child_window_internal(app: &AppHandle, label: &str) -> Result<(), String> {
    if app.get_webview_window(label).is_some() {
        return Ok(());
    }
    let state = app.state::<AppState>();

    let bounds = {
        let s = state.settings.lock().unwrap();
        match label {
            "lyrics" => s.lyrics_window_bounds.clone(),
            "playlist" => s.playlist_window_bounds.clone(),
            _ => s.osd_window_bounds.clone(),
        }
    };

    let title = match label {
        "lyrics" => "ONGI 가사 (LYRICS)",
        "playlist" => "ONGI 재생목록 (NOW PLAYING)",
        _ => "ONGI 바탕화면 가사",
    };

    // Dock below main window like ALSong if main window exists
    let (mut wx, mut wy, mut ww, mut wh) = (
        bounds.x as f64,
        bounds.y as f64,
        bounds.width as f64,
        bounds.height as f64,
    );
    if let Some(main_win) = app.get_webview_window("main") {
        if let (Ok(m_in_pos), Ok(m_in_sz)) = (main_win.inner_position(), main_win.inner_size()) {
            let scale = main_win.scale_factor().unwrap_or(1.0);
            let mx = m_in_pos.x as f64 / scale;
            let my = m_in_pos.y as f64 / scale;
            let mw = m_in_sz.width as f64 / scale;
            let mh = m_in_sz.height as f64 / scale;
            if label == "lyrics" {
                wx = mx;
                wy = my + mh;
                ww = mw;
                wh = 152.0;
                state.dock.lock().unwrap().lyrics_docked = true;
            } else if label == "playlist" {
                wx = mx;
                wy = my + mh;
                if let Some(ly) = app.get_webview_window("lyrics") {
                    if let (Ok(l_pos), Ok(l_sz)) = (ly.inner_position(), ly.inner_size()) {
                        wy = (l_pos.y + l_sz.height as i32) as f64 / scale;
                    }
                }
                ww = mw;
                wh = 340.0;
                state.dock.lock().unwrap().playlist_docked = true;
            }
        }
    }

    let mut builder = WebviewWindowBuilder::new(app, label, WebviewUrl::App("index.html".into()))
        .title(title)
        .inner_size(ww, wh)
        .position(wx, wy)
        .decorations(false)
        .shadow(false)
        .maximizable(false)
        .skip_taskbar(true)
        .resizable(true);

    if label == "osd" {
        builder = builder.always_on_top(true);
    }

    let created = builder.build().map_err(|e| e.to_string())?;
    // Enforce EXACT 0px gap using physical inner_position + inner_size!
    if label == "lyrics" || label == "playlist" {
        if let Some(main_win) = app.get_webview_window("main") {
            if let (Ok(m_in_pos), Ok(m_in_sz), Ok(c_out_pos), Ok(c_in_pos), Ok(c_in_sz)) = (
                main_win.inner_position(),
                main_win.inner_size(),
                created.outer_position(),
                created.inner_position(),
                created.inner_size(),
            ) {
                let pad_x = c_in_pos.x - c_out_pos.x;
                let pad_y = c_in_pos.y - c_out_pos.y;
                let mut target_vis_y = m_in_pos.y + m_in_sz.height as i32;
                if label == "playlist" {
                    if let Some(ly) = app.get_webview_window("lyrics") {
                        if let (Ok(l_in_pos), Ok(l_in_sz)) = (ly.inner_position(), ly.inner_size()) {
                            target_vis_y = l_in_pos.y + l_in_sz.height as i32;
                        }
                    }
                }
                let _ = created.set_size(PhysicalSize::new(m_in_sz.width, c_in_sz.height));
                let _ = created.set_position(PhysicalPosition::new(
                    m_in_pos.x - pad_x,
                    target_vis_y - pad_y,
                ));
            }
        }
    }
    Ok(())
}

/// 메인 창의 현재 위치·크기 및 열려 있는 작업창 상태를 설정 파일에 저장
fn save_main_window_state(app: &AppHandle) {
    if let Some(mw) = app.get_webview_window("main") {
        if mw.is_minimized().unwrap_or(false) {
            return;
        }
        if let (Ok(pos), Ok(size)) = (mw.outer_position(), mw.inner_size()) {
            if pos.x > -10000 && pos.y > -10000 && size.width >= 300 && size.height >= 200 {
                let st = app.state::<AppState>();
                let mut s = st.settings.lock().unwrap();
                s.main_window_bounds = Some(WindowBounds {
                    x: pos.x,
                    y: pos.y,
                    width: size.width,
                    height: size.height,
                });
                s.lyrics_open = app.get_webview_window("lyrics").is_some();
                s.playlist_open = app.get_webview_window("playlist").is_some();
                let _ = settings::save_settings(&s);
            }
        }
    }
}

fn sync_child_windows(app: &AppHandle, action: &str) {
    for lbl in ["lyrics", "playlist"] {
        if let Some(w) = app.get_webview_window(lbl) {
            match action {
                "minimize" | "hide" => {
                    let _ = w.hide();
                }
                "restore" | "show" => {
                    let _ = w.unminimize();
                    let _ = w.show();
                    // Lift child windows above other desktop apps (Chrome/Explorer) in Windows Z-order!
                    let _ = w.set_always_on_top(true);
                    let _ = w.set_always_on_top(false);
                }
                _ => {}
            }
        }
    }
}

fn schedule_child_restore_settle(app: &AppHandle) {
    let app_bg = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(120));
        if let Some(mw) = app_bg.get_webview_window("main") {
            if !mw.is_minimized().unwrap_or(false) && mw.is_visible().unwrap_or(true) {
                MAIN_MINIMIZED.store(false, Ordering::SeqCst);
                sync_child_windows(&app_bg, "show");
            }
        }
    });
}

#[tauri::command]
fn register_file_associations(
    state: State<'_, AppState>,
    extensions: Vec<String>,
) -> Result<String, String> {
    let exe_path = std::env::current_exe()
        .map_err(|e| format!("실행 파일 경로 확인 실패: {}", e))?
        .to_string_lossy()
        .to_string();

    let all_known = [
        ".mp3", ".wav", ".flac", ".m4a", ".aac", ".ogg", ".opus", ".wma", ".aiff", ".alac", ".m3u", ".m3u8", ".zip",
    ];
    let selected: Vec<String> = extensions
        .into_iter()
        .map(|e| e.trim().to_ascii_lowercase())
        .filter(|e| all_known.contains(&e.as_str()))
        .collect();
    let unselected: Vec<&str> = all_known
        .iter()
        .copied()
        .filter(|e| !selected.iter().any(|s| s == e))
        .collect();

    let sel_ps = if selected.is_empty() {
        "@()".to_string()
    } else {
        format!(
            "@({})",
            selected
                .iter()
                .map(|e| format!("'{}'", e))
                .collect::<Vec<_>>()
                .join(",")
        )
    };
    let unsel_ps = if unselected.is_empty() {
        "@()".to_string()
    } else {
        format!(
            "@({})",
            unselected
                .iter()
                .map(|e| format!("'{}'", e))
                .collect::<Vec<_>>()
                .join(",")
        )
    };

    let ps_cmd = format!(
        "$exe = '{}'; $progId = 'ONGI.MusicPlayer.Audio'; \
         New-Item -Path 'HKCU:\\Software\\Classes\\ONGI.MusicPlayer.Audio\\shell\\open\\command' -Force | Out-Null; \
         Set-ItemProperty -Path 'HKCU:\\Software\\Classes\\ONGI.MusicPlayer.Audio' -Name '(Default)' -Value 'ONGI Music Player Audio' -Force; \
         New-Item -Path 'HKCU:\\Software\\Classes\\ONGI.MusicPlayer.Audio\\DefaultIcon' -Force | Out-Null; \
         Set-ItemProperty -Path 'HKCU:\\Software\\Classes\\ONGI.MusicPlayer.Audio\\DefaultIcon' -Name '(Default)' -Value \"`\"$exe`\",0\" -Force; \
         Set-ItemProperty -Path 'HKCU:\\Software\\Classes\\ONGI.MusicPlayer.Audio\\shell\\open\\command' -Name '(Default)' -Value \"`\"$exe`\" `\"%1`\"\" -Force; \
         New-Item -Path 'HKCU:\\Software\\Classes\\Applications\\ONGI Music Player.exe\\shell\\open\\command' -Force | Out-Null; \
         Set-ItemProperty -Path 'HKCU:\\Software\\Classes\\Applications\\ONGI Music Player.exe\\shell\\open\\command' -Name '(Default)' -Value \"`\"$exe`\" `\"%1`\"\" -Force; \
         foreach ($e in {}) {{ \
           New-Item -Path \"HKCU:\\Software\\Classes\\$e\\OpenWithProgids\" -Force | Out-Null; \
           New-ItemProperty -Path \"HKCU:\\Software\\Classes\\$e\\OpenWithProgids\" -Name $progId -Value '' -PropertyType String -Force | Out-Null; \
         }}; \
         foreach ($u in {}) {{ \
           $k = \"HKCU:\\Software\\Classes\\$u\\OpenWithProgids\"; \
           if (Test-Path $k) {{ Remove-ItemProperty -Path $k -Name $progId -ErrorAction SilentlyContinue }}; \
         }}",
        exe_path.replace('\'', "''"),
        sel_ps,
        unsel_ps
    );

    let mut cmd = std::process::Command::new("powershell");
    cmd.args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &ps_cmd]);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let status = cmd
        .status()
        .map_err(|e| format!("파일 연결 등록 실패: {}", e))?;

    if status.success() {
        {
            let mut s = state.settings.lock().unwrap();
            s.associated_extensions = selected.clone();
            let _ = settings::save_settings(&s);
        }
        if selected.is_empty() {
            Ok("모든 확장자의 ONGI 연결 프로그램 등록을 해제했습니다.".to_string())
        } else {
            Ok(format!(
                "선택한 {}개 확장자({})를 Windows 연결 프로그램에 등록했습니다.",
                selected.len(),
                selected.join(", ")
            ))
        }
    } else {
        Err("레지스트리 등록 중 오류가 발생했습니다.".to_string())
    }
}

#[tauri::command]
fn open_windows_default_apps() -> Result<(), String> {
    let mut cmd = std::process::Command::new("cmd");
    cmd.args(["/C", "start", "", "ms-settings:defaultapps"]);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    cmd.spawn()
        .map_err(|e| format!("Windows 기본 앱 설정 열기 실패: {}", e))?;
    Ok(())
}

#[tauri::command]
fn window_action(app: AppHandle, action: String) -> Result<(), String> {
    match action.as_str() {
        "minimize" => {
            MAIN_MINIMIZED.store(true, Ordering::SeqCst);
            sync_child_windows(&app, "hide");
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.minimize();
            }
            std::thread::spawn(|| {
                std::thread::sleep(std::time::Duration::from_millis(250));
                mf_decoder::trim_process_tree_memory();
            });
        }
        "hide_to_tray" => {
            MAIN_MINIMIZED.store(true, Ordering::SeqCst);
            sync_child_windows(&app, "hide");
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.hide();
            }
            std::thread::spawn(|| {
                std::thread::sleep(std::time::Duration::from_millis(250));
                mf_decoder::trim_process_tree_memory();
            });
        }
        "exit" => {
            save_main_window_state(&app);
            std::process::exit(0);
        }
        _ => {}
    }
    Ok(())
}

#[tauri::command]
fn get_profile_info(state: State<'_, AppState>) -> serde_json::Value {
    serde_json::json!({
        "data_dir": settings::data_dir().to_string_lossy().to_string(),
        "settings_path": settings::settings_path().to_string_lossy().to_string(),
        "library_db": state.library.db_path_str(),
    })
}

#[tauri::command]
fn list_custom_skins() -> Vec<CustomPhotoSkin> {
    skin_studio::load_custom_skins()
}

#[tauri::command]
fn save_custom_skin(skin: CustomPhotoSkin) -> Result<Vec<CustomPhotoSkin>, String> {
    skin_studio::upsert_custom_skin(skin)
}

#[tauri::command]
fn delete_custom_skin_cmd(skin_id: String) -> Result<Vec<CustomPhotoSkin>, String> {
    skin_studio::delete_custom_skin(&skin_id)
}

#[tauri::command]
fn export_custom_skin_cmd(skin_id: String, target_path: String) -> Result<(), String> {
    skin_studio::export_custom_skin(&skin_id, &target_path)
}

#[tauri::command]
fn import_custom_skin_cmd(source_path: String) -> Result<CustomPhotoSkin, String> {
    skin_studio::import_custom_skin(&source_path)
}

#[tauri::command]
fn backup_all_skins_cmd(target_path: String) -> Result<usize, String> {
    skin_studio::backup_all_skins(&target_path)
}

#[tauri::command]
fn restore_all_skins_cmd(source_path: String) -> Result<usize, String> {
    skin_studio::restore_all_skins(&source_path)
}

#[tauri::command]
fn get_auto_skin_config_cmd() -> AutoSkinConfig {
    skin_studio::load_auto_skin_config()
}

#[tauri::command]
fn save_auto_skin_config_cmd(cfg: AutoSkinConfig) -> Result<(), String> {
    skin_studio::save_auto_skin_config(&cfg)
}

#[tauri::command]
fn list_studio_presets_cmd() -> Vec<StudioThemePreset> {
    skin_studio::load_studio_presets()
}

#[tauri::command]
fn save_studio_preset_cmd(preset: StudioThemePreset) -> Result<Vec<StudioThemePreset>, String> {
    skin_studio::upsert_studio_preset(preset)
}

#[tauri::command]
fn delete_studio_preset_cmd(preset_id: String) -> Result<Vec<StudioThemePreset>, String> {
    skin_studio::delete_studio_preset(&preset_id)
}

#[tauri::command]
fn list_custom_stickers_cmd() -> Vec<CustomStickerAsset> {
    skin_studio::load_custom_stickers()
}

#[tauri::command]
fn add_custom_sticker_cmd(item: CustomStickerAsset) -> Result<Vec<CustomStickerAsset>, String> {
    skin_studio::add_custom_sticker(item)
}

#[tauri::command]
fn delete_custom_sticker_cmd(id: String) -> Result<Vec<CustomStickerAsset>, String> {
    skin_studio::delete_custom_sticker(&id)
}

#[tauri::command]
fn list_system_fonts_cmd() -> Vec<String> {
    let mut cmd = std::process::Command::new("powershell");
    cmd.args([
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); Add-Type -AssemblyName System.Drawing; (New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name } | Sort-Object -Unique",
    ]);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    if let Ok(out) = cmd.output() {
        if out.status.success() {
            let txt = String::from_utf8_lossy(&out.stdout);
            let mut ko_fonts: Vec<String> = Vec::new();
            let mut other_fonts: Vec<String> = Vec::new();
            for line in txt.lines() {
                let name = line.trim().trim_start_matches('\u{feff}').to_string();
                if name.is_empty() || name.contains('\u{fffd}') {
                    continue;
                }
                let has_hangul = name.chars().any(|c| ('\u{ac00}'..='\u{d7a3}').contains(&c));
                if has_hangul {
                    ko_fonts.push(name);
                } else {
                    other_fonts.push(name);
                }
            }
            ko_fonts.sort();
            ko_fonts.dedup();
            other_fonts.sort();
            other_fonts.dedup();
            ko_fonts.extend(other_fonts);
            if !ko_fonts.is_empty() {
                return ko_fonts;
            }
        }
    }
    vec![
        "맑은 고딕".into(),
        "바탕".into(),
        "굴림".into(),
        "궁서".into(),
        "Malgun Gothic".into(),
        "Segoe UI".into(),
        "Georgia".into(),
        "Consolas".into(),
    ]
}

pub fn run() {
    // Support headless CLI self-verification for T01/Section 8 audio quality & 100k search benchmarks
    let args: Vec<String> = std::env::args().collect();
    if args.iter().any(|a| a == "--self-test") {
        run_cli_self_test(&args);
        return;
    }

    let initial_settings = settings::load_settings();
    let audio = Arc::new(AudioEngine::new());
    audio.set_volume(initial_settings.volume);
    audio.set_muted(initial_settings.muted);
    audio.set_speed(initial_settings.speed);
    audio.set_dsp(
        initial_settings.eq_enabled,
        initial_settings.eq_gains,
        initial_settings.normalize_enabled,
        initial_settings.vinyl_noise_enabled,
    );

    let library = Arc::new(LibraryManager::new().expect("SQLite 보관함 초기화 실패"));

    let state = AppState {
        audio: Arc::clone(&audio),
        library: Arc::clone(&library),
        settings: Mutex::new(initial_settings),
        watcher: Mutex::new(None),
        normal_bounds: Mutex::new(None),
        dock: Mutex::new(DockState {
            last_main_pos: None,
            lyrics_docked: true,
            playlist_docked: true,
        }),
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(state)
        .setup(|app| {
            // System tray with Play/Pause, Next, Show, Exit
            let show_i = MenuItem::with_id(app, "tray_show", "ONGI 열기", true, None::<&str>)?;
            let play_i = MenuItem::with_id(app, "tray_play_pause", "재생 / 일시 정지", true, None::<&str>)?;
            let next_i = MenuItem::with_id(app, "tray_next", "다음 곡", true, None::<&str>)?;
            let quit_i = MenuItem::with_id(app, "tray_quit", "완전 종료", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_i, &play_i, &next_i, &quit_i])?;

            let _tray = TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("ONGI Music Player")
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "tray_show" => {
                        MAIN_MINIMIZED.store(false, Ordering::SeqCst);
                        sync_child_windows(app, "show");
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.unminimize();
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    }
                    "tray_play_pause" => {
                        let st = app.state::<AppState>();
                        let cur = st.audio.get_state();
                        if cur.playing {
                            st.audio.pause();
                        } else {
                            st.audio.play();
                        }
                        let _ = app.emit("tray-command", "toggle_play");
                    }
                    "tray_next" => {
                        let _ = app.emit("tray-command", "next");
                    }
                    "tray_quit" => {
                        std::process::exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        MAIN_MINIMIZED.store(false, Ordering::SeqCst);
                        sync_child_windows(app, "show");
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.unminimize();
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    }
                })
                .build(app)?;

            // 시작 시 마지막 메인 창 위치·크기 및 열려 있던 작업창(가사/목록) 자동 복원
            let (saved_bounds, restore_lyrics, restore_playlist) = {
                let st = app.state::<AppState>();
                let s = st.settings.lock().unwrap();
                (s.main_window_bounds.clone(), s.lyrics_open, s.playlist_open)
            };
            if let (Some(mw), Some(b)) = (app.get_webview_window("main"), saved_bounds) {
                if b.x > -10000 && b.y > -10000 && b.width >= 300 && b.height >= 200 {
                    let _ = mw.set_size(PhysicalSize::new(b.width, b.height));
                    let _ = mw.set_position(PhysicalPosition::new(b.x, b.y));
                }
            }
            if restore_lyrics || restore_playlist {
                let app_handle = app.handle().clone();
                tauri::async_runtime::spawn(async move {
                    std::thread::sleep(std::time::Duration::from_millis(380));
                    if restore_lyrics {
                        let _ = open_child_window_internal(&app_handle, "lyrics");
                    }
                    if restore_playlist {
                        let _ = open_child_window_internal(&app_handle, "playlist");
                    }
                });
            }

            // 시작 4초 후 초기 부팅 미사용 메모리 1회 정리
            std::thread::spawn(|| {
                std::thread::sleep(std::time::Duration::from_secs(4));
                mf_decoder::trim_process_tree_memory();
            });

            Ok(())
        })
        .on_window_event(|window, event| {
            let label = window.label().to_string();
            match event {
                tauri::WindowEvent::CloseRequested { api, .. } if label == "main" => {
                    let close_to_tray = window
                        .app_handle()
                        .state::<AppState>()
                        .settings
                        .lock()
                        .unwrap()
                        .close_to_tray;
                    if close_to_tray {
                        api.prevent_close();
                        save_main_window_state(window.app_handle());
                        MAIN_MINIMIZED.store(true, Ordering::SeqCst);
                        sync_child_windows(window.app_handle(), "hide");
                        let _ = window.hide();
                    } else {
                        save_main_window_state(window.app_handle());
                        std::process::exit(0);
                    }
                }
                tauri::WindowEvent::Focused(true) if label == "main" => {
                    if !window.is_minimized().unwrap_or(false) {
                        MAIN_MINIMIZED.store(false, Ordering::SeqCst);
                        sync_child_windows(window.app_handle(), "show");
                    }
                    // Also handle Windows taskbar restore where is_minimized() clears ~60ms after Focused(true)
                    schedule_child_restore_settle(window.app_handle());
                }
                tauri::WindowEvent::Resized(new_size) if label == "main" => {
                    if window.is_minimized().unwrap_or(false) || (new_size.width == 0 && new_size.height == 0) {
                        MAIN_MINIMIZED.store(true, Ordering::SeqCst);
                        sync_child_windows(window.app_handle(), "hide");
                        return;
                    }
                    if MAIN_MINIMIZED.swap(false, Ordering::SeqCst) {
                        sync_child_windows(window.app_handle(), "show");
                        schedule_child_restore_settle(window.app_handle());
                    }
                    if INTERNAL_WIN_MOVE.load(Ordering::SeqCst) {
                        return;
                    }
                    let app = window.app_handle();
                    let (ly_d, pl_d) = {
                        let st = app.state::<AppState>();
                        let d = st.dock.lock().unwrap();
                        (d.lyrics_docked, d.playlist_docked)
                    };
                    let target_w = new_size.width;
                    INTERNAL_WIN_MOVE.store(true, Ordering::SeqCst);
                    if ly_d {
                        if let Some(lw) = app.get_webview_window("lyrics") {
                            if let Ok(lsz) = lw.inner_size() {
                                if lsz.width != target_w {
                                    let _ = lw.set_size(PhysicalSize::new(target_w, lsz.height));
                                }
                            }
                        }
                    }
                    if pl_d {
                        if let Some(pw) = app.get_webview_window("playlist") {
                            if let Ok(psz) = pw.inner_size() {
                                if psz.width != target_w {
                                    let _ = pw.set_size(PhysicalSize::new(target_w, psz.height));
                                }
                            }
                        }
                    }
                    INTERNAL_WIN_MOVE.store(false, Ordering::SeqCst);

                    // Schedule post-drag edge/corner snap settle (overrides Windows modal drag release!)
                    let seq = SNAP_SEQ.fetch_add(1, Ordering::SeqCst) + 1;
                    let app_bg = app.clone();
                    let lbl_bg = label.clone();
                    std::thread::spawn(move || {
                        std::thread::sleep(std::time::Duration::from_millis(130));
                        if SNAP_SEQ.load(Ordering::SeqCst) == seq {
                            snap_window_to_edges(&app_bg, &lbl_bg);
                        }
                    });
                }
                tauri::WindowEvent::Moved(pos) if label == "main" || label == "lyrics" || label == "playlist" => {
                    if label == "main" {
                        if pos.x <= -30000 || pos.y <= -30000 || window.is_minimized().unwrap_or(false) {
                            MAIN_MINIMIZED.store(true, Ordering::SeqCst);
                            sync_child_windows(window.app_handle(), "hide");
                            return;
                        }
                        if MAIN_MINIMIZED.swap(false, Ordering::SeqCst) {
                            sync_child_windows(window.app_handle(), "show");
                            schedule_child_restore_settle(window.app_handle());
                            if let Ok(mut d) = window.app_handle().state::<AppState>().dock.lock() {
                                d.last_main_pos = Some((pos.x, pos.y));
                            }
                            return;
                        }
                    }
                    // Atomic guard prevents synchronous WM_MOVE re-entry deadlock!
                    if INTERNAL_WIN_MOVE.swap(true, Ordering::SeqCst) {
                        return;
                    }

                    let app = window.app_handle();
                    let st = app.state::<AppState>();

                    // 1. Exact Magnetic Screen Edge / Corner Snap using monitor work_area() (zero gap!)
                    let mut target_x = pos.x;
                    let mut target_y = pos.y;
                    let mut snapped = false;
                    if let (Ok(Some(mon)), Ok(inner_sz), Ok(outer_sz)) = (
                        window.current_monitor(),
                        window.inner_size(),
                        window.outer_size(),
                    ) {
                        let wa = mon.work_area();
                        let snap_dist = 24i32;
                        // Compensate invisible Windows DWM shadow border if any
                        let border_x = ((outer_sz.width as i32) - (inner_sz.width as i32)) / 2;
                        let left = wa.position.x - border_x;
                        let top = wa.position.y;
                        let right = wa.position.x + (wa.size.width as i32) - (inner_sz.width as i32) - border_x;
                        let bottom = wa.position.y + (wa.size.height as i32) - (inner_sz.height as i32);

                        if (target_x - left).abs() <= snap_dist && target_x != left {
                            target_x = left;
                            snapped = true;
                        } else if (target_x - right).abs() <= snap_dist && target_x != right {
                            target_x = right;
                            snapped = true;
                        }
                        if (target_y - top).abs() <= snap_dist && target_y != top {
                            target_y = top;
                            snapped = true;
                        } else if (target_y - bottom).abs() <= snap_dist && target_y != bottom {
                            target_y = bottom;
                            snapped = true;
                        }
                    }

                    if label == "main" {
                        if snapped {
                            let _ = window.set_position(PhysicalPosition::new(target_x, target_y));
                        }
                        // Read and release lock BEFORE moving sibling windows (never hold Mutex across Win32 calls!)
                        let (prev_pos, ly_d, pl_d) = {
                            let mut d = st.dock.lock().unwrap();
                            let prev = d.last_main_pos;
                            d.last_main_pos = Some((target_x, target_y));
                            (prev, d.lyrics_docked, d.playlist_docked)
                        };
                        if let Some((old_x, old_y)) = prev_pos {
                            let dx = target_x - old_x;
                            let dy = target_y - old_y;
                            if dx != 0 || dy != 0 {
                                if ly_d {
                                    if let Some(lw) = app.get_webview_window("lyrics") {
                                        if let Ok(lp) = lw.outer_position() {
                                            let _ = lw.set_position(PhysicalPosition::new(lp.x + dx, lp.y + dy));
                                        }
                                    }
                                }
                                if pl_d {
                                    if let Some(pw) = app.get_webview_window("playlist") {
                                        if let Ok(pp) = pw.outer_position() {
                                            let _ = pw.set_position(PhysicalPosition::new(pp.x + dx, pp.y + dy));
                                        }
                                    }
                                }
                            }
                        }
                    } else {
                        let mut snap_to_stack = false;
                        let mut is_docked = false;
                        if let (Some(mw), Ok(c_out_pos), Ok(c_in_pos)) = (
                            app.get_webview_window("main"),
                            window.outer_position(),
                            window.inner_position(),
                        ) {
                            let pad_x = c_in_pos.x - c_out_pos.x;
                            let pad_y = c_in_pos.y - c_out_pos.y;
                            if let (Ok(m_in_pos), Ok(m_in_sz)) = (mw.inner_position(), mw.inner_size()) {
                                let snap_vis_y = m_in_pos.y + m_in_sz.height as i32;
                                let cur_vis_x = target_x + pad_x;
                                let cur_vis_y = target_y + pad_y;
                                let near_x = (cur_vis_x - m_in_pos.x).abs() <= 24;
                                let near_main_bottom = (cur_vis_y - snap_vis_y).abs() <= 24;

                                if near_x && near_main_bottom {
                                    target_x = m_in_pos.x - pad_x;
                                    target_y = snap_vis_y - pad_y;
                                    snap_to_stack = true;
                                } else if label == "playlist" && near_x {
                                    if let Some(lw) = app.get_webview_window("lyrics") {
                                        if let (Ok(l_in_pos), Ok(l_in_sz)) = (lw.inner_position(), lw.inner_size()) {
                                            let under_ly = l_in_pos.y + l_in_sz.height as i32;
                                            if (cur_vis_y - under_ly).abs() <= 24 {
                                                target_x = m_in_pos.x - pad_x;
                                                target_y = under_ly - pad_y;
                                                snap_to_stack = true;
                                            }
                                        }
                                    }
                                }
                                is_docked = snap_to_stack || (near_x && (cur_vis_y - snap_vis_y).abs() <= 36);
                            }
                        }
                        {
                            let mut d = st.dock.lock().unwrap();
                            if label == "lyrics" {
                                d.lyrics_docked = is_docked;
                            } else if label == "playlist" {
                                d.playlist_docked = is_docked;
                            }
                        }
                        if snapped || snap_to_stack {
                            let _ = window.set_position(PhysicalPosition::new(target_x, target_y));
                        }
                    }

                    INTERNAL_WIN_MOVE.store(false, Ordering::SeqCst);

                    // Schedule post-drag edge/corner snap settle (overrides Windows modal drag release!)
                    let seq = SNAP_SEQ.fetch_add(1, Ordering::SeqCst) + 1;
                    let app_bg = app.clone();
                    let lbl_bg = label.clone();
                    std::thread::spawn(move || {
                        std::thread::sleep(std::time::Duration::from_millis(130));
                        if SNAP_SEQ.load(Ordering::SeqCst) == seq {
                            snap_window_to_edges(&app_bg, &lbl_bg);
                        }
                    });
                }
                tauri::WindowEvent::CloseRequested { .. } if label == "settings" => {
                    save_settings_window_state(window.app_handle());
                    std::thread::spawn(|| {
                        std::thread::sleep(std::time::Duration::from_millis(350));
                        mf_decoder::trim_process_tree_memory();
                    });
                }
                tauri::WindowEvent::Resized(new_size) if label == "settings" => {
                    if !window.is_minimized().unwrap_or(false) && new_size.width > 0 && new_size.height > 0 {
                        schedule_settings_bounds_save(window.app_handle());
                    }
                }
                tauri::WindowEvent::Moved(pos) if label == "settings" => {
                    if !window.is_minimized().unwrap_or(false) && pos.x > -10000 && pos.y > -10000 {
                        schedule_settings_bounds_save(window.app_handle());
                    }
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_settings,
            save_app_settings,
            get_playback_state,
            open_and_play_track,
            preload_next_track,
            audio_play,
            audio_pause,
            audio_stop,
            audio_seek,
            audio_set_volume,
            audio_set_muted,
            audio_set_speed,
            audio_set_ab_repeat,
            audio_set_dsp,
            audio_ack_events,
            list_audio_devices,
            set_audio_device,
            get_album_cover,
            get_track_info,
            add_files_to_library,
            expand_audio_paths,
            get_launch_args,
            scan_folder,
            scan_control,
            get_scan_status,
            search_library,
            update_track_meta,
            remove_track_from_library,
            find_duplicate_tracks,
            check_missing_tracks,
            relink_track,
            preview_batch_edit,
            apply_batch_edit,
            undo_batch_edit,
            save_playlist_file,
            load_playlist_file,
            load_lyrics,
            import_lyrics_file_cmd,
            save_lyrics,
            shift_lyrics_sync,
            get_format_table,
            verify_audio_file,
            run_100k_search_bench,
            set_mini_mode,
            open_settings_window,
            close_settings_window,
            set_always_on_top,
            emit_sync_event,
            toggle_detached_window,
            register_file_associations,
            open_windows_default_apps,
            window_action,
            get_profile_info,
            list_custom_skins,
            save_custom_skin,
            delete_custom_skin_cmd,
            export_custom_skin_cmd,
            import_custom_skin_cmd,
            backup_all_skins_cmd,
            restore_all_skins_cmd,
            get_auto_skin_config_cmd,
            save_auto_skin_config_cmd,
            list_studio_presets_cmd,
            save_studio_preset_cmd,
            delete_studio_preset_cmd,
            list_custom_stickers_cmd,
            add_custom_sticker_cmd,
            delete_custom_sticker_cmd,
            list_system_fonts_cmd,
        ])
        .run(tauri::generate_context!())
        .expect("ONGI Music Player 실행 오류");
}

fn run_cli_self_test(args: &[String]) {
    let mut results = serde_json::Map::new();
    let audio = AudioEngine::new();
    let devices = audio.list_output_devices();
    results.insert("devices".into(), serde_json::to_value(&devices).unwrap());

    let mut file_reports = Vec::new();
    for a in args.iter().skip(1) {
        if a == "--self-test" {
            continue;
        }
        if Path::new(a).exists() {
            match audio_engine::verify_audio_decode(a) {
                Ok(rep) => {
                    // Also test real playback open-to-sound and seek accuracy!
                    let pb = audio.load_and_play(a, 0.0, true);
                    std::thread::sleep(std::time::Duration::from_millis(120));
                    let st_playing = audio.get_state();
                    let target_seek = (rep.duration_sec * 0.5).min(rep.duration_sec - 0.5).max(0.0);
                    let _ = audio.seek(target_seek);
                    let st_after_seek = audio.get_state();
                    let seek_err_ms = (st_after_seek.position_sec - target_seek).abs() * 1000.0;
                    let _ = audio.pause();
                    let st_paused = audio.get_state();
                    let _ = audio.stop();

                    file_reports.push(serde_json::json!({
                        "decode": rep,
                        "open_ok": pb.is_ok(),
                        "open_to_sound_ms": st_playing.open_to_sound_ms,
                        "playing_observed": st_playing.playing,
                        "vu_left": st_playing.vu_left,
                        "vu_right": st_playing.vu_right,
                        "seek_target_sec": target_seek,
                        "seek_actual_sec": st_after_seek.position_sec,
                        "seek_error_ms": seek_err_ms,
                        "paused_observed": st_paused.paused && !st_paused.playing,
                    }));
                }
                Err(e) => {
                    file_reports.push(serde_json::json!({ "path": a, "error": e }));
                }
            }
        }
    }
    results.insert("files".into(), serde_json::Value::Array(file_reports));

    if let Ok(lib) = LibraryManager::new() {
        if let Ok((cnt, search_ms, insert_ms)) = lib.benchmark_100k_metadata_search("ONGI Vinyl") {
            results.insert(
                "bench_100k".into(),
                serde_json::json!({
                    "rows": 100000,
                    "query": "ONGI Vinyl",
                    "matched": cnt,
                    "search_ms": search_ms,
                    "insert_ms": insert_ms
                }),
            );
        }
    }

    println!("{}", serde_json::to_string_pretty(&results).unwrap());
}
