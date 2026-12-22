use lofty::file::TaggedFileExt;
use lofty::probe::Probe;
use lofty::tag::ItemKey;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LyricLine {
    pub time_sec: Option<f64>,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LyricsDocument {
    pub source_path: Option<String>,
    pub format: String, // "lrc" | "txt" | "none"
    pub offset_ms: i64,
    pub lines: Vec<LyricLine>,
    pub raw_text: String,
}

fn find_sidecar_path(audio_path: &str) -> Option<(PathBuf, &'static str)> {
    let p = Path::new(audio_path);
    for (ext, fmt) in [("lrc", "lrc"), ("LRC", "lrc"), ("txt", "txt"), ("TXT", "txt")] {
        let candidate = p.with_extension(ext);
        if candidate.exists() {
            return Some((candidate, fmt));
        }
    }
    None
}

fn parse_lrc_timestamp(tag: &str) -> Option<f64> {
    let parts: Vec<&str> = tag.split(':').collect();
    if parts.len() != 2 {
        return None;
    }
    let min: f64 = parts[0].trim().parse().ok()?;
    let sec: f64 = parts[1].trim().parse().ok()?;
    Some(min * 60.0 + sec)
}

pub fn parse_lrc_content(raw: &str) -> (i64, Vec<LyricLine>) {
    let mut offset_ms: i64 = 0;
    let mut lines: Vec<LyricLine> = Vec::new();

    for raw_line in raw.lines() {
        let line = raw_line.trim();
        if line.is_empty() {
            continue;
        }
        if let Some(rest) = line.strip_prefix("[offset:") {
            if let Some(num) = rest.strip_suffix(']') {
                if let Ok(v) = num.trim().parse::<i64>() {
                    offset_ms = v;
                }
            }
            continue;
        }
        let mut cursor = line;
        let mut timestamps: Vec<f64> = Vec::new();
        while cursor.starts_with('[') {
            if let Some(end_idx) = cursor.find(']') {
                let tag = &cursor[1..end_idx];
                if let Some(ts) = parse_lrc_timestamp(tag) {
                    timestamps.push(ts);
                    cursor = &cursor[end_idx + 1..];
                    continue;
                }
                // Metadata tag like [ti:...], [ar:...], [al:...]
                if tag.contains(':') && timestamps.is_empty() {
                    cursor = "";
                    break;
                }
            }
            break;
        }
        let text = cursor.trim().to_string();
        if !timestamps.is_empty() {
            for ts in timestamps {
                lines.push(LyricLine {
                    time_sec: Some(ts),
                    text: text.clone(),
                });
            }
        } else if !text.is_empty() {
            lines.push(LyricLine {
                time_sec: None,
                text,
            });
        }
    }

    lines.sort_by(|a, b| {
        a.time_sec
            .unwrap_or(f64::MAX)
            .partial_cmp(&b.time_sec.unwrap_or(f64::MAX))
            .unwrap_or(std::cmp::Ordering::Equal)
    });

    (offset_ms, lines)
}

pub fn load_lyrics_for_track(audio_path: &str) -> LyricsDocument {
    // 1. Check local sidecar .lrc / .txt file first
    if let Some((path, fmt)) = find_sidecar_path(audio_path) {
        if let Ok(raw) = fs::read_to_string(&path) {
            if fmt == "lrc" {
                let (offset_ms, lines) = parse_lrc_content(&raw);
                return LyricsDocument {
                    source_path: Some(path.to_string_lossy().to_string()),
                    format: "lrc".to_string(),
                    offset_ms,
                    lines,
                    raw_text: raw,
                };
            } else {
                let lines = raw
                    .lines()
                    .map(|l| LyricLine {
                        time_sec: None,
                        text: l.to_string(),
                    })
                    .collect();
                return LyricsDocument {
                    source_path: Some(path.to_string_lossy().to_string()),
                    format: "txt".to_string(),
                    offset_ms: 0,
                    lines,
                    raw_text: raw,
                };
            }
        }
    }

    // 2. Auto-extract embedded lyrics from audio file tags (ID3 USLT, FLAC LYRICS, MP4 ©lyr)
    if let Ok(tagged) = Probe::open(audio_path).and_then(|p| p.read()) {
        if let Some(tag) = tagged.primary_tag().or_else(|| tagged.first_tag()) {
            if let Some(embedded) = tag.get_string(&ItemKey::Lyrics) {
                let trimmed = embedded.trim();
                if !trimmed.is_empty() {
                    let (offset_ms, parsed_lines) = parse_lrc_content(trimmed);
                    let has_timestamps = parsed_lines.iter().any(|l| l.time_sec.is_some());
                    if has_timestamps {
                        return LyricsDocument {
                            source_path: Some("embedded:tag".to_string()),
                            format: "lrc".to_string(),
                            offset_ms,
                            lines: parsed_lines,
                            raw_text: trimmed.to_string(),
                        };
                    }
                    let plain_lines = trimmed
                        .lines()
                        .map(|l| LyricLine {
                            time_sec: None,
                            text: l.to_string(),
                        })
                        .collect();
                    return LyricsDocument {
                        source_path: Some("embedded:tag".to_string()),
                        format: "txt".to_string(),
                        offset_ms: 0,
                        lines: plain_lines,
                        raw_text: trimmed.to_string(),
                    };
                }
            }
        }
    }

    LyricsDocument {
        source_path: None,
        format: "none".to_string(),
        offset_ms: 0,
        lines: Vec::new(),
        raw_text: String::new(),
    }
}

pub fn import_lyrics_file(audio_path: &str, lyric_file_path: &str) -> Result<LyricsDocument, String> {
    let raw = fs::read_to_string(lyric_file_path).map_err(|e| format!("가사 파일 읽기 실패: {}", e))?;
    let is_lrc = lyric_file_path.to_lowercase().ends_with(".lrc")
        || parse_lrc_content(&raw).1.iter().any(|l| l.time_sec.is_some());
    save_lyrics_for_track(audio_path, &raw, if is_lrc { "lrc" } else { "txt" })
}

pub fn save_lyrics_for_track(
    audio_path: &str,
    raw_text: &str,
    format: &str,
) -> Result<LyricsDocument, String> {
    let ext = if format == "txt" { "txt" } else { "lrc" };
    let target = Path::new(audio_path).with_extension(ext);
    fs::write(&target, raw_text).map_err(|e| e.to_string())?;
    Ok(load_lyrics_for_track(audio_path))
}

pub fn shift_lrc_sync(raw_text: &str, delta_ms: i64) -> String {
    let delta_sec = delta_ms as f64 / 1000.0;
    let mut out = Vec::new();
    for line in raw_text.lines() {
        let mut cursor = line;
        let mut rebuilt = String::new();
        while cursor.starts_with('[') {
            if let Some(end_idx) = cursor.find(']') {
                let tag = &cursor[1..end_idx];
                if let Some(ts) = parse_lrc_timestamp(tag) {
                    let shifted = (ts + delta_sec).max(0.0);
                    let mins = (shifted / 60.0).floor() as u64;
                    let secs = shifted - (mins as f64) * 60.0;
                    rebuilt.push_str(&format!("[{:02}:{:05.2}]", mins, secs));
                    cursor = &cursor[end_idx + 1..];
                    continue;
                }
            }
            break;
        }
        rebuilt.push_str(cursor);
        out.push(rebuilt);
    }
    out.join("\n")
}
