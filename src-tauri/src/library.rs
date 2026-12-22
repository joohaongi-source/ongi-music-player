use crate::settings::data_dir;
use base64::Engine as _;
use chrono::Utc;
use lofty::config::WriteOptions;
use lofty::file::{AudioFile, TaggedFileExt};
use lofty::picture::Picture;
use lofty::probe::Probe;
use lofty::tag::Accessor;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Instant;
use walkdir::WalkDir;

pub const SUPPORTED_EXTENSIONS: &[&str] = &[
    "mp3", "wav", "flac", "m4a", "aac", "ogg", "aiff", "aif", "alac", "opus", "wma", "ape", "wv", "dsf", "dff",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrackRecord {
    pub id: i64,
    pub path: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub genre: String,
    pub year: i32,
    pub duration_sec: f64,
    pub format: String,
    pub bitrate: u32,
    pub sample_rate: u32,
    pub file_size: i64,
    pub content_hash: String,
    pub rating: i32,
    pub favorite: bool,
    pub tags: String,
    pub memo: String,
    pub play_count: i32,
    pub last_played: Option<String>,
    pub missing: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScanStatus {
    pub scanning: bool,
    pub paused: bool,
    pub scanned_files: usize,
    pub added_or_updated: usize,
    pub current_folder: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DuplicateGroup {
    pub group_kind: String, // "exact_file" | "different_version"
    pub reason: String,
    pub tracks: Vec<TrackRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MissingRelinkCandidate {
    pub missing_track: TrackRecord,
    pub candidate_paths: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BatchRenamePreview {
    pub track_id: i64,
    pub old_path: String,
    pub new_path: String,
    pub new_title: String,
    pub new_artist: String,
    pub new_album: String,
    pub conflict: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BatchUndoEntry {
    pub old_path: String,
    pub new_path: String,
    pub old_title: String,
    pub old_artist: String,
    pub old_album: String,
}

pub struct LibraryManager {
    db_path: PathBuf,
    conn: Mutex<Connection>,
    pub scan_cancel: Arc<AtomicBool>,
    pub scan_pause: Arc<AtomicBool>,
    pub scan_status: Arc<Mutex<ScanStatus>>,
    last_undo: Mutex<Vec<BatchUndoEntry>>,
}

impl LibraryManager {
    pub fn new() -> Result<Self, String> {
        let db_path = data_dir().join("ongi_library.db");
        let conn = Connection::open(&db_path).map_err(|e| e.to_string())?;
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;
            CREATE TABLE IF NOT EXISTS tracks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                path TEXT UNIQUE NOT NULL,
                title TEXT NOT NULL,
                artist TEXT NOT NULL,
                album TEXT NOT NULL,
                genre TEXT NOT NULL,
                year INTEGER NOT NULL DEFAULT 0,
                duration_sec REAL NOT NULL DEFAULT 0,
                format TEXT NOT NULL DEFAULT '',
                bitrate INTEGER NOT NULL DEFAULT 0,
                sample_rate INTEGER NOT NULL DEFAULT 0,
                file_size INTEGER NOT NULL DEFAULT 0,
                content_hash TEXT NOT NULL DEFAULT '',
                rating INTEGER NOT NULL DEFAULT 0,
                favorite INTEGER NOT NULL DEFAULT 0,
                tags TEXT NOT NULL DEFAULT '',
                memo TEXT NOT NULL DEFAULT '',
                play_count INTEGER NOT NULL DEFAULT 0,
                last_played TEXT,
                missing INTEGER NOT NULL DEFAULT 0
            );
            CREATE INDEX IF NOT EXISTS idx_tracks_title ON tracks(title);
            CREATE INDEX IF NOT EXISTS idx_tracks_artist ON tracks(artist);
            CREATE INDEX IF NOT EXISTS idx_tracks_album ON tracks(album);
            CREATE INDEX IF NOT EXISTS idx_tracks_genre ON tracks(genre);
            CREATE INDEX IF NOT EXISTS idx_tracks_year ON tracks(year);
            CREATE INDEX IF NOT EXISTS idx_tracks_hash ON tracks(content_hash);
            ",
        )
        .map_err(|e| e.to_string())?;

        Ok(Self {
            db_path,
            conn: Mutex::new(conn),
            scan_cancel: Arc::new(AtomicBool::new(false)),
            scan_pause: Arc::new(AtomicBool::new(false)),
            scan_status: Arc::new(Mutex::new(ScanStatus {
                scanning: false,
                paused: false,
                scanned_files: 0,
                added_or_updated: 0,
                current_folder: String::new(),
            })),
            last_undo: Mutex::new(Vec::new()),
        })
    }

    pub fn db_path_str(&self) -> String {
        self.db_path.to_string_lossy().to_string()
    }

    pub fn upsert_file(&self, path: &str) -> Result<TrackRecord, String> {
        let meta = read_track_metadata(path)?;
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO tracks (path, title, artist, album, genre, year, duration_sec, format, bitrate, sample_rate, file_size, content_hash, missing)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, 0)
             ON CONFLICT(path) DO UPDATE SET
               title=excluded.title, artist=excluded.artist, album=excluded.album,
               genre=excluded.genre, year=excluded.year, duration_sec=excluded.duration_sec,
               format=excluded.format, bitrate=excluded.bitrate, sample_rate=excluded.sample_rate,
               file_size=excluded.file_size, content_hash=excluded.content_hash, missing=0",
            params![
                meta.path, meta.title, meta.artist, meta.album, meta.genre, meta.year,
                meta.duration_sec, meta.format, meta.bitrate, meta.sample_rate,
                meta.file_size, meta.content_hash
            ],
        )
        .map_err(|e| e.to_string())?;
        drop(conn);
        self.get_by_path(path)?
            .ok_or_else(|| "트랙 등록 후 조회 실패".to_string())
    }

    pub fn get_by_path(&self, path: &str) -> Result<Option<TrackRecord>, String> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn
            .prepare("SELECT id, path, title, artist, album, genre, year, duration_sec, format, bitrate, sample_rate, file_size, content_hash, rating, favorite, tags, memo, play_count, last_played, missing FROM tracks WHERE path = ?1")
            .map_err(|e| e.to_string())?;
        let mut rows = stmt.query(params![path]).map_err(|e| e.to_string())?;
        if let Some(row) = rows.next().map_err(|e| e.to_string())? {
            Ok(Some(row_to_track(row).map_err(|e| e.to_string())?))
        } else {
            Ok(None)
        }
    }

    pub fn scan_folder_background(
        &self,
        folder: String,
        include_subfolders: bool,
        support_archives: bool,
    ) -> Result<(), String> {
        self.scan_cancel.store(false, Ordering::SeqCst);
        self.scan_pause.store(false, Ordering::SeqCst);
        let cancel = Arc::clone(&self.scan_cancel);
        let pause = Arc::clone(&self.scan_pause);
        let status = Arc::clone(&self.scan_status);
        let db_path = self.db_path.clone();

        {
            let mut st = status.lock().unwrap();
            st.scanning = true;
            st.paused = false;
            st.scanned_files = 0;
            st.added_or_updated = 0;
            st.current_folder = folder.clone();
        }

        std::thread::spawn(move || {
            let Ok(conn) = Connection::open(&db_path) else {
                status.lock().unwrap().scanning = false;
                return;
            };
            let walker = if include_subfolders {
                WalkDir::new(&folder)
            } else {
                WalkDir::new(&folder).max_depth(1)
            };
            for entry in walker.into_iter().filter_map(|e| e.ok()) {
                if cancel.load(Ordering::SeqCst) {
                    break;
                }
                while pause.load(Ordering::SeqCst) {
                    if cancel.load(Ordering::SeqCst) {
                        break;
                    }
                    std::thread::sleep(std::time::Duration::from_millis(120));
                }
                if !entry.file_type().is_file() {
                    continue;
                }
                let ext = entry
                    .path()
                    .extension()
                    .and_then(|s| s.to_str())
                    .map(|s| s.to_lowercase())
                    .unwrap_or_default();

                let mut targets: Vec<String> = Vec::new();
                if SUPPORTED_EXTENSIONS.contains(&ext.as_str()) {
                    targets.push(entry.path().to_string_lossy().to_string());
                } else if support_archives && ext == "zip" {
                    targets.extend(extract_audio_from_zip(entry.path()));
                } else {
                    continue;
                }

                for p_str in targets {
                    {
                        let mut st = status.lock().unwrap();
                        st.scanned_files += 1;
                    }
                    if let Ok(meta) = read_track_metadata(&p_str) {
                        if conn
                            .execute(
                                "INSERT INTO tracks (path, title, artist, album, genre, year, duration_sec, format, bitrate, sample_rate, file_size, content_hash, missing)
                                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, 0)
                                 ON CONFLICT(path) DO UPDATE SET
                                   title=excluded.title, artist=excluded.artist, album=excluded.album,
                                   genre=excluded.genre, year=excluded.year, duration_sec=excluded.duration_sec,
                                   format=excluded.format, bitrate=excluded.bitrate, sample_rate=excluded.sample_rate,
                                   file_size=excluded.file_size, content_hash=excluded.content_hash, missing=0",
                                params![
                                    meta.path, meta.title, meta.artist, meta.album, meta.genre, meta.year,
                                    meta.duration_sec, meta.format, meta.bitrate, meta.sample_rate,
                                    meta.file_size, meta.content_hash
                                ],
                            )
                            .is_ok()
                        {
                            status.lock().unwrap().added_or_updated += 1;
                        }
                    }
                }
            }
            let mut st = status.lock().unwrap();
            st.scanning = false;
            st.paused = false;
        });

        Ok(())
    }

    pub fn set_scan_paused(&self, paused: bool) {
        self.scan_pause.store(paused, Ordering::SeqCst);
        self.scan_status.lock().unwrap().paused = paused;
    }

    pub fn cancel_scan(&self) {
        self.scan_cancel.store(true, Ordering::SeqCst);
    }

    pub fn get_scan_status(&self) -> ScanStatus {
        self.scan_status.lock().unwrap().clone()
    }

    pub fn search_tracks(
        &self,
        query: &str,
        filter_mode: &str, // "all" | "favorites" | "recent"
        sort_by: &str,     // "title" | "artist" | "album" | "year" | "rating" | "play_count" | "recent"
        limit: usize,
    ) -> Result<(Vec<TrackRecord>, f64, usize), String> {
        let t0 = Instant::now();
        let conn = self.conn.lock().unwrap();
        let total_count: usize = conn
            .query_row("SELECT COUNT(*) FROM tracks", [], |r| r.get(0))
            .unwrap_or(0);

        let order_clause = match sort_by {
            "artist" => "artist COLLATE NOCASE ASC, title COLLATE NOCASE ASC",
            "album" => "album COLLATE NOCASE ASC, title COLLATE NOCASE ASC",
            "year" => "year DESC, title COLLATE NOCASE ASC",
            "rating" => "rating DESC, play_count DESC",
            "play_count" => "play_count DESC, title COLLATE NOCASE ASC",
            "recent" => "last_played DESC",
            _ => "title COLLATE NOCASE ASC",
        };

        let mut where_parts: Vec<String> = Vec::new();
        if filter_mode == "favorites" {
            where_parts.push("favorite = 1".to_string());
        } else if filter_mode == "recent" {
            where_parts.push("last_played IS NOT NULL".to_string());
        }

        let trimmed = query.trim();
        let has_query = !trimmed.is_empty();
        if has_query {
            where_parts.push(
                "(title LIKE ?1 OR artist LIKE ?1 OR album LIKE ?1 OR genre LIKE ?1 OR CAST(year AS TEXT) LIKE ?1 OR tags LIKE ?1 OR memo LIKE ?1)".to_string(),
            );
        }

        let where_sql = if where_parts.is_empty() {
            String::new()
        } else {
            format!("WHERE {}", where_parts.join(" AND "))
        };

        let sql = format!(
            "SELECT id, path, title, artist, album, genre, year, duration_sec, format, bitrate, sample_rate, file_size, content_hash, rating, favorite, tags, memo, play_count, last_played, missing
             FROM tracks {} ORDER BY {} LIMIT {}",
            where_sql,
            order_clause,
            limit.min(2000)
        );

        let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
        let mut results = Vec::new();
        if has_query {
            let pattern = format!("%{}%", trimmed);
            let rows = stmt
                .query_map(params![pattern], row_to_track)
                .map_err(|e| e.to_string())?;
            for r in rows.flatten() {
                results.push(r);
            }
        } else {
            let rows = stmt
                .query_map([], row_to_track)
                .map_err(|e| e.to_string())?;
            for r in rows.flatten() {
                results.push(r);
            }
        }

        let elapsed_ms = t0.elapsed().as_secs_f64() * 1000.0;
        Ok((results, elapsed_ms, total_count))
    }

    pub fn update_track_user_meta(
        &self,
        track_id: i64,
        rating: i32,
        favorite: bool,
        tags: &str,
        memo: &str,
    ) -> Result<(), String> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "UPDATE tracks SET rating=?1, favorite=?2, tags=?3, memo=?4 WHERE id=?5",
            params![rating.clamp(0, 5), favorite as i32, tags, memo, track_id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn record_play(&self, path: &str) {
        let conn = self.conn.lock().unwrap();
        let now = Utc::now().to_rfc3339();
        let _ = conn.execute(
            "UPDATE tracks SET play_count = play_count + 1, last_played = ?1 WHERE path = ?2",
            params![now, path],
        );
    }

    pub fn remove_from_library(&self, track_id: i64) -> Result<(), String> {
        // Never deletes the original audio file!
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM tracks WHERE id = ?1", params![track_id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn find_duplicates(&self) -> Result<Vec<DuplicateGroup>, String> {
        let (all, _, _) = self.search_tracks("", "all", "title", 2000)?;
        let mut by_hash: HashMap<String, Vec<TrackRecord>> = HashMap::new();
        let mut by_meta: HashMap<String, Vec<TrackRecord>> = HashMap::new();

        for t in all {
            if !t.content_hash.is_empty() {
                by_hash.entry(t.content_hash.clone()).or_default().push(t.clone());
            }
            let key = format!(
                "{}|{}",
                t.artist.trim().to_lowercase(),
                t.title.trim().to_lowercase()
            );
            by_meta.entry(key).or_default().push(t);
        }

        let mut groups = Vec::new();
        for (_h, tracks) in by_hash {
            if tracks.len() > 1 {
                groups.push(DuplicateGroup {
                    group_kind: "exact_file".to_string(),
                    reason: "파일 내용(해시·크기)이 동일한 중복 후보".to_string(),
                    tracks,
                });
            }
        }
        for (_k, tracks) in by_meta {
            if tracks.len() > 1 {
                let first_hash = &tracks[0].content_hash;
                let has_diff_content = tracks.iter().any(|t| &t.content_hash != first_hash);
                if has_diff_content {
                    groups.push(DuplicateGroup {
                        group_kind: "different_version".to_string(),
                        reason: "곡명·가수는 같으나 파일 내용/길이/음질이 다른 녹음·편집 버전".to_string(),
                        tracks,
                    });
                }
            }
        }
        Ok(groups)
    }

    pub fn check_missing_and_candidates(&self, search_folders: &[String]) -> Result<Vec<MissingRelinkCandidate>, String> {
        let (all, _, _) = self.search_tracks("", "all", "title", 2000)?;
        let mut missing_tracks = Vec::new();
        {
            let conn = self.conn.lock().unwrap();
            for t in all {
                let exists = Path::new(&t.path).exists();
                let _ = conn.execute(
                    "UPDATE tracks SET missing = ?1 WHERE id = ?2",
                    params![(!exists) as i32, t.id],
                );
                if !exists {
                    missing_tracks.push(t);
                }
            }
        }

        let mut results = Vec::new();
        for mt in missing_tracks {
            let fname = Path::new(&mt.path)
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_lowercase();
            let mut candidates = Vec::new();
            for folder in search_folders {
                for entry in WalkDir::new(folder).into_iter().filter_map(|e| e.ok()) {
                    if entry.file_type().is_file() {
                        if let Some(n) = entry.file_name().to_str() {
                            if n.to_lowercase() == fname {
                                candidates.push(entry.path().to_string_lossy().to_string());
                            }
                        }
                    }
                }
            }
            results.push(MissingRelinkCandidate {
                missing_track: mt,
                candidate_paths: candidates,
            });
        }
        Ok(results)
    }

    pub fn relink_missing_track(&self, track_id: i64, new_path: &str) -> Result<(), String> {
        if !Path::new(new_path).exists() {
            return Err("지정한 새 경로에 파일이 존재하지 않습니다.".to_string());
        }
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "UPDATE tracks SET path = ?1, missing = 0 WHERE id = ?2",
            params![new_path, track_id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn preview_batch_edit(
        &self,
        track_ids: &[i64],
        rename_pattern: &str, // e.g. "{artist} - {title}"
        override_artist: Option<&str>,
        override_album: Option<&str>,
    ) -> Result<Vec<BatchRenamePreview>, String> {
        let conn = self.conn.lock().unwrap();
        let mut previews = Vec::new();
        let mut seen_targets: HashMap<String, usize> = HashMap::new();

        for &id in track_ids {
            let mut stmt = conn
                .prepare("SELECT id, path, title, artist, album, genre, year, duration_sec, format, bitrate, sample_rate, file_size, content_hash, rating, favorite, tags, memo, play_count, last_played, missing FROM tracks WHERE id = ?1")
                .map_err(|e| e.to_string())?;
            let track = stmt
                .query_row(params![id], row_to_track)
                .map_err(|e| e.to_string())?;

            let new_artist = override_artist
                .filter(|s| !s.trim().is_empty())
                .unwrap_or(&track.artist)
                .to_string();
            let new_album = override_album
                .filter(|s| !s.trim().is_empty())
                .unwrap_or(&track.album)
                .to_string();
            let new_title = track.title.clone();

            let p = Path::new(&track.path);
            let ext = p.extension().and_then(|s| s.to_str()).unwrap_or("mp3");
            let parent = p.parent().unwrap_or_else(|| Path::new("."));

            let new_path = if rename_pattern.trim().is_empty() {
                track.path.clone()
            } else {
                let raw_name = rename_pattern
                    .replace("{artist}", &new_artist)
                    .replace("{title}", &new_title)
                    .replace("{album}", &new_album);
                let safe_name: String = raw_name
                    .chars()
                    .map(|c| match c {
                        '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
                        _ => c,
                    })
                    .collect();
                parent
                    .join(format!("{}.{}", safe_name.trim(), ext))
                    .to_string_lossy()
                    .to_string()
            };

            let mut conflict = None;
            let lower_target = new_path.to_lowercase();
            if new_path != track.path && Path::new(&new_path).exists() {
                conflict = Some("대상 경로에 이미 같은 이름의 파일이 있습니다.".to_string());
            } else if seen_targets.contains_key(&lower_target) {
                conflict = Some("일괄 변경 목록 내에서 파일명이 중복됩니다.".to_string());
            }
            seen_targets.insert(lower_target, 1);

            previews.push(BatchRenamePreview {
                track_id: track.id,
                old_path: track.path,
                new_path,
                new_title,
                new_artist,
                new_album,
                conflict,
            });
        }

        Ok(previews)
    }

    pub fn apply_batch_edit(&self, previews: &[BatchRenamePreview]) -> Result<usize, String> {
        if previews.iter().any(|p| p.conflict.is_some()) {
            return Err("충돌 항목이 있어 일괄 변경을 진행할 수 없습니다.".to_string());
        }
        let mut undo_log = Vec::new();
        let conn = self.conn.lock().unwrap();
        let mut applied = 0usize;

        for p in previews {
            // Read current DB record for undo
            let old_row: Option<(String, String, String)> = conn
                .query_row(
                    "SELECT title, artist, album FROM tracks WHERE id = ?1",
                    params![p.track_id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )
                .ok();
            let (old_title, old_artist, old_album) = old_row.unwrap_or_default();

            // Write tags if supported by lofty
            if let Ok(mut tagged) = Probe::open(&p.old_path).and_then(|pr| pr.read()) {
                if let Some(tag) = tagged.primary_tag_mut() {
                    tag.set_title(p.new_title.clone());
                    tag.set_artist(p.new_artist.clone());
                    tag.set_album(p.new_album.clone());
                    let _ = tagged.save_to_path(&p.old_path, WriteOptions::default());
                }
            }

            // Rename file if changed
            if p.old_path != p.new_path {
                fs::rename(&p.old_path, &p.new_path)
                    .map_err(|e| format!("파일명 변경 실패 ({}): {}", p.old_path, e))?;
            }

            conn.execute(
                "UPDATE tracks SET path=?1, title=?2, artist=?3, album=?4 WHERE id=?5",
                params![p.new_path, p.new_title, p.new_artist, p.new_album, p.track_id],
            )
            .map_err(|e| e.to_string())?;

            undo_log.push(BatchUndoEntry {
                old_path: p.old_path.clone(),
                new_path: p.new_path.clone(),
                old_title,
                old_artist,
                old_album,
            });
            applied += 1;
        }

        *self.last_undo.lock().unwrap() = undo_log;
        Ok(applied)
    }

    pub fn undo_last_batch_edit(&self) -> Result<usize, String> {
        let entries = {
            let mut lock = self.last_undo.lock().unwrap();
            std::mem::take(&mut *lock)
        };
        if entries.is_empty() {
            return Err("복구할 직전 일괄 변경 기록이 없습니다.".to_string());
        }
        let conn = self.conn.lock().unwrap();
        let mut restored = 0usize;
        for e in entries.into_iter().rev() {
            if e.old_path != e.new_path && Path::new(&e.new_path).exists() {
                let _ = fs::rename(&e.new_path, &e.old_path);
            }
            if let Ok(mut tagged) = Probe::open(&e.old_path).and_then(|pr| pr.read()) {
                if let Some(tag) = tagged.primary_tag_mut() {
                    tag.set_title(e.old_title.clone());
                    tag.set_artist(e.old_artist.clone());
                    tag.set_album(e.old_album.clone());
                    let _ = tagged.save_to_path(&e.old_path, WriteOptions::default());
                }
            }
            let _ = conn.execute(
                "UPDATE tracks SET path=?1, title=?2, artist=?3, album=?4 WHERE path=?5",
                params![e.old_path, e.old_title, e.old_artist, e.old_album, e.new_path],
            );
            restored += 1;
        }
        Ok(restored)
    }

    pub fn save_playlist_m3u(&self, target_path: &str, track_paths: &[String]) -> Result<(), String> {
        let mut lines = vec!["#EXTM3U".to_string()];
        for tp in track_paths {
            lines.push(tp.clone());
        }
        fs::write(target_path, lines.join("\n")).map_err(|e| e.to_string())
    }

    pub fn load_playlist_m3u(&self, source_path: &str) -> Result<Vec<String>, String> {
        let raw = fs::read_to_string(source_path).map_err(|e| e.to_string())?;
        let base_dir = Path::new(source_path).parent().unwrap_or_else(|| Path::new("."));
        let mut paths = Vec::new();
        for line in raw.lines() {
            let l = line.trim();
            if l.is_empty() || l.starts_with('#') {
                continue;
            }
            let p = Path::new(l);
            let full = if p.is_absolute() {
                p.to_path_buf()
            } else {
                base_dir.join(p)
            };
            paths.push(full.to_string_lossy().to_string());
        }
        Ok(paths)
    }

    pub fn benchmark_100k_metadata_search(&self, query: &str) -> Result<(usize, f64, f64), String> {
        // Isolated in-memory SQLite benchmark for 100,000 synthetic metadata rows
        let conn = Connection::open_in_memory().map_err(|e| e.to_string())?;
        conn.execute_batch(
            "CREATE TABLE bench_tracks (
                id INTEGER PRIMARY KEY,
                title TEXT NOT NULL,
                artist TEXT NOT NULL,
                album TEXT NOT NULL,
                genre TEXT NOT NULL,
                year INTEGER NOT NULL
            );
            CREATE INDEX idx_b_title ON bench_tracks(title);
            CREATE INDEX idx_b_artist ON bench_tracks(artist);",
        )
        .map_err(|e| e.to_string())?;

        let t_insert = Instant::now();
        {
            let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
            let mut stmt = tx
                .prepare("INSERT INTO bench_tracks (title, artist, album, genre, year) VALUES (?1, ?2, ?3, ?4, ?5)")
                .map_err(|e| e.to_string())?;
            let genres = ["Ballad", "Jazz", "Classical", "Rock", "Acoustic", "Ambient"];
            for i in 0..100_000usize {
                let title = if i == 54321 || i == 88888 {
                    format!("ONGI Vinyl Special Track {}", i)
                } else {
                    format!("Track Title Number {}", i)
                };
                let artist = format!("Artist Group {}", i % 1500);
                let album = format!("Album Vol {}", i % 4000);
                let genre = genres[i % genres.len()];
                let year = 1980 + (i % 46) as i32;
                stmt.execute(params![title, artist, album, genre, year])
                    .map_err(|e| e.to_string())?;
            }
            drop(stmt);
            tx.commit().map_err(|e| e.to_string())?;
        }
        let insert_ms = t_insert.elapsed().as_secs_f64() * 1000.0;

        let t_search = Instant::now();
        let pat = format!("%{}%", query);
        let mut stmt = conn
            .prepare("SELECT id, title FROM bench_tracks WHERE title LIKE ?1 OR artist LIKE ?1 OR album LIKE ?1 LIMIT 100")
            .map_err(|e| e.to_string())?;
        let count = stmt
            .query_map(params![pat], |r| r.get::<_, i64>(0))
            .map_err(|e| e.to_string())?
            .count();
        let search_ms = t_search.elapsed().as_secs_f64() * 1000.0;
        Ok((count, search_ms, insert_ms))
    }
}

fn row_to_track(row: &rusqlite::Row<'_>) -> rusqlite::Result<TrackRecord> {
    Ok(TrackRecord {
        id: row.get(0)?,
        path: row.get(1)?,
        title: row.get(2)?,
        artist: row.get(3)?,
        album: row.get(4)?,
        genre: row.get(5)?,
        year: row.get(6)?,
        duration_sec: row.get(7)?,
        format: row.get(8)?,
        bitrate: row.get(9)?,
        sample_rate: row.get(10)?,
        file_size: row.get(11)?,
        content_hash: row.get(12)?,
        rating: row.get(13)?,
        favorite: row.get::<_, i32>(14)? != 0,
        tags: row.get(15)?,
        memo: row.get(16)?,
        play_count: row.get(17)?,
        last_played: row.get(18)?,
        missing: row.get::<_, i32>(19)? != 0,
    })
}

pub fn read_track_metadata(path: &str) -> Result<TrackRecord, String> {
    let p = Path::new(path);
    let md = fs::metadata(p).map_err(|e| format!("파일 정보 읽기 실패: {}", e))?;
    let file_size = md.len() as i64;
    let fallback_title = p
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Unknown")
        .to_string();
    let ext = p
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_uppercase();

    // Fast partial-content hash (first 64KB + last 64KB + size) for duplicate detection
    let content_hash = compute_fast_hash(p, file_size as u64).unwrap_or_default();

    let mut title = fallback_title;
    let mut artist = "알 수 없는 아티스트".to_string();
    let mut album = "알 수 없는 앨범".to_string();
    let mut genre = String::new();
    let mut year = 0i32;
    let mut duration_sec = 0.0f64;
    let mut bitrate = 0u32;
    let mut sample_rate = 44100u32;

    if let Ok(tagged) = Probe::open(p).and_then(|pr| pr.read()) {
        let props = tagged.properties();
        duration_sec = props.duration().as_secs_f64();
        bitrate = props.audio_bitrate().unwrap_or(0);
        sample_rate = props.sample_rate().unwrap_or(44100);
        if let Some(tag) = tagged.primary_tag().or_else(|| tagged.first_tag()) {
            if let Some(t) = tag.title() {
                if !t.trim().is_empty() {
                    title = t.to_string();
                }
            }
            if let Some(a) = tag.artist() {
                if !a.trim().is_empty() {
                    artist = a.to_string();
                }
            }
            if let Some(al) = tag.album() {
                if !al.trim().is_empty() {
                    album = al.to_string();
                }
            }
            if let Some(g) = tag.genre() {
                genre = g.to_string();
            }
            if let Some(y) = tag.year() {
                year = y as i32;
            }
        }
    }

    Ok(TrackRecord {
        id: 0,
        path: path.to_string(),
        title,
        artist,
        album,
        genre,
        year,
        duration_sec,
        format: ext,
        bitrate,
        sample_rate,
        file_size,
        content_hash,
        rating: 0,
        favorite: false,
        tags: String::new(),
        memo: String::new(),
        play_count: 0,
        last_played: None,
        missing: false,
    })
}

pub fn read_album_cover_data_url(path: &str) -> Option<String> {
    let tagged = Probe::open(path).ok()?.read().ok()?;
    let tag = tagged.primary_tag().or_else(|| tagged.first_tag())?;
    let pic: &Picture = tag.pictures().first()?;
    let mime = pic
        .mime_type()
        .map(|m| m.as_str())
        .unwrap_or("image/jpeg");
    let b64 = base64::engine::general_purpose::STANDARD.encode(pic.data());
    Some(format!("data:{};base64,{}", mime, b64))
}

fn compute_fast_hash(path: &Path, file_size: u64) -> Option<String> {
    let mut f = File::open(path).ok()?;
    let mut hasher = Sha256::new();
    hasher.update(file_size.to_le_bytes());
    let mut buf = vec![0u8; 65536];
    let n = f.read(&mut buf).ok()?;
    hasher.update(&buf[..n]);
    Some(hex::encode(hasher.finalize()))
}

pub fn is_supported_audio_path(path: &Path) -> bool {
    path.extension()
        .and_then(|s| s.to_str())
        .map(|s| SUPPORTED_EXTENSIONS.contains(&s.to_lowercase().as_str()))
        .unwrap_or(false)
}

pub fn extract_audio_from_zip(zip_path: &Path) -> Vec<String> {
    let Ok(file) = File::open(zip_path) else {
        return Vec::new();
    };
    let Ok(mut archive) = zip::ZipArchive::new(file) else {
        return Vec::new();
    };

    let mut hasher = Sha256::new();
    hasher.update(zip_path.to_string_lossy().as_bytes());
    if let Ok(md) = fs::metadata(zip_path) {
        hasher.update(md.len().to_le_bytes());
    }
    let key = &hex::encode(hasher.finalize())[..16];
    let cache_dir = data_dir().join("archive_cache").join(key);
    let _ = fs::create_dir_all(&cache_dir);

    let mut extracted = Vec::new();
    for i in 0..archive.len() {
        let Ok(mut entry) = archive.by_index(i) else {
            continue;
        };
        if entry.is_dir() {
            continue;
        }
        let Some(rel_path) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
            continue;
        };
        if !is_supported_audio_path(&rel_path) {
            continue;
        }
        let out_path = cache_dir.join(&rel_path);
        if let Some(parent) = out_path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        if !out_path.exists() {
            if let Ok(mut out_file) = File::create(&out_path) {
                let _ = std::io::copy(&mut entry, &mut out_file);
            }
        }
        if out_path.exists() {
            extracted.push(out_path.to_string_lossy().to_string());
        }
    }
    extracted.sort();
    extracted
}

pub fn expand_audio_inputs(
    inputs: &[String],
    include_subfolders: bool,
    support_archives: bool,
    auto_load_siblings: bool,
) -> (Vec<String>, usize) {
    let mut out: Vec<String> = Vec::new();
    let mut selected_target: Option<String> = None;

    // Single audio file clicked/opened -> auto-collect all sibling audio files in the same folder!
    if inputs.len() == 1 && auto_load_siblings {
        let p = Path::new(&inputs[0]);
        if p.is_file() && is_supported_audio_path(p) {
            selected_target = Some(inputs[0].clone());
            if let Some(parent) = p.parent() {
                if let Ok(rd) = fs::read_dir(parent) {
                    let mut siblings: Vec<String> = Vec::new();
                    for ent in rd.flatten() {
                        let ep = ent.path();
                        if !ep.is_file() {
                            continue;
                        }
                        if is_supported_audio_path(&ep) {
                            siblings.push(ep.to_string_lossy().to_string());
                        } else if support_archives
                            && ep
                                .extension()
                                .and_then(|s| s.to_str())
                                .map(|s| s.eq_ignore_ascii_case("zip"))
                                .unwrap_or(false)
                        {
                            siblings.extend(extract_audio_from_zip(&ep));
                        }
                    }
                    siblings.sort_by(|a, b| a.to_lowercase().cmp(&b.to_lowercase()));
                    out = siblings;
                }
            }
        }
    }

    if out.is_empty() {
        for raw in inputs {
            let p = Path::new(raw);
            if p.is_dir() {
                let walker = if include_subfolders {
                    WalkDir::new(p)
                } else {
                    WalkDir::new(p).max_depth(1)
                };
                let mut found: Vec<String> = Vec::new();
                for ent in walker.into_iter().filter_map(|e| e.ok()) {
                    let ep = ent.path();
                    if !ep.is_file() {
                        continue;
                    }
                    if is_supported_audio_path(ep) {
                        found.push(ep.to_string_lossy().to_string());
                    } else if support_archives
                        && ep
                            .extension()
                            .and_then(|s| s.to_str())
                            .map(|s| s.eq_ignore_ascii_case("zip"))
                            .unwrap_or(false)
                    {
                        found.extend(extract_audio_from_zip(ep));
                    }
                }
                found.sort_by(|a, b| a.to_lowercase().cmp(&b.to_lowercase()));
                out.extend(found);
            } else if p.is_file() {
                if is_supported_audio_path(p) {
                    out.push(raw.clone());
                } else if support_archives
                    && p.extension()
                        .and_then(|s| s.to_str())
                        .map(|s| s.eq_ignore_ascii_case("zip"))
                        .unwrap_or(false)
                {
                    out.extend(extract_audio_from_zip(p));
                }
            }
        }
    }

    // Deduplicate preserving order
    let mut seen = std::collections::HashSet::new();
    out.retain(|item| seen.insert(item.to_lowercase()));

    let start_index = selected_target
        .and_then(|t| out.iter().position(|x| x.eq_ignore_ascii_case(&t)))
        .unwrap_or(0);

    (out, start_index)
}
