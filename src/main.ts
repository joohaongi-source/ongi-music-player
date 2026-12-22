import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { open, save } from "@tauri-apps/plugin-dialog";
import { BUILTIN_SKINS, defaultFreeWidgets } from "./skins";
import { computeCustomSkinPalette } from "./photoAnalyzer";
import { formatTime, renderStageHTML } from "./hardwareRenderer";
import { renderStudioDecoratedStageHTML, startStudioEffectsLoop, stopStudioEffectsLoop } from "./studioRenderer";
import { runSettingsWindow } from "./settingsWindow";
import { runPlaylistWindow } from "./playlistWindow";
import {
  AppSettings,
  AutoSkinConfig,
  CustomPhotoSkin,
  LyricsDocument,
  PlaybackState,
  TrackRecord,
} from "./types";

const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri) throw new Error("Tauri 런타임이 필요합니다.");
  return invoke<T>(cmd, args);
}

let settings: AppSettings;
let playback: PlaybackState = {
  path: null,
  playing: false,
  paused: false,
  position_sec: 0,
  duration_sec: 0,
  seekable: false,
  sample_rate: 44100,
  channels: 2,
  codec_name: "",
  volume: 0.8,
  muted: false,
  speed: 1.0,
  ab_start: null,
  ab_end: null,
  eq_enabled: false,
  eq_gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  normalize_enabled: false,
  vinyl_noise_enabled: false,
  output_device: "기본 장치",
  wasapi_mode: "WASAPI 공유 모드",
  bit_exact_status: "DSP 꺼짐",
  vu_left: 0,
  vu_right: 0,
  bass_level: 0,
  spectrum_bands: Array(16).fill(0),
  track_ended: false,
  gapless_switched: false,
  last_error: null,
  open_to_sound_ms: null,
};

let queue: TrackRecord[] = [];
let queueIndex = -1;
let libraryTracks: TrackRecord[] = [];
let libraryTotal = 0;
let searchQuery = "";
let listTab: "queue" | "library" = "queue";
let currentTrack: TrackRecord | null = null;
let currentCoverUrl: string | null = null;
let lyricsDoc: LyricsDocument = { source_path: null, format: "none", offset_ms: 0, lines: [], raw_text: "" };

// Simple ALSong-like panel visibility toggles
let showPlaylistPanel = true;
let showLyricsPanel = false;
let skinOnlyMode = false;
let menuOpen = false;
let skinMenuOpen = false;
let miniMode = false;

// Animations & vinyl
let discAngleDeg = 0;
let discVelocity = 0;
let needleDragging = false;
let needlePreviewSec: number | null = null;
let isWindowHidden = false;
let slideshowIndex = 0;
let lastSlideshowTick = Date.now();
let spectrumHeights: number[] = Array(16).fill(3);
let eqPeakHold: number[] = Array(28).fill(6);
let eqHorizPeakL = 8;
let eqHorizPeakR = 8;

// Custom skins
let customSkins: CustomPhotoSkin[] = [];
let autoSkinConfig: AutoSkinConfig = {
  enabled: true,
  pinned_current: false,
  priority_order: ["track", "album", "artist", "playlist", "genre", "folder"],
  rules: [],
};
let autoSkinSeq = 0;
let freeEditMode = false;
let toastTimer: number | null = null;
let skinPersistTimer: number | null = null;

function showToast(msg: string) {
  document.getElementById("ongi-toast")?.remove();
  const el = document.createElement("div");
  el.id = "ongi-toast";
  el.className = "toast";
  el.textContent = msg;
  document.body.appendChild(el);
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.remove(), 2200);
}

function getActiveBuiltinSkin() {
  return BUILTIN_SKINS.find((s) => s.id === settings.skin_id) || BUILTIN_SKINS[0];
}

function getActiveCustomSkin(): CustomPhotoSkin | null {
  if (!settings.active_custom_skin_id) return null;
  return customSkins.find((s) => s.id === settings.active_custom_skin_id) || null;
}

function applyThemeVars() {
  const root = document.documentElement;
  const skin = getActiveBuiltinSkin();
  const cs = getActiveCustomSkin();
  if (cs) {
    const pal = computeCustomSkinPalette(cs);
    root.style.setProperty("--bg", pal.bg);
    root.style.setProperty("--surface", pal.surface);
    root.style.setProperty("--surface2", pal.surface2);
    root.style.setProperty("--text", pal.text);
    root.style.setProperty("--muted", pal.muted);
    root.style.setProperty("--accent", pal.accent);
    root.style.setProperty("--border", pal.border);
  } else {
    root.style.setProperty("--bg", skin.bg);
    root.style.setProperty("--surface", skin.surface);
    root.style.setProperty("--surface2", skin.surface2);
    root.style.setProperty("--text", skin.text);
    root.style.setProperty("--muted", skin.muted);
    root.style.setProperty("--accent", settings.custom.accent_color || skin.accent);
    root.style.setProperty("--border", skin.border);
  }
  root.style.setProperty("--font-size", `${settings.custom.font_size || 13}px`);
  document.body.style.opacity = String(settings.custom.opacity || 1);
}

async function persistSettings() {
  settings.volume = playback.volume;
  settings.muted = playback.muted;
  settings.speed = playback.speed;
  settings.last_track_path = currentTrack ? currentTrack.path : settings.last_track_path;
  settings.last_position_sec = playback.position_sec;
  settings.last_queue = queue.map((t) => t.path);
  settings.last_queue_index = queueIndex;
  try {
    await call("save_app_settings", { newSettings: settings });
  } catch {
    // ignore
  }
}

function currentLyricIndex(): number {
  if (lyricsDoc.format !== "lrc" || lyricsDoc.lines.length === 0) return -1;
  const t = playback.position_sec + lyricsDoc.offset_ms / 1000;
  let idx = -1;
  for (let i = 0; i < lyricsDoc.lines.length; i++) {
    const ts = lyricsDoc.lines[i].time_sec;
    if (ts !== null && ts <= t) idx = i;
  }
  return idx;
}

function currentLyricText(): string {
  const i = currentLyricIndex();
  return i >= 0 ? lyricsDoc.lines[i].text : "";
}

function maybeApplyAutoSkinForTrack(track: TrackRecord) {
  if (!autoSkinConfig.enabled || autoSkinConfig.pinned_current || autoSkinConfig.rules.length === 0) return;
  for (const kind of autoSkinConfig.priority_order) {
    for (const rule of autoSkinConfig.rules.filter((r) => r.enabled && r.match_type === kind)) {
      const val = rule.match_value.trim().toLowerCase();
      if (!val) continue;
      let matched = false;
      if (kind === "track") matched = track.title.toLowerCase().includes(val);
      else if (kind === "album") matched = track.album.toLowerCase().includes(val);
      else if (kind === "artist") matched = track.artist.toLowerCase().includes(val);
      else if (kind === "genre") matched = track.genre.toLowerCase().includes(val);
      else if (kind === "folder") matched = track.path.toLowerCase().includes(val);
      if (matched && rule.skin_ids.length > 0) {
        const chosen = rule.skin_ids[autoSkinSeq++ % rule.skin_ids.length];
        if (customSkins.some((s) => s.id === chosen)) {
          settings.active_custom_skin_id = chosen;
          return;
        } else if (BUILTIN_SKINS.some((s) => s.id === chosen)) {
          settings.active_custom_skin_id = null;
          settings.skin_id = chosen;
          return;
        }
      }
    }
  }
}

function computeNextIndex(manual: boolean): number {
  if (queue.length === 0) return -1;
  if (!manual && settings.repeat_mode === "one") return queueIndex;
  if (settings.shuffle && queue.length > 1) {
    let n = Math.floor(Math.random() * queue.length);
    if (n === queueIndex) n = (n + 1) % queue.length;
    return n;
  }
  if (queueIndex + 1 < queue.length) return queueIndex + 1;
  if (settings.repeat_mode === "all") return 0;
  return -1;
}

async function playTrackAt(idx: number, startSec = 0, autoplay = true) {
  if (idx < 0 || idx >= queue.length) return;
  queueIndex = idx;
  const target = queue[idx];
  currentTrack = target;
  try {
    playback = await call<PlaybackState>("open_and_play_track", {
      path: target.path,
      startPosSec: startSec,
      autoplay,
    });
  } catch (err) {
    showToast(`재생 불가: ${String(err)}`);
    if (queue.length > 1 && idx + 1 < queue.length) await playTrackAt(idx + 1, 0, true);
    return;
  }
  if (settings.show_title_in_taskbar && isTauri) {
    getCurrentWebviewWindow()
      .setTitle(`${target.title} - ${target.artist} | ONGI Music Player`)
      .catch(() => {});
  }
  if (settings.show_track_toast && autoplay) {
    showToast(`♫ ${target.title} — ${target.artist}`);
  }
  maybeApplyAutoSkinForTrack(target);
  const nextIdx = computeNextIndex(false);
  call("preload_next_track", { path: nextIdx >= 0 ? queue[nextIdx].path : null }).catch(() => {});
  currentCoverUrl = await call<string | null>("get_album_cover", { path: target.path }).catch(() => null);
  lyricsDoc = await call<LyricsDocument>("load_lyrics", { audioPath: target.path }).catch(() => ({
    source_path: null,
    format: "none" as const,
    offset_ms: 0,
    lines: [],
    raw_text: "",
  }));
  render();
  persistSettings();
}

async function playNext(manual = true) {
  const n = computeNextIndex(manual);
  if (n >= 0) await playTrackAt(n, 0, true);
}

async function playPrev() {
  if (queue.length === 0) return;
  if (playback.position_sec > 3) {
    playback = await call<PlaybackState>("audio_seek", { sec: 0 });
    render();
    return;
  }
  const prev = queueIndex > 0 ? queueIndex - 1 : settings.repeat_mode === "all" ? queue.length - 1 : 0;
  await playTrackAt(prev, 0, true);
}

async function openFilesAndPlay(inputs: string[], replaceAndPlay = true) {
  if (!inputs || inputs.length === 0) return;

  // Expand folders (respecting include_subfolders), .zip archives (respecting support_archives),
  // and single-file sibling auto-loading (respecting auto_load_sibling_tracks)!
  const expanded = await call<{ paths: string[]; start_index: number }>("expand_audio_paths", {
    inputs,
    autoLoadSiblings: settings.auto_load_sibling_tracks,
  }).catch(() => ({ paths: inputs, start_index: 0 }));

  const paths = expanded.paths;
  if (paths.length === 0) {
    showToast("열 수 있는 음악 파일이 없습니다.");
    return;
  }

  const targetPath = paths[expanded.start_index] || paths[0];
  const makeQuickTrack = (p: string): TrackRecord => ({
    id: 0,
    path: p,
    title: p.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, "") || p,
    artist: "불러오는 중...",
    album: "",
    genre: "",
    year: 0,
    duration_sec: 0,
    format: p.split(".").pop()?.toUpperCase() || "",
    bitrate: 0,
    sample_rate: 44100,
    file_size: 0,
    content_hash: "",
    rating: 0,
    favorite: false,
    tags: "",
    memo: "",
    play_count: 0,
    last_played: null,
    missing: false,
  });

  // Respect general setting: replace queue vs append queue when opening files
  if (replaceAndPlay && settings.open_file_mode === "replace") {
    queue = [];
    queueIndex = -1;
  }

  // Add all expanded tracks to queue (avoiding duplicates)
  for (const p of paths) {
    if (!queue.some((q) => q.path.toLowerCase() === p.toLowerCase())) {
      queue.push(makeQuickTrack(p));
    }
  }

  if (replaceAndPlay) {
    const playIdx = queue.findIndex((q) => q.path.toLowerCase() === targetPath.toLowerCase());
    if (playIdx >= 0) {
      await playTrackAt(playIdx, 0, true);
    }
  }

  if (paths.length > 1) {
    showToast(`총 ${paths.length}곡을 재생목록에 자동 추가했습니다.`);
  }

  // Enrich metadata in background and notify playlist window
  const added = await call<TrackRecord[]>("add_files_to_library", { paths }).catch(() => []);
  for (const rec of added) {
    const qi = queue.findIndex((q) => q.path.toLowerCase() === rec.path.toLowerCase());
    if (qi >= 0) {
      queue[qi] = rec;
      if (currentTrack && currentTrack.path.toLowerCase() === rec.path.toLowerCase()) {
        currentTrack = rec;
      }
    }
  }
  await refreshLibrary();
  await persistSettings();
  render();
}

async function refreshLibrary() {
  try {
    const res = await call<{ tracks: TrackRecord[]; elapsed_ms: number; total_count: number }>("search_library", {
      query: searchQuery,
      filterMode: "all",
      sortBy: "title",
      limit: 300,
    });
    libraryTracks = res.tracks;
    libraryTotal = res.total_count;
  } catch {
    // ignore
  }
}

async function searchFreeLyricsOnline(track: TrackRecord): Promise<{ raw: string; format: "lrc" | "txt"; title: string } | null> {
  // Clean query from track title/artist (supports filenames like "가수 - 곡명")
  let title = (track.title || "").trim();
  let artist = track.artist && track.artist !== "알 수 없는 아티스트" ? track.artist.trim() : "";
  if (!artist && title.includes(" - ")) {
    const parts = title.split(" - ");
    artist = parts[0].trim();
    title = parts.slice(1).join(" - ").trim();
  }
  const q = [artist, title].filter(Boolean).join(" ").trim();
  if (!q) return null;

  const url = `https://lrclib.net/api/search?q=${encodeURIComponent(q)}`;
  const resp = await fetch(url, { headers: { Accept: "application/json" } });
  if (!resp.ok) throw new Error(`검색 서버 응답 오류 (${resp.status})`);
  const items = (await resp.json()) as any[];
  if (!Array.isArray(items) || items.length === 0) return null;

  // Prefer synced LRC lyrics matching closest duration
  const synced = items.filter((it) => typeof it.syncedLyrics === "string" && it.syncedLyrics.trim().length > 0);
  if (synced.length > 0) {
    synced.sort((a, b) => Math.abs((a.duration || 0) - track.duration_sec) - Math.abs((b.duration || 0) - track.duration_sec));
    return { raw: synced[0].syncedLyrics, format: "lrc", title: synced[0].trackName || title };
  }
  const plain = items.find((it) => typeof it.plainLyrics === "string" && it.plainLyrics.trim().length > 0);
  if (plain) {
    return { raw: plain.plainLyrics, format: "txt", title: plain.trackName || title };
  }
  return null;
}

async function runDetachedSimpleView(view: string) {
  let editMode = false;
  let searchingOnline = false;
  let lastRenderedLine = -2;
  let lastTrackPath: string | null = null;

  const applyUnifiedTheme = async () => {
    settings = await call<AppSettings>("get_settings");
    customSkins = await call<CustomPhotoSkin[]>("list_custom_skins").catch(() => []);
    applyThemeVars();
  };
  await applyUnifiedTheme();

  const renderView = () => {
    const app = document.getElementById("app")!;
    const cs = getActiveCustomSkin();
    if (view === "osd") {
      const line = currentLyricText() || (currentTrack ? `${currentTrack.title} — ${currentTrack.artist}` : "ONGI 바탕화면 가사");
      app.innerHTML = `<div class="osd-shell" data-tauri-drag-region><div style="font-size:18px;font-weight:700;">${line}</div></div>`;
      return;
    }

    const ai = currentLyricIndex();
    const srcBadge =
      lyricsDoc.source_path === "embedded:tag"
        ? "내장 가사"
        : lyricsDoc.format === "lrc"
        ? "LRC 싱크"
        : lyricsDoc.format === "txt"
        ? "TXT"
        : "";

    app.innerHTML = `
      <div class="app-shell ${cs ? "photo-skin-active" : ""}">
        <div class="frameless-bar" data-tauri-drag-region>
          <span data-tauri-drag-region style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
            LYRICS${currentTrack ? ` · ${currentTrack.title}` : ""}${srcBadge ? ` (${srcBadge})` : ""}
          </span>
          <div class="btn-group">
            <button id="det-find" class="win-mini-btn" title="무료 공개 DB(LRCLIB)에서 싱크 가사 찾기" ${searchingOnline ? "disabled" : ""}>${searchingOnline ? "검색중..." : "찾기"}</button>
            <button id="det-open" class="win-mini-btn" title="내 PC의 LRC/TXT 가사 파일 불러오기">열기</button>
            <button id="det-edit" class="win-mini-btn" title="가사 직접 입력/편집">${editMode ? "보기" : "편집"}</button>
            <button id="det-osd" class="win-mini-btn" title="바탕화면 가사">OSD</button>
            <button id="det-x" class="win-mini-btn close" title="가사 창 닫기">✕</button>
          </div>
        </div>

        ${
          editMode
            ? `<div style="flex:1; display:flex; flex-direction:column; padding:6px 8px; gap:6px; min-height:0;">
                 <textarea id="det-ta" style="flex:1; resize:none; line-height:1.5; font-size:12px;" placeholder="[00:00.00] 가사를 붙여넣거나 입력하세요...">${lyricsDoc.raw_text}</textarea>
                 <div style="display:flex; justify-content:flex-end; gap:6px;">
                   <button id="det-save-lrc" class="primary mini-icon-btn">LRC 저장</button>
                   <button id="det-save-txt" class="mini-icon-btn">TXT 저장</button>
                   <button id="det-edit-cancel" class="mini-icon-btn">취소</button>
                 </div>
               </div>`
            : `<div class="lyrics-scroll" id="det-scroll" style="padding:8px 12px;">
                 ${
                   lyricsDoc.lines.length > 0
                     ? lyricsDoc.lines
                         .map(
                           (l, i) =>
                             `<div class="lyric-line ${i === ai ? "active" : ""}" data-lsec="${l.time_sec ?? ""}">${l.text}</div>`
                         )
                         .join("")
                     : `<div style="color:var(--muted); font-size:12px; padding:16px 8px; line-height:1.6;">
                          가사가 없습니다.<br/>
                          상단 <b>찾기</b>(무료 싱크 가사) · <b>열기</b>(LRC/TXT) · <b>편집</b>으로 추가할 수 있습니다.
                        </div>`
                 }
               </div>
               ${
                 lyricsDoc.format === "lrc"
                   ? `<div class="status-bar" style="padding:2px 8px;">
                        <span>줄 클릭 시 해당 구간 이동</span>
                        <div class="btn-group">
                          <button id="det-sync-m" class="mini-icon-btn">-0.2초</button>
                          <button id="det-sync-p" class="mini-icon-btn">+0.2초</button>
                        </div>
                      </div>`
                   : ""
               }`
        }
      </div>
    `;

    // Auto-scroll active lyric line into view
    const activeEl = app.querySelector(".lyric-line.active");
    if (activeEl) activeEl.scrollIntoView({ block: "center", behavior: "smooth" });

    document.getElementById("det-x")?.addEventListener("click", () => call("toggle_detached_window", { kind: "lyrics" }));
    document.getElementById("det-osd")?.addEventListener("click", () => call("toggle_detached_window", { kind: "osd" }));
    document.getElementById("det-edit")?.addEventListener("click", () => {
      editMode = !editMode;
      renderView();
    });
    document.getElementById("det-edit-cancel")?.addEventListener("click", () => {
      editMode = false;
      renderView();
    });
    document.getElementById("det-save-lrc")?.addEventListener("click", async () => {
      if (!currentTrack) return;
      const raw = (document.getElementById("det-ta") as HTMLTextAreaElement)?.value || "";
      lyricsDoc = await call<LyricsDocument>("save_lyrics", { audioPath: currentTrack.path, rawText: raw, format: "lrc" });
      editMode = false;
      showToast("LRC 가사 저장 완료");
      renderView();
    });
    document.getElementById("det-save-txt")?.addEventListener("click", async () => {
      if (!currentTrack) return;
      const raw = (document.getElementById("det-ta") as HTMLTextAreaElement)?.value || "";
      lyricsDoc = await call<LyricsDocument>("save_lyrics", { audioPath: currentTrack.path, rawText: raw, format: "txt" });
      editMode = false;
      showToast("TXT 가사 저장 완료");
      renderView();
    });
    document.getElementById("det-open")?.addEventListener("click", async () => {
      if (!currentTrack) {
        showToast("먼저 곡을 재생해 주세요.");
        return;
      }
      const picked = await open({ filters: [{ name: "가사 파일", extensions: ["lrc", "txt"] }] });
      if (typeof picked === "string") {
        lyricsDoc = await call<LyricsDocument>("import_lyrics_file_cmd", {
          audioPath: currentTrack.path,
          lyricFilePath: picked,
        });
        showToast("가사 파일을 연결 및 저장했습니다.");
        renderView();
      }
    });
    document.getElementById("det-find")?.addEventListener("click", async () => {
      if (!currentTrack) {
        showToast("먼저 곡을 재생해 주세요.");
        return;
      }
      searchingOnline = true;
      renderView();
      try {
        const found = await searchFreeLyricsOnline(currentTrack);
        if (found) {
          lyricsDoc = await call<LyricsDocument>("save_lyrics", {
            audioPath: currentTrack.path,
            rawText: found.raw,
            format: found.format,
          });
          showToast(`싱크 가사 저장 완료: ${found.title}`);
        } else {
          showToast("일치하는 무료 공개 가사를 찾지 못했습니다.");
        }
      } catch (e) {
        showToast(`가사 검색 실패: ${String(e)}`);
      } finally {
        searchingOnline = false;
        renderView();
      }
    });
    document.getElementById("det-sync-m")?.addEventListener("click", async () => {
      if (!currentTrack || !lyricsDoc.raw_text) return;
      lyricsDoc.raw_text = await call<string>("shift_lyrics_sync", { rawText: lyricsDoc.raw_text, deltaMs: -200 });
      lyricsDoc = await call<LyricsDocument>("save_lyrics", { audioPath: currentTrack.path, rawText: lyricsDoc.raw_text, format: "lrc" });
      showToast("가사 싱크 -0.2초 조정");
      renderView();
    });
    document.getElementById("det-sync-p")?.addEventListener("click", async () => {
      if (!currentTrack || !lyricsDoc.raw_text) return;
      lyricsDoc.raw_text = await call<string>("shift_lyrics_sync", { rawText: lyricsDoc.raw_text, deltaMs: 200 });
      lyricsDoc = await call<LyricsDocument>("save_lyrics", { audioPath: currentTrack.path, rawText: lyricsDoc.raw_text, format: "lrc" });
      showToast("가사 싱크 +0.2초 조정");
      renderView();
    });
    app.querySelectorAll<HTMLElement>("[data-lsec]").forEach((el) => {
      el.addEventListener("click", async () => {
        const s = parseFloat(el.dataset.lsec || "");
        if (Number.isFinite(s)) await call("audio_seek", { sec: s });
      });
    });
  };

  listen<string>("ongi-sync", async () => {
    await applyUnifiedTheme();
    if (!editMode) renderView();
  });

  const autoSearchedPaths = new Set<string>();

  const poll = async () => {
    playback = await call<PlaybackState>("get_playback_state");
    let changed = false;
    if (playback.path && playback.path !== lastTrackPath) {
      lastTrackPath = playback.path;
      currentTrack = await call<TrackRecord>("get_track_info", { path: playback.path }).catch(() => null);
      lyricsDoc = await call<LyricsDocument>("load_lyrics", { audioPath: playback.path });
      lastRenderedLine = -2;
      changed = true;

      // Auto-fetch synced lyrics automatically if no local/embedded lyrics exist!
      if (
        view === "lyrics" &&
        lyricsDoc.format === "none" &&
        currentTrack &&
        !autoSearchedPaths.has(playback.path) &&
        !searchingOnline
      ) {
        autoSearchedPaths.add(playback.path);
        const targetTrack = currentTrack;
        searchingOnline = true;
        renderView();
        searchFreeLyricsOnline(targetTrack)
          .then(async (found) => {
            if (found && lastTrackPath === targetTrack.path) {
              lyricsDoc = await call<LyricsDocument>("save_lyrics", {
                audioPath: targetTrack.path,
                rawText: found.raw,
                format: found.format,
              });
            }
          })
          .catch(() => {})
          .finally(() => {
            searchingOnline = false;
            lastRenderedLine = -2;
            renderView();
          });
      }
    }
    const curLine = currentLyricIndex();
    if (view === "osd" || changed || (curLine !== lastRenderedLine && !editMode)) {
      lastRenderedLine = curLine;
      renderView();
    }
  };

  await poll();
  window.setInterval(poll, 350);
}

// ---------- Compact ALSong-style Main Render ----------
function render() {
  applyThemeVars();
  const app = document.getElementById("app")!;
  const skin = getActiveBuiltinSkin();
  const customSkin = getActiveCustomSkin();

  if (miniMode) {
    app.innerHTML = `
      <div class="mini-shell">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <div style="min-width:0; flex:1;">
            <div class="track-title">${currentTrack ? currentTrack.title : "ONGI 미니"}</div>
            <div class="track-sub">${currentTrack ? currentTrack.artist : "곡을 열어주세요"}</div>
          </div>
          <button id="btn-exit-mini" class="primary">복귀</button>
        </div>
        <div class="seek-row">
          <span id="lbl-pos">${formatTime(playback.position_sec)}</span>
          <input id="seek-slider" type="range" min="0" max="${Math.max(1, playback.duration_sec)}" step="0.1" value="${playback.position_sec}" />
          <span>${formatTime(playback.duration_sec)}</span>
        </div>
        <div class="controls-row">
          <div class="btn-group">
            <button id="btn-prev" class="icon-btn">⏮</button>
            <button id="btn-play-pause" class="primary play-btn">${playback.playing ? "⏸" : "▶"}</button>
            <button id="btn-stop" class="icon-btn">⏹</button>
            <button id="btn-next" class="icon-btn">⏭</button>
          </div>
          <div class="btn-group">
            <button id="btn-mute" class="icon-btn">${playback.muted ? "🔇" : "🔊"}</button>
            <input id="vol-slider" type="range" min="0" max="1" step="0.01" value="${playback.volume}" style="width:76px;" />
          </div>
        </div>
      </div>
    `;
    bindTransportEvents();
    document.getElementById("btn-exit-mini")?.addEventListener("click", async () => {
      miniMode = false;
      await call("set_mini_mode", { mini: false }).catch(() => {});
      render();
    });
    return;
  }

  const activePhotoForAmbient =
    customSkin && customSkin.photos.length > 0
      ? customSkin.photos[slideshowIndex % customSkin.photos.length]
      : null;

  const stageHtml = customSkin
    ? renderStudioDecoratedStageHTML(customSkin, {
        photoSrc: activePhotoForAmbient || "",
        trackTitle: currentTrack?.title,
        trackArtist: currentTrack?.artist,
        interactive: false,
        isPlaying: playback.playing,
        canvasId: "main-studio-fx-canvas",
      })
    : renderStageHTML({
        skin,
        customSkin,
        playback,
        track: currentTrack,
        coverUrl: currentCoverUrl,
        discAngleDeg,
        needleDragging,
        needlePreviewSec,
        reducedMotion: settings.custom.reduced_motion,
        lightweightMode: settings.lightweight_mode,
        slideshowIndex,
        freeEditMode,
        currentLyricText: currentLyricText(),
      });

  const wasSkinSelectFocused = document.activeElement?.id === "quick-skin-select";
  const expandCore = true;

  app.innerHTML = `
    <div class="app-shell ${skinOnlyMode ? "skin-only" : ""} ${customSkin ? "photo-skin-active" : ""}">
      ${
        activePhotoForAmbient
          ? `<div class="photo-ambient-bg" style="background-image:url('${activePhotoForAmbient}')"></div>`
          : ""
      }
      ${
        skinOnlyMode
          ? `<div class="skin-only-hud">
               <button id="hud-prefs">환경설정</button>
               <button id="hud-exit" class="primary">복귀 (F)</button>
             </div>`
          : ""
      }

      <header class="topbar" data-tauri-drag-region>
        <div class="menu-wrap">
          <button id="btn-menu" class="menu-btn">MENU ▾</button>
          ${
            menuOpen
              ? `<div class="menu-dropdown" id="menu-dropdown">
                   <div class="menu-group">
                     <button class="menu-group-btn"><span>파일(F)</span><span>›</span></button>
                     <div class="menu-submenu">
                       <button data-m="open">파일 열기...</button>
                       <button data-m="folder">폴더 등록...</button>
                       <div class="menu-sep"></div>
                       <button data-m="pl-load">재생목록 열기...</button>
                       <button data-m="pl-save">재생목록 저장...</button>
                       <div class="menu-sep"></div>
                       <button data-m="tray">트레이로 숨기기</button>
                       <button data-m="exit">끝내기</button>
                     </div>
                   </div>
                   <div class="menu-group">
                     <button class="menu-group-btn"><span>재생(P)</span><span>›</span></button>
                     <div class="menu-submenu">
                       <button data-m="play-toggle">재생 / 일시 정지 (Space)</button>
                       <button data-m="stop">정지</button>
                       <button data-m="prev">이전 곡 (P)</button>
                       <button data-m="next">다음 곡 (N)</button>
                       <div class="menu-sep"></div>
                       <button data-m="repeat">반복 모드 전환</button>
                       <button data-m="shuffle">셔플 전환</button>
                     </div>
                   </div>
                   <div class="menu-group">
                     <button class="menu-group-btn"><span>보기(V)</span><span>›</span></button>
                     <div class="menu-submenu">
                       <button data-m="toggle-pl">재생목록 보이기/닫기 (L)</button>
                       <button data-m="toggle-ly">가사 보이기/닫기</button>
                       <button data-m="osd">바탕화면 가사(OSD)</button>
                       <div class="menu-sep"></div>
                       <button data-m="skin-only">스킨만 보기 (F)</button>
                       <button data-m="mini">미니 모드 (Ctrl+M)</button>
                       <button data-m="prefs-skin">스킨 스튜디오 · 사진 스킨</button>
                     </div>
                   </div>
                   <div class="menu-group">
                     <button class="menu-group-btn"><span>도구(T)</span><span>›</span></button>
                     <div class="menu-submenu">
                       <button data-m="prefs-general">환경설정...</button>
                       <button data-m="prefs-sound">소리 효과 · 이퀄라이저</button>
                       <button data-m="prefs-playlist">중복 · 누락 파일 검사</button>
                     </div>
                   </div>
                   <div class="menu-group">
                     <button class="menu-group-btn"><span>도움말(H)</span><span>›</span></button>
                     <div class="menu-submenu">
                       <button data-m="prefs-help">상세 사용 설명서 (도움말)</button>
                       <button data-m="prefs-hotkey">단축키 안내</button>
                       <button data-m="prefs-assoc">지원 오디오 형식 · 파일 연결</button>
                       <div class="menu-sep"></div>
                       <button data-m="about">ONGI 정보 (v1.0.0)</button>
                     </div>
                   </div>
                 </div>`
              : ""
          }
        </div>

        <div class="skin-picker-wrap" style="position:relative; flex:1; min-width:0; max-width:220px;">
          <button id="quick-skin-select" class="quick-skin-select" style="width:100%; display:flex; align-items:center; justify-content:space-between; gap:4px; text-align:left; cursor:pointer;" title="클릭 후 ↑↓ 방향키나 마우스 휠로 스킨을 보면서 고르세요">
            <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${
              customSkin
                ? `★ ${customSkin.name}`
                : `${skin.code} ${skin.name}`
            }</span>
            <span style="opacity:0.75; flex-shrink:0;">▾</span>
          </button>
          ${
            skinMenuOpen
              ? `<div id="skin-picker-popup" style="position:absolute; top:30px; left:0; width:236px; max-height:310px; overflow-y:auto; background:var(--surface); color:var(--text); border:1px solid var(--border); border-radius:8px; box-shadow:0 12px 30px rgba(0,0,0,0.48); padding:4px; z-index:260;">
                   <div style="font-size:10px; color:var(--muted); padding:3px 6px; border-bottom:1px solid var(--border); margin-bottom:3px;">↑↓ 방향키 · 휠로 보면서 선택 (Enter 확정)</div>
                   <div style="font-size:10px; font-weight:700; color:var(--accent); padding:4px 6px 2px;">기본 스킨 6종</div>
                   ${BUILTIN_SKINS.filter((s) => s.category === "color" || s.category === "hardware")
                     .map((s) => {
                       const act = !settings.active_custom_skin_id && settings.skin_id === s.id;
                       return `<button data-pick-skin="builtin:${s.id}" class="${act ? "primary" : ""}" style="width:100%; text-align:left; padding:5px 8px; font-size:11.5px; border:none; border-radius:4px; display:block; margin-bottom:1px;">${s.code} ${s.name}</button>`;
                     })
                     .join("")}
                   <div style="font-size:10px; font-weight:700; color:var(--accent); padding:6px 6px 2px;">빈티지 오디오 기기 (10종)</div>
                   ${BUILTIN_SKINS.filter((s) => s.category === "vintage")
                     .map((s) => {
                       const act = !settings.active_custom_skin_id && settings.skin_id === s.id;
                       return `<button data-pick-skin="builtin:${s.id}" class="${act ? "primary" : ""}" style="width:100%; text-align:left; padding:5px 8px; font-size:11.5px; border:none; border-radius:4px; display:block; margin-bottom:1px;">${s.code} ${s.name}</button>`;
                     })
                     .join("")}
                   ${
                     customSkins.length > 0
                       ? `<div style="font-size:10px; font-weight:700; color:var(--accent); padding:6px 6px 2px;">내 사진 스킨</div>
                          ${customSkins
                            .map((cs) => {
                              const act = settings.active_custom_skin_id === cs.id;
                              return `<button data-pick-skin="custom:${cs.id}" class="${act ? "primary" : ""}" style="width:100%; text-align:left; padding:5px 8px; font-size:11.5px; border:none; border-radius:4px; display:block; margin-bottom:1px;">★ ${cs.name}</button>`;
                            })
                            .join("")}`
                       : ""
                   }
                 </div>`
              : ""
          }
        </div>

        <div class="btn-group">
          <button id="btn-open-prefs" class="icon-btn" title="환경설정 (독립 창)">⚙</button>
          <button id="btn-win-min" class="win-mini-btn" title="최소화">—</button>
          <button id="btn-win-close" class="win-mini-btn close" title="닫기">✕</button>
        </div>
      </header>

      <div class="player-stack">
        <section class="player-core ${expandCore ? "expand-full" : ""}">
          <div class="stage-visual" id="stage-visual">${stageHtml}</div>

          <div class="transport-card">
            <div class="track-meta-row">
              <div style="min-width:0; flex:1;">
                <div class="track-title">${currentTrack ? currentTrack.title : "음악 파일을 열거나 끌어다 놓으세요"}</div>
                <div class="track-sub">${
                  currentTrack
                    ? `${currentTrack.artist}${currentTrack.album ? ` · ${currentTrack.album}` : ""} · ${playback.codec_name || currentTrack.format} ${(playback.sample_rate / 1000).toFixed(1)}kHz`
                    : "MP3 · WAV · FLAC · 무료 로컬 플레이어"
                }</div>
              </div>
              <div class="playmode-icons">
                <button id="btn-mode-seq" class="mode-svg-btn ${!settings.shuffle && settings.repeat_mode === "off" ? "active" : ""}" title="순차 재생">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="8" x2="18" y2="8"/><polyline points="15 5 18 8 15 11"/><line x1="4" y1="16" x2="18" y2="16"/><polyline points="15 13 18 16 15 19"/></svg>
                </button>
                <button id="btn-repeat" class="mode-svg-btn ${settings.repeat_mode !== "off" ? "active" : ""}" title="${settings.repeat_mode === "one" ? "1곡 반복" : settings.repeat_mode === "all" ? "전체 반복" : "반복 재생"}">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 2 21 6 17 10"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 22 3 18 7 14"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>${settings.repeat_mode === "one" ? `<text x="12" y="15" text-anchor="middle" font-size="9" fill="currentColor" stroke="none" font-weight="700">1</text>` : ""}</svg>
                </button>
                <button id="btn-shuffle" class="mode-svg-btn ${settings.shuffle ? "active" : ""}" title="무작위 재생">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg>
                </button>
                <button id="btn-open-quick" class="mode-svg-btn" title="파일 열기">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 5 5 14 19 14"/><line x1="5" y1="19" x2="19" y2="19"/></svg>
                </button>
              </div>
            </div>

            <div class="seek-row">
              <span id="lbl-pos">${formatTime(playback.position_sec)}</span>
              <input id="seek-slider" type="range" min="0" max="${Math.max(1, playback.duration_sec)}" step="0.1" value="${playback.position_sec}" ${playback.seekable ? "" : "disabled"} />
              <span>${formatTime(playback.duration_sec)}</span>
            </div>

            <div class="controls-row">
              <div class="btn-group">
                <button id="btn-prev" class="icon-btn" title="이전 곡">⏮</button>
                <button id="btn-play-pause" class="primary play-btn" title="재생/일시정지 (Space)">${playback.playing ? "⏸" : "▶"}</button>
                <button id="btn-stop" class="icon-btn" title="정지">⏹</button>
                <button id="btn-next" class="icon-btn" title="다음 곡">⏭</button>
              </div>
              <div class="btn-group">
                <button id="btn-mute" class="icon-btn" title="음소거">${playback.muted ? "🔇" : "🔊"}</button>
                <input id="vol-slider" type="range" min="0" max="1" step="0.01" value="${playback.volume}" style="width:76px;" />
                <button id="btn-toggle-pl" class="icon-btn" title="재생목록 창 열기/닫기 (L)">≡</button>
                <button id="btn-toggle-ly" class="icon-btn" title="가사 창 열기/닫기">T</button>
              </div>
            </div>
          </div>
        </section>
      </div>

      <footer class="status-bar">
        <span>${playback.output_device}</span>
        <span>${playback.eq_enabled ? "EQ ON" : "원본 출력"}</span>
      </footer>
    </div>
  `;

  bindEvents();
  const mainFxCanvas = document.getElementById("main-studio-fx-canvas") as HTMLCanvasElement | null;
  if (customSkin && mainFxCanvas) {
    startStudioEffectsLoop(mainFxCanvas, customSkin, () => ({
      bass: playback.bass_level || 0,
      level: Math.max(playback.vu_left || 0, playback.vu_right || 0),
      playing: playback.playing,
    }));
  } else {
    stopStudioEffectsLoop(mainFxCanvas);
  }
  if (wasSkinSelectFocused) {
    document.getElementById("quick-skin-select")?.focus();
  }
}

function bindTransportEvents() {
  document.getElementById("btn-play-pause")?.addEventListener("click", async () => {
    if (!currentTrack && queue.length > 0) {
      await playTrackAt(0, 0, true);
      return;
    }
    playback = await call<PlaybackState>(playback.playing ? "audio_pause" : "audio_play");
    render();
  });
  document.getElementById("btn-stop")?.addEventListener("click", async () => {
    playback = await call<PlaybackState>("audio_stop");
    render();
  });
  document.getElementById("btn-prev")?.addEventListener("click", () => playPrev());
  document.getElementById("btn-next")?.addEventListener("click", () => playNext(true));
  const sl = document.getElementById("seek-slider") as HTMLInputElement | null;
  sl?.addEventListener("change", async () => {
    playback = await call<PlaybackState>("audio_seek", { sec: parseFloat(sl.value) });
    render();
  });
  const vl = document.getElementById("vol-slider") as HTMLInputElement | null;
  vl?.addEventListener("input", async () => {
    playback = await call<PlaybackState>("audio_set_volume", { volume: parseFloat(vl.value) });
  });
  document.getElementById("btn-mute")?.addEventListener("click", async () => {
    playback = await call<PlaybackState>("audio_set_muted", { muted: !playback.muted });
    render();
  });
  document.getElementById("btn-mode-seq")?.addEventListener("click", () => {
    settings.shuffle = false;
    settings.repeat_mode = "off";
    showToast("순차 재생 모드");
    persistSettings();
    render();
  });
  document.getElementById("btn-shuffle")?.addEventListener("click", () => {
    settings.shuffle = !settings.shuffle;
    showToast(settings.shuffle ? "무작위 재생 켜짐" : "무작위 재생 꺼짐");
    persistSettings();
    render();
  });
  document.getElementById("btn-repeat")?.addEventListener("click", () => {
    settings.repeat_mode = settings.repeat_mode === "off" ? "all" : settings.repeat_mode === "all" ? "one" : "off";
    showToast(settings.repeat_mode === "one" ? "1곡 반복" : settings.repeat_mode === "all" ? "전체 반복" : "반복 끔");
    persistSettings();
    render();
  });
}

function bindEvents() {
  bindTransportEvents();

  // Tonearm needle drag
  const handle = document.getElementById("tonearm-handle");
  if (handle && handle.dataset.seekable === "1") {
    handle.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      needleDragging = true;
      const sx = e.clientX;
      const sr = playback.duration_sec > 0 ? playback.position_sec / playback.duration_sec : 0;
      needlePreviewSec = playback.position_sec;
      const onMove = (ev: PointerEvent) => {
        if (!needleDragging) return;
        const nr = Math.max(0, Math.min(1, sr + (sx - ev.clientX) / 110));
        needlePreviewSec = nr * playback.duration_sec;
        const pv = document.getElementById("tonearm-pivot");
        if (pv) {
          pv.classList.add("dragging");
          pv.style.transform = `rotate(${(44 + nr * 21).toFixed(1)}deg)`;
        }
      };
      const onUp = async () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        if (needleDragging && needlePreviewSec !== null) {
          const t = needlePreviewSec;
          needleDragging = false;
          needlePreviewSec = null;
          playback = await call<PlaybackState>("audio_seek", { sec: t });
          render();
        }
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    });
  }

  // MENU dropdown
  document.getElementById("btn-menu")?.addEventListener("click", (e) => {
    e.stopPropagation();
    menuOpen = !menuOpen;
    render();
  });
  document.querySelectorAll<HTMLElement>("[data-m]").forEach((b) => {
    b.addEventListener("click", async () => {
      menuOpen = false;
      const act = b.dataset.m;
      if (act === "open") {
        const picked = await open({
          multiple: true,
          filters: [{ name: "음악 및 ZIP 압축 파일", extensions: ["mp3", "wav", "flac", "m4a", "aac", "ogg", "aiff", "zip"] }],
        });
        if (picked) await openFilesAndPlay(Array.isArray(picked) ? picked : [picked], true);
      } else if (act === "folder") {
        const dir = await open({ directory: true, multiple: false });
        if (typeof dir === "string") {
          await call("scan_folder", { folder: dir });
          await openFilesAndPlay([dir], queue.length === 0);
        }
      } else if (act === "pl-load") {
        const src = await open({ filters: [{ name: "M3U Playlist", extensions: ["m3u8", "m3u"] }] });
        if (typeof src === "string") {
          const paths = await call<string[]>("load_playlist_file", { sourcePath: src });
          await openFilesAndPlay(paths, true);
        }
      } else if (act === "pl-save") {
        const target = await save({ filters: [{ name: "M3U Playlist", extensions: ["m3u8", "m3u"] }] });
        if (target) {
          await call("save_playlist_file", { targetPath: target, trackPaths: queue.map((q) => q.path) });
          showToast("재생목록 저장 완료");
        }
      } else if (act === "play-toggle") {
        playback = await call<PlaybackState>(playback.playing ? "audio_pause" : "audio_play");
      } else if (act === "stop") {
        playback = await call<PlaybackState>("audio_stop");
      } else if (act === "prev") {
        await playPrev();
      } else if (act === "next") {
        await playNext(true);
      } else if (act === "repeat") {
        settings.repeat_mode = settings.repeat_mode === "off" ? "all" : settings.repeat_mode === "all" ? "one" : "off";
        persistSettings();
      } else if (act === "shuffle") {
        settings.shuffle = !settings.shuffle;
        persistSettings();
      } else if (act === "toggle-pl") {
        await call("toggle_detached_window", { kind: "playlist" });
      } else if (act === "toggle-ly") {
        await call("toggle_detached_window", { kind: "lyrics" });
      } else if (act === "osd") {
        await call("toggle_detached_window", { kind: "osd" });
      } else if (act === "skin-only") {
        skinOnlyMode = !skinOnlyMode;
      } else if (act === "prefs-skin") {
        await call("open_settings_window", { tab: "skin" });
      } else if (act === "prefs-sound") {
        await call("open_settings_window", { tab: "sound" });
      } else if (act === "prefs-general") {
        await call("open_settings_window", { tab: "general" });
      } else if (act === "prefs-playlist") {
        await call("open_settings_window", { tab: "playlist" });
      } else if (act === "prefs-hotkey") {
        await call("open_settings_window", { tab: "hotkey" });
      } else if (act === "prefs-assoc") {
        await call("open_settings_window", { tab: "assoc" });
      } else if (act === "prefs-help" || act === "about") {
        await call("open_settings_window", { tab: "help" });
      } else if (act === "mini") {
        miniMode = true;
        await call("set_mini_mode", { mini: true }).catch(() => {});
      } else if (act === "tray") {
        await call("window_action", { action: "hide_to_tray" });
      } else if (act === "exit") {
        await persistSettings();
        await call("window_action", { action: "exit" });
      }
      render();
    });
  });

  // Custom live-preview skin picker: click once, then ↑/↓ arrows or mouse wheel flip ALL skins continuously!
  const qSel = document.getElementById("quick-skin-select") as HTMLButtonElement | null;
  const allSkinValues = (): string[] => [
    ...BUILTIN_SKINS.map((s) => `builtin:${s.id}`),
    ...customSkins.map((cs) => `custom:${cs.id}`),
  ];
  const currentSkinValue = (): string =>
    settings.active_custom_skin_id ? `custom:${settings.active_custom_skin_id}` : `builtin:${settings.skin_id}`;

  const applySkinSelectValue = (v: string, refocus: boolean) => {
    if (v.startsWith("builtin:")) {
      settings.skin_id = v.slice(8);
      settings.active_custom_skin_id = null;
    } else if (v.startsWith("custom:")) {
      settings.active_custom_skin_id = v.slice(7);
    }
    if (skinPersistTimer) window.clearTimeout(skinPersistTimer);
    skinPersistTimer = window.setTimeout(() => {
      persistSettings();
    }, 220);
    render();
    if (refocus) {
      document.getElementById("quick-skin-select")?.focus();
      document.querySelector("#skin-picker-popup button.primary")?.scrollIntoView({ block: "nearest" });
    }
  };

  qSel?.addEventListener("click", (e) => {
    e.stopPropagation();
    menuOpen = false;
    skinMenuOpen = !skinMenuOpen;
    render();
    document.getElementById("quick-skin-select")?.focus();
    if (skinMenuOpen) {
      document.querySelector("#skin-picker-popup button.primary")?.scrollIntoView({ block: "nearest" });
    }
  });
  document.querySelectorAll<HTMLElement>("[data-pick-skin]").forEach((b) => {
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      skinMenuOpen = false;
      applySkinSelectValue(b.dataset.pickSkin!, true);
    });
  });
  qSel?.addEventListener("keydown", (e) => {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      e.stopPropagation();
      const vals = allSkinValues();
      if (vals.length === 0) return;
      const curIdx = Math.max(0, vals.indexOf(currentSkinValue()));
      const nextIdx =
        e.key === "ArrowDown"
          ? (curIdx + 1) % vals.length
          : (curIdx - 1 + vals.length) % vals.length;
      applySkinSelectValue(vals[nextIdx], true);
    } else if (e.key === "Enter" || e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      skinMenuOpen = false;
      render();
      document.getElementById("quick-skin-select")?.blur();
    }
  });
  qSel?.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const vals = allSkinValues();
      if (vals.length === 0) return;
      const curIdx = Math.max(0, vals.indexOf(currentSkinValue()));
      const nextIdx =
        e.deltaY > 0
          ? (curIdx + 1) % vals.length
          : (curIdx - 1 + vals.length) % vals.length;
      applySkinSelectValue(vals[nextIdx], true);
    },
    { passive: false }
  );

  // 스킨 내 물리 버튼·토글·라디오 Seek Bar 실제 조작 연결
  document.querySelectorAll<HTMLElement>("[data-skin-act]").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const act = btn.dataset.skinAct;
      if (act === "play") {
        playback = await call<PlaybackState>("audio_play");
      } else if (act === "pause") {
        playback = await call<PlaybackState>("audio_pause");
      } else if (act === "toggle") {
        playback = await call<PlaybackState>(playback.playing ? "audio_pause" : "audio_play");
      } else if (act === "stop") {
        playback = await call<PlaybackState>("audio_stop");
      } else if (act === "prev") {
        await playPrev();
        return;
      } else if (act === "next") {
        await playNext(true);
        return;
      } else if (act === "mute") {
        playback = await call<PlaybackState>("audio_set_muted", { muted: !playback.muted });
      } else if (act === "rpm33") {
        settings.speed = 1.0;
        playback = await call<PlaybackState>("audio_set_speed", { speed: 1.0 });
        showToast("33⅓ RPM (1.0x 정상 속도)");
        persistSettings();
      } else if (act === "rpm45") {
        settings.speed = 1.35;
        playback = await call<PlaybackState>("audio_set_speed", { speed: 1.35 });
        showToast("45 RPM (1.35x 고속 회전)");
        persistSettings();
      } else if (act === "eject") {
        const picked = await open({
          multiple: true,
          filters: [{ name: "음악 및 ZIP 압축 파일", extensions: ["mp3", "wav", "flac", "m4a", "aac", "ogg", "aiff", "zip"] }],
        });
        if (picked) await openFilesAndPlay(Array.isArray(picked) ? picked : [picked], true);
        return;
      } else if (act === "seek_radio" && playback.duration_sec > 0) {
        const rect = btn.getBoundingClientRect();
        const r = Math.max(0, Math.min(1, ((e as MouseEvent).clientX - rect.left) / Math.max(1, rect.width)));
        playback = await call<PlaybackState>("audio_seek", { sec: r * playback.duration_sec });
      }
      render();
    });
  });

  document.getElementById("btn-open-prefs")?.addEventListener("click", () => call("open_settings_window", { tab: "general" }));
  document.getElementById("hud-prefs")?.addEventListener("click", () => call("open_settings_window", { tab: "skin" }));
  document.getElementById("btn-win-min")?.addEventListener("click", () => call("window_action", { action: "minimize" }));
  document.getElementById("btn-win-close")?.addEventListener("click", async () => {
    await persistSettings();
    if (settings.close_to_tray) {
      await call("window_action", { action: "hide_to_tray" });
    } else {
      await call("window_action", { action: "exit" });
    }
  });
  document.getElementById("btn-skin-only")?.addEventListener("click", () => {
    skinOnlyMode = !skinOnlyMode;
    render();
  });
  document.getElementById("hud-exit")?.addEventListener("click", () => {
    skinOnlyMode = false;
    render();
  });
  document.getElementById("btn-open-quick")?.addEventListener("click", async () => {
    const picked = await open({
      multiple: true,
      filters: [{ name: "음악 및 ZIP 압축 파일", extensions: ["mp3", "wav", "flac", "m4a", "aac", "ogg", "aiff", "zip"] }],
    });
    if (picked) await openFilesAndPlay(Array.isArray(picked) ? picked : [picked], true);
  });

  // Independent ALSong-style Lyrics & Playlist windows!
  document.getElementById("btn-toggle-pl")?.addEventListener("click", () => {
    call("toggle_detached_window", { kind: "playlist" });
  });
  document.getElementById("btn-toggle-ly")?.addEventListener("click", () => {
    call("toggle_detached_window", { kind: "lyrics" });
  });
  document.getElementById("btn-ly-osd")?.addEventListener("click", () => call("toggle_detached_window", { kind: "osd" }));

  // Playlist / Library tabs & actions
  document.querySelectorAll<HTMLElement>("[data-ltab]").forEach((b) => {
    b.addEventListener("click", async () => {
      listTab = b.dataset.ltab as "queue" | "library";
      if (listTab === "library") await refreshLibrary();
      render();
    });
  });
  document.getElementById("btn-pl-add")?.addEventListener("click", async () => {
    const picked = await open({ multiple: true, filters: [{ name: "Audio", extensions: ["mp3", "wav", "flac", "m4a", "aac", "ogg", "aiff"] }] });
    if (picked) await openFilesAndPlay(Array.isArray(picked) ? picked : [picked], queue.length === 0);
  });
  document.getElementById("btn-pl-save")?.addEventListener("click", async () => {
    const target = await save({ filters: [{ name: "M3U Playlist", extensions: ["m3u8", "m3u"] }] });
    if (target) {
      await call("save_playlist_file", { targetPath: target, trackPaths: queue.map((q) => q.path) });
      showToast("재생목록 저장 완료");
    }
  });
  document.querySelectorAll<HTMLElement>("[data-qi]").forEach((el) => {
    el.addEventListener("dblclick", () => playTrackAt(Number(el.dataset.qi), 0, true));
  });
  document.querySelectorAll<HTMLElement>("[data-qup]").forEach((b) => {
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const i = Number(b.dataset.qup);
      if (i > 0) {
        [queue[i - 1], queue[i]] = [queue[i], queue[i - 1]];
        if (queueIndex === i) queueIndex = i - 1;
        else if (queueIndex === i - 1) queueIndex = i;
        persistSettings();
        render();
      }
    });
  });
  document.querySelectorAll<HTMLElement>("[data-qdn]").forEach((b) => {
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const i = Number(b.dataset.qdn);
      if (i + 1 < queue.length) {
        [queue[i + 1], queue[i]] = [queue[i], queue[i + 1]];
        if (queueIndex === i) queueIndex = i + 1;
        else if (queueIndex === i + 1) queueIndex = i;
        persistSettings();
        render();
      }
    });
  });
  document.querySelectorAll<HTMLElement>("[data-qdel]").forEach((b) => {
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const i = Number(b.dataset.qdel);
      queue.splice(i, 1);
      if (i < queueIndex) queueIndex--;
      else if (i === queueIndex) queueIndex = Math.min(queueIndex, queue.length - 1);
      persistSettings();
      render();
    });
  });

  const lSearch = document.getElementById("lib-search") as HTMLInputElement | null;
  lSearch?.addEventListener("input", async () => {
    searchQuery = lSearch.value;
    await refreshLibrary();
    render();
    const el = document.getElementById("lib-search") as HTMLInputElement | null;
    if (el) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  });
  document.querySelectorAll<HTMLElement>("[data-li]").forEach((el) => {
    el.addEventListener("dblclick", async () => {
      const t = libraryTracks[Number(el.dataset.li)];
      if (!t) return;
      queue.push(t);
      await playTrackAt(queue.length - 1, 0, true);
    });
  });
  document.querySelectorAll<HTMLElement>("[data-ladd]").forEach((b) => {
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const t = libraryTracks[Number(b.dataset.ladd)];
      if (t) {
        queue.push(t);
        showToast(`대기열 추가: ${t.title}`);
        persistSettings();
        render();
      }
    });
  });
  document.querySelectorAll<HTMLElement>("[data-lsec]").forEach((el) => {
    el.addEventListener("click", async () => {
      const s = parseFloat(el.dataset.lsec || "");
      if (Number.isFinite(s)) {
        playback = await call<PlaybackState>("audio_seek", { sec: s });
        render();
      }
    });
  });
}

let lastAnimFrame = performance.now();

function animationLoop(now: number) {
  requestAnimationFrame(animationLoop);
  if (isWindowHidden || settings?.custom?.reduced_motion || settings?.lightweight_mode || settings?.animation_fps === 0) return;
  const minInterval = settings?.animation_fps === 30 ? 33 : 16;
  if (now - lastAnimFrame < minInterval) return;
  lastAnimFrame = now;

  if (playback.playing) discVelocity = Math.min(2.4, discVelocity + 0.14);
  else {
    discVelocity *= 0.91;
    if (discVelocity < 0.02) discVelocity = 0;
  }
  if (discVelocity > 0) {
    const speedFactor = playback.speed || 1.0;
    discAngleDeg = (discAngleDeg + discVelocity * speedFactor) % 360;
    const disc = document.getElementById("vinyl-disc");
    if (disc) disc.style.transform = `rotate(${discAngleDeg.toFixed(1)}deg)`;
    const crL = document.getElementById("cassette-reel-l");
    const crR = document.getElementById("cassette-reel-r");
    if (crL) crL.style.transform = `rotate(${(discAngleDeg * 1.4).toFixed(1)}deg)`;
    if (crR) crR.style.transform = `rotate(${(discAngleDeg * 1.4).toFixed(1)}deg)`;
    const orL = document.getElementById("openreel-l");
    const orR = document.getElementById("openreel-r");
    if (orL) orL.style.transform = `rotate(${(discAngleDeg * 0.9).toFixed(1)}deg)`;
    if (orR) orR.style.transform = `rotate(${(discAngleDeg * 0.9).toFixed(1)}deg)`;
  }

  // 실제 오디오 주파수(16밴드 Goertzel DFT) 연동 스킨 EQ + 피크 홀드
  const bands = playback.spectrum_bands && playback.spectrum_bands.length === 16 ? playback.spectrum_bands : Array(16).fill(0);
  const skinEqBars = document.querySelectorAll<HTMLElement>(".skin-eq-bar");
  if (skinEqBars.length > 0) {
    skinEqBars.forEach((bar) => {
      const idx = Number(bar.dataset.band || 0);
      const bVal = playback.playing ? bands[idx % 16] : 0;
      const pct = Math.max(6, Math.min(98, Math.round(6 + bVal * 92)));
      bar.style.height = `${pct}%`;
      if (pct >= eqPeakHold[idx % 28]) eqPeakHold[idx % 28] = pct;
      else eqPeakHold[idx % 28] = Math.max(6, eqPeakHold[idx % 28] - 1.4);
    });
    document.querySelectorAll<HTMLElement>(".skin-eq-peak").forEach((pk) => {
      const idx = Number(pk.dataset.peak || 0);
      pk.style.bottom = `${Math.round(eqPeakHold[idx % 28])}%`;
    });
  }

  // 03번 카세트 데크 가로형 PEAK LEVEL EQ + 피크 홀드
  const eqHL = document.getElementById("eq-horiz-l");
  const eqHR = document.getElementById("eq-horiz-r");
  if (eqHL && eqHR) {
    const lPct = playback.playing ? Math.max(6, Math.min(98, Math.round(playback.vu_left * 135))) : 4;
    const rPct = playback.playing ? Math.max(6, Math.min(98, Math.round(playback.vu_right * 135))) : 4;
    eqHL.style.width = `${lPct}%`;
    eqHR.style.width = `${rPct}%`;
    eqHorizPeakL = lPct >= eqHorizPeakL ? lPct : Math.max(4, eqHorizPeakL - 1.2);
    eqHorizPeakR = rPct >= eqHorizPeakR ? rPct : Math.max(4, eqHorizPeakR - 1.2);
    const pL = document.getElementById("eq-horiz-peak-l");
    const pR = document.getElementById("eq-horiz-peak-r");
    if (pL) pL.style.left = `${Math.round(eqHorizPeakL)}%`;
    if (pR) pR.style.left = `${Math.round(eqHorizPeakR)}%`;
  }

  // 진공관 저음·볼륨 반응 발광 & 붐박스 스피커 저음 진동
  const bass = playback.playing ? playback.bass_level || 0 : 0;
  document.querySelectorAll<HTMLElement>(".tube-glow-part").forEach((tg) => {
    const op = playback.playing ? Math.min(1, 0.25 + bass * 0.65 + playback.volume * 0.22) : 0.1;
    tg.style.opacity = op.toFixed(2);
  });
  const woofer = document.getElementById("boombox-woofer");
  if (woofer) {
    woofer.style.transform = `scale(${(1 + bass * 0.06).toFixed(3)})`;
  }
  const tMood = document.getElementById("turtle-sky-mood");
  if (tMood) {
    tMood.style.opacity = (0.35 + bass * 0.65).toFixed(2);
  }

  // 기존 기본 스킨용 스펙트럼 바 (실제 16밴드 연동)
  const bars = document.querySelectorAll<HTMLElement>(".spectrum-bar");
  if (bars.length > 0) {
    bars.forEach((bar, i) => {
      const idx = i % 16;
      const targetH = playback.playing ? Math.max(4, Math.min(30, 4 + bands[idx] * 26)) : 3;
      spectrumHeights[idx] = spectrumHeights[idx] * 0.45 + targetH * 0.55;
      bar.style.height = `${Math.round(spectrumHeights[idx])}px`;
    });
  }

  const cs = getActiveCustomSkin();
  if (cs && cs.template_id === "photo-09-slideshow" && cs.photos.length > 1) {
    if (Date.now() - lastSlideshowTick > (cs.slideshow_interval_sec || 8) * 1000) {
      lastSlideshowTick = Date.now();
      slideshowIndex = (slideshowIndex + 1) % cs.photos.length;
      render();
    }
  }
}

async function pollPlaybackLoop() {
  if (!isTauri) return;
  try {
    const prevSec = Math.floor(playback.position_sec);
    playback = await call<PlaybackState>("get_playback_state");

    // Always keep Main Player 100% synced to the REAL audio engine's playback.path (fixes Shuffle + Gapless mismatch!)
    const pathChanged = Boolean(
      playback.path && (!currentTrack || currentTrack.path.toLowerCase() !== playback.path.toLowerCase())
    );
    if (playback.gapless_switched || pathChanged) {
      if (playback.gapless_switched) {
        await call("audio_ack_events");
      }
      if (playback.path) {
        const matchIdx = queue.findIndex((q) => q.path.toLowerCase() === playback.path!.toLowerCase());
        if (matchIdx >= 0) {
          queueIndex = matchIdx;
          currentTrack = queue[matchIdx];
        } else {
          currentTrack = await call<TrackRecord>("get_track_info", { path: playback.path }).catch(() => currentTrack);
        }
        if (currentTrack) {
          if (settings.show_title_in_taskbar && isTauri) {
            getCurrentWebviewWindow()
              .setTitle(`${currentTrack.title} - ${currentTrack.artist} | ONGI Music Player`)
              .catch(() => {});
          }
          maybeApplyAutoSkinForTrack(currentTrack);
          currentCoverUrl = await call<string | null>("get_album_cover", { path: currentTrack.path }).catch(() => null);
          lyricsDoc = await call<LyricsDocument>("load_lyrics", { audioPath: currentTrack.path }).catch(() => lyricsDoc);
          const nextIdx = computeNextIndex(false);
          call("preload_next_track", { path: nextIdx >= 0 ? queue[nextIdx].path : null }).catch(() => {});
          persistSettings();
          render();
        }
      }
    } else if (playback.track_ended) {
      await call("audio_ack_events");
      await playNext(false);
      return;
    }

    if (!needleDragging) {
      const sl = document.getElementById("seek-slider") as HTMLInputElement | null;
      if (sl) sl.value = String(playback.position_sec);
      const pl = document.getElementById("lbl-pos");
      if (pl) pl.textContent = formatTime(playback.position_sec);
      const slt = document.getElementById("sig-live-time");
      if (slt) slt.textContent = `${formatTime(playback.position_sec)} / ${formatTime(playback.duration_sec)}`;
      const slp = document.getElementById("sig-live-pos");
      if (slp) slp.textContent = formatTime(playback.position_sec);
      const sld = document.getElementById("sig-live-dur");
      if (sld) sld.textContent = `/ ${formatTime(playback.duration_sec)}`;
      const tc = document.getElementById("tape-counter");
      if (tc) tc.textContent = Math.floor(playback.position_sec).toString().padStart(4, "0");
      const rsn = document.getElementById("radio-seek-needle");
      if (rsn && playback.duration_sec > 0) {
        rsn.style.left = `${(Math.min(1, playback.position_sec / playback.duration_sec) * 96).toFixed(1)}%`;
      }
      const svp = document.getElementById("skin-vol-pct");
      if (svp) svp.textContent = `${Math.round((playback.muted ? 0 : playback.volume) * 100)}%`;
      const pv = document.getElementById("tonearm-pivot");
      if (pv) {
        const deg =
          playback.playing || playback.paused
            ? 26 + (playback.duration_sec > 0 ? Math.min(1, playback.position_sec / playback.duration_sec) * 20 : 0)
            : 2;
        pv.style.transform = `rotate(${deg.toFixed(1)}deg)`;
      }
    }
    const vuL = document.getElementById("vu-needle-l");
    const vuR = document.getElementById("vu-needle-r");
    if (vuL) vuL.style.transform = `rotate(${(-42 + Math.min(1, playback.vu_left * 1.4) * 84).toFixed(1)}deg)`;
    if (vuR) vuR.style.transform = `rotate(${(-42 + Math.min(1, playback.vu_right * 1.4) * 84).toFixed(1)}deg)`;

    if (showLyricsPanel && Math.floor(playback.position_sec) !== prevSec) render();
  } catch {
    // ignore
  }
}

async function boot() {
  const winLabel = isTauri ? getCurrentWebviewWindow().label : "main";
  if (winLabel === "settings") {
    const initTab = (window as any).__ONGI_INIT_TAB__ || "general";
    await runSettingsWindow(initTab);
    return;
  }
  if (winLabel === "playlist") {
    await runPlaylistWindow();
    return;
  }
  if (winLabel === "lyrics" || winLabel === "osd") {
    await runDetachedSimpleView(winLabel);
    return;
  }

  settings = await call<AppSettings>("get_settings");
  customSkins = await call<CustomPhotoSkin[]>("list_custom_skins").catch(() => []);
  autoSkinConfig = await call<AutoSkinConfig>("get_auto_skin_config_cmd").catch(() => autoSkinConfig);
  await refreshLibrary();

  const launchArgs = await call<string[]>("get_launch_args").catch(() => []);
  if (launchArgs.length > 0) {
    await openFilesAndPlay(launchArgs, true);
  } else if (settings.last_queue.length > 0) {
    const restored = await call<TrackRecord[]>("add_files_to_library", { paths: settings.last_queue }).catch(() => []);
    queue = restored;
    if (queue.length > 0) {
      const idx = Math.max(0, Math.min(queue.length - 1, settings.last_queue_index));
      const startPos = settings.remember_position ? settings.last_position_sec : 0;
      await playTrackAt(idx, startPos, settings.auto_resume_play);
    }
  }

  // Live sync from independent Settings / Playlist windows!
  listen<string>("ongi-sync", async () => {
    settings = await call<AppSettings>("get_settings");
    customSkins = await call<CustomPhotoSkin[]>("list_custom_skins").catch(() => customSkins);
    autoSkinConfig = await call<AutoSkinConfig>("get_auto_skin_config_cmd").catch(() => autoSkinConfig);
    if (settings.active_custom_skin_id && !customSkins.some((s) => s.id === settings.active_custom_skin_id)) {
      settings.active_custom_skin_id = null;
    }
    if (settings.last_queue.length === 0) {
      queue = [];
      queueIndex = -1;
    } else {
      queue = await call<TrackRecord[]>("add_files_to_library", { paths: settings.last_queue }).catch(() => queue);
      queueIndex = Math.max(0, Math.min(queue.length - 1, settings.last_queue_index));
    }
    playback = await call<PlaybackState>("get_playback_state").catch(() => playback);
    if (playback.path && (!currentTrack || currentTrack.path !== playback.path)) {
      currentTrack = await call<TrackRecord>("get_track_info", { path: playback.path }).catch(() => currentTrack);
      currentCoverUrl = await call<string | null>("get_album_cover", { path: playback.path }).catch(() => null);
      lyricsDoc = await call<LyricsDocument>("load_lyrics", { audioPath: playback.path }).catch(() => lyricsDoc);
      if (currentTrack && settings.show_title_in_taskbar && isTauri) {
        getCurrentWebviewWindow()
          .setTitle(`${currentTrack.title} - ${currentTrack.artist} | ONGI Music Player`)
          .catch(() => {});
      }
      const nextIdx = computeNextIndex(false);
      call("preload_next_track", { path: nextIdx >= 0 ? queue[nextIdx].path : null }).catch(() => {});
    }
    render();
  });

  // Reliable Tauri v2 native file/folder/zip drag-and-drop onto window
  listen<{ paths?: string[] }>("tauri://drag-drop", async (ev) => {
    const paths = ev.payload?.paths || [];
    if (paths.length > 0) {
      await openFilesAndPlay(paths, true);
    }
  });

  listen<string>("tray-command", async (ev) => {
    if (ev.payload === "next") await playNext(true);
    else render();
  });

  document.addEventListener("visibilitychange", () => {
    isWindowHidden = document.hidden;
  });

  window.addEventListener("click", () => {
    if (menuOpen || skinMenuOpen) {
      menuOpen = false;
      skinMenuOpen = false;
      render();
    }
  });

  window.addEventListener("keydown", async (e) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (e.key === "Escape") {
      if (needleDragging) {
        needleDragging = false;
        needlePreviewSec = null;
        render();
        return;
      }
      if (menuOpen) {
        menuOpen = false;
        render();
        return;
      }
    }
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (e.code === "Space") {
      e.preventDefault();
      playback = await call<PlaybackState>(playback.playing ? "audio_pause" : "audio_play");
      render();
    } else if (e.key === "ArrowRight") {
      playback = await call<PlaybackState>("audio_seek", { sec: playback.position_sec + (settings.seek_step_sec || 5) });
      render();
    } else if (e.key === "ArrowLeft") {
      playback = await call<PlaybackState>("audio_seek", { sec: Math.max(0, playback.position_sec - (settings.seek_step_sec || 5)) });
      render();
    } else if (e.key === "ArrowUp") {
      playback = await call<PlaybackState>("audio_set_volume", { volume: Math.min(1, playback.volume + 0.05) });
      render();
    } else if (e.key === "ArrowDown") {
      playback = await call<PlaybackState>("audio_set_volume", { volume: Math.max(0, playback.volume - 0.05) });
      render();
    } else if (e.key.toLowerCase() === "m" && !e.ctrlKey) {
      playback = await call<PlaybackState>("audio_set_muted", { muted: !playback.muted });
      render();
    } else if (e.key.toLowerCase() === "m" && e.ctrlKey) {
      miniMode = !miniMode;
      await call("set_mini_mode", { mini: miniMode }).catch(() => {});
      render();
    } else if (e.key.toLowerCase() === "n") {
      await playNext(true);
    } else if (e.key.toLowerCase() === "p") {
      await playPrev();
    } else if (e.key.toLowerCase() === "f" && !e.ctrlKey) {
      skinOnlyMode = !skinOnlyMode;
      render();
    } else if (e.key.toLowerCase() === "l" && !e.ctrlKey) {
      call("toggle_detached_window", { kind: "playlist" });
    }
  });

  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", async (e) => {
    e.preventDefault();
    const files = Array.from(e.dataTransfer?.files || []);
    const paths = files.map((f: any) => f.path).filter(Boolean);
    if (paths.length > 0) await openFilesAndPlay(paths, true);
  });

  // Unused import guard
  void defaultFreeWidgets;
  render();
  requestAnimationFrame(animationLoop);
  window.setInterval(pollPlaybackLoop, 220);
}

boot();
