import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open, save } from "@tauri-apps/plugin-dialog";
import { BUILTIN_SKINS } from "./skins";
import { computeCustomSkinPalette } from "./photoAnalyzer";
import { formatTime } from "./hardwareRenderer";
import { AppSettings, CustomPhotoSkin, PlaybackState, TrackRecord } from "./types";

function formatTotalDuration(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${m.toString().padStart(2, "0")}:${r.toString().padStart(2, "0")}`;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

export async function runPlaylistWindow() {
  let settings = await invoke<AppSettings>("get_settings");
  let customSkins = await invoke<CustomPhotoSkin[]>("list_custom_skins").catch(() => []);
  let playback = await invoke<PlaybackState>("get_playback_state");
  let queue: TrackRecord[] = [];
  let libraryTracks: TrackRecord[] = [];
  let libraryTotal = 0;
  let activeTab: "queue" | "library" | "recent" | "most" = "queue";
  let searchQuery = "";
  let selectedIdx = -1;

  const applyTheme = () => {
    const s = BUILTIN_SKINS.find((b) => b.id === settings.skin_id) || BUILTIN_SKINS[0];
    const cs = settings.active_custom_skin_id
      ? customSkins.find((c) => c.id === settings.active_custom_skin_id) || null
      : null;
    const root = document.documentElement;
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
      root.style.setProperty("--bg", s.bg);
      root.style.setProperty("--surface", s.surface);
      root.style.setProperty("--surface2", s.surface2);
      root.style.setProperty("--text", s.text);
      root.style.setProperty("--muted", s.muted);
      root.style.setProperty("--accent", settings.custom.accent_color || s.accent);
      root.style.setProperty("--border", s.border);
    }
  };

  const toast = (msg: string) => {
    document.getElementById("ongi-toast")?.remove();
    const el = document.createElement("div");
    el.id = "ongi-toast";
    el.className = "toast";
    el.textContent = msg;
    document.body.appendChild(el);
    window.setTimeout(() => el.remove(), 2000);
  };

  const loadQueueFromSettings = async () => {
    settings = await invoke<AppSettings>("get_settings");
    if (settings.last_queue.length === 0) {
      queue = [];
    } else {
      queue = await invoke<TrackRecord[]>("add_files_to_library", { paths: settings.last_queue }).catch(() => []);
    }
  };

  const refreshLibrary = async () => {
    const filterMode = activeTab === "recent" ? "recent" : "all";
    const sortBy = activeTab === "recent" ? "recent" : activeTab === "most" ? "play_count" : "title";
    const limit =
      activeTab === "recent" && settings.recent_limit_enabled
        ? settings.recent_limit_count || 100
        : activeTab === "most" && settings.most_limit_enabled
        ? settings.most_limit_count || 100
        : 2000;

    const res = await invoke<{ tracks: TrackRecord[]; elapsed_ms: number; total_count: number }>("search_library", {
      query: searchQuery,
      filterMode,
      sortBy,
      limit,
    }).catch(() => ({ tracks: [], elapsed_ms: 0, total_count: 0 }));

    let list = res.tracks;
    if (activeTab === "recent" && settings.recent_period_enabled) {
      const days =
        settings.recent_period_unit === "month"
          ? (settings.recent_period_value || 1) * 30
          : settings.recent_period_unit === "week"
          ? (settings.recent_period_value || 2) * 7
          : settings.recent_period_value || 7;
      const cutoff = Date.now() - days * 86400 * 1000;
      list = list.filter((t) => t.last_played && new Date(t.last_played).getTime() >= cutoff);
    } else if (activeTab === "most" && settings.most_min_plays_enabled) {
      const minPlays = settings.most_min_plays || 3;
      list = list.filter((t) => t.play_count >= minPlays);
    }
    libraryTracks = list;
    libraryTotal = res.total_count;
  };

  const persistQueue = async () => {
    settings.last_queue = queue.map((q) => q.path);
    if (settings.last_queue_index >= queue.length) {
      settings.last_queue_index = Math.max(0, queue.length - 1);
    }
    await invoke("save_app_settings", { newSettings: settings });
  };

  const render = () => {
    const prevListScroll = document.querySelector<HTMLElement>(".track-list")?.scrollTop ?? 0;
    applyTheme();
    const totalSec = queue.reduce((acc, t) => acc + (t.duration_sec || 0), 0);
    const filteredQueue = searchQuery.trim()
      ? queue
          .map((t, i) => ({ t, i }))
          .filter(
            ({ t }) =>
              t.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
              t.artist.toLowerCase().includes(searchQuery.toLowerCase())
          )
      : queue.map((t, i) => ({ t, i }));

    const hasPhotoSkin = Boolean(
      settings.active_custom_skin_id && customSkins.some((c) => c.id === settings.active_custom_skin_id)
    );
    document.getElementById("app")!.innerHTML = `
      <div class="app-shell ${hasPhotoSkin ? "photo-skin-active" : ""}">
        <div class="frameless-bar" data-tauri-drag-region>
          <span data-tauri-drag-region>NOW PLAYING</span>
          <div class="btn-group">
            <button id="btn-clear-all" class="win-mini-btn" title="재생목록 전체 비우기 (원본 파일은 보존)">초기화</button>
            <button id="btn-pl-close-x" class="win-mini-btn close" title="재생목록 창 닫기">✕</button>
          </div>
        </div>
        <div class="dock-head" style="padding:4px 8px;">
          <div class="dock-tabs">
            <button class="dock-tab ${activeTab === "queue" ? "active" : ""}" data-ptab="queue">재생목록(${queue.length})</button>
            <button class="dock-tab ${activeTab === "library" ? "active" : ""}" data-ptab="library">보관함(${libraryTotal})</button>
            <button class="dock-tab ${activeTab === "recent" ? "active" : ""}" data-ptab="recent">최근</button>
            <button class="dock-tab ${activeTab === "most" ? "active" : ""}" data-ptab="most">많이들은곡</button>
          </div>
        </div>

        <div class="search-bar-box">
          <input id="pl-search" type="text" placeholder="곡명 · 가수 검색..." value="${searchQuery}" />
        </div>

        <div class="track-list" style="padding:3px 5px;">
          ${
            activeTab === "queue"
              ? filteredQueue.length === 0
                ? `<div style="padding:26px; text-align:center; color:var(--muted); font-size:12px;">재생목록이 비어 있습니다.<br/>하단 <b>+</b> 버튼으로 곡을 추가하거나 파일을 끌어다 놓으세요.</div>`
                : filteredQueue
                    .map(({ t, i }) => {
                      const isPlaying = playback.path === t.path;
                      const isSel = selectedIdx === i;
                      const fmt = (t.format || "MP3").slice(0, 4);
                      return `
                        <div class="track-item ${isPlaying ? "active" : ""}"
                             style="${isSel && !isPlaying ? "background:var(--surface2);" : ""}"
                             data-qi="${i}">
                          <span style="font-size:10.5px; color:var(--muted); text-align:right;">${isPlaying ? "▶" : i + 1}</span>
                          <div style="display:flex; align-items:center; gap:5px; min-width:0;">
                            <span class="badge" style="font-size:9px; padding:1px 4px; flex-shrink:0;">${fmt}</span>
                            <span class="track-item-title" style="font-size:11.5px;">${t.title}${t.artist && t.artist !== "알 수 없는 아티스트" ? ` - ${t.artist}` : ""}</span>
                          </div>
                          <span style="font-size:10.5px; color:var(--muted); font-variant-numeric:tabular-nums;">${formatTime(t.duration_sec)}</span>
                        </div>`;
                    })
                    .join("")
              : libraryTracks
                  .map(
                    (t, i) => `
                  <div class="track-item" data-li="${i}">
                    <span style="font-size:10.5px; color:var(--muted);">${i + 1}</span>
                    <div style="min-width:0;">
                      <div class="track-item-title" style="font-size:11.5px;">${t.title} - ${t.artist}</div>
                    </div>
                    <button class="mini-icon-btn" data-ladd="${i}">+추가</button>
                  </div>`
                  )
                  .join("")
          }
        </div>

        <footer class="status-bar" style="padding:5px 8px; gap:6px;">
          <span style="font-variant-numeric:tabular-nums; font-weight:600;">${formatTotalDuration(totalSec)}</span>
          <div class="btn-group">
            <button id="pl-add" class="mini-icon-btn primary" title="곡 추가">+</button>
            <button id="pl-rem" class="mini-icon-btn" title="선택 곡 제거 (원본 유지)">-</button>
            <button id="pl-up" class="mini-icon-btn" title="위로">▲</button>
            <button id="pl-dn" class="mini-icon-btn" title="아래로">▼</button>
            <button id="pl-clear" class="mini-icon-btn" title="목록 초기화">초기화</button>
            <button id="pl-save" class="mini-icon-btn" title="M3U 저장">저장</button>
            <button id="pl-load" class="mini-icon-btn" title="M3U 열기">열기</button>
          </div>
        </footer>
      </div>
    `;

    // Restore scroll position so clicking or track changes never jump back to top!
    const listEl = document.querySelector<HTMLElement>(".track-list");
    if (listEl && prevListScroll > 0) {
      listEl.scrollTop = prevListScroll;
    }

    document.querySelectorAll<HTMLElement>("[data-ptab]").forEach((b) => {
      b.addEventListener("click", async () => {
        activeTab = b.dataset.ptab as "queue" | "library" | "recent" | "most";
        if (activeTab !== "queue") await refreshLibrary();
        render();
      });
    });

    const sInput = document.getElementById("pl-search") as HTMLInputElement | null;
    sInput?.addEventListener("input", async () => {
      searchQuery = sInput.value;
      if (activeTab === "library") await refreshLibrary();
      render();
      const el = document.getElementById("pl-search") as HTMLInputElement | null;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    });

    const playQueueIndex = async (idx: number) => {
      const target = queue[idx];
      if (!target) return;
      selectedIdx = idx;
      settings.last_queue_index = idx;
      await persistQueue();
      playback = await invoke<PlaybackState>("open_and_play_track", {
        path: target.path,
        startPosSec: 0,
        autoplay: true,
      });
      await invoke("emit_sync_event", { kind: "track-changed" });
      render();
    };

    document.querySelectorAll<HTMLElement>("[data-qi]").forEach((el) => {
      const idx = Number(el.dataset.qi);
      el.addEventListener("click", () => {
        selectedIdx = idx;
        // Update highlight in-place WITHOUT calling render() so dblclick fires reliably & scroll stays put!
        document.querySelectorAll<HTMLElement>("[data-qi]").forEach((row) => {
          const ri = Number(row.dataset.qi);
          if (!row.classList.contains("active")) {
            row.style.background = ri === selectedIdx ? "var(--surface2)" : "";
          }
        });
      });
      el.addEventListener("dblclick", async () => {
        await playQueueIndex(idx);
      });
    });

    document.querySelectorAll<HTMLElement>("[data-li]").forEach((el) => {
      const li = Number(el.dataset.li);
      el.addEventListener("click", () => {
        document.querySelectorAll<HTMLElement>("[data-li]").forEach((row) => {
          row.style.background = Number(row.dataset.li) === li ? "var(--surface2)" : "";
        });
      });
      el.addEventListener("dblclick", async () => {
        const target = libraryTracks[li];
        if (!target) return;
        let qi = queue.findIndex((q) => q.path.toLowerCase() === target.path.toLowerCase());
        if (qi < 0) {
          queue.push(target);
          qi = queue.length - 1;
        }
        await playQueueIndex(qi);
      });
    });

    document.querySelectorAll<HTMLElement>("[data-ladd]").forEach((b) => {
      b.addEventListener("click", async (e) => {
        e.stopPropagation();
        const t = libraryTracks[Number(b.dataset.ladd)];
        if (t) {
          queue.push(t);
          await persistQueue();
          toast(`추가됨: ${t.title}`);
          render();
        }
      });
    });

    const doClearAll = async () => {
      queue = [];
      selectedIdx = -1;
      settings.last_queue = [];
      settings.last_queue_index = 0;
      await invoke("save_app_settings", { newSettings: settings });
      toast("재생목록을 초기화했습니다 (원본 파일 보존)");
      render();
    };

    document.getElementById("btn-clear-all")?.addEventListener("click", doClearAll);
    document.getElementById("pl-clear")?.addEventListener("click", doClearAll);
    document.getElementById("btn-pl-close-x")?.addEventListener("click", () =>
      invoke("toggle_detached_window", { kind: "playlist" })
    );

    document.getElementById("pl-add")?.addEventListener("click", async () => {
      const picked = await open({
        multiple: true,
        filters: [{ name: "음악 및 ZIP 압축 파일", extensions: ["mp3", "wav", "flac", "m4a", "aac", "ogg", "aiff", "zip"] }],
      });
      if (picked) {
        const inputs = Array.isArray(picked) ? picked : [picked];
        const expanded = await invoke<{ paths: string[]; start_index: number }>("expand_audio_paths", {
          inputs,
          autoLoadSiblings: settings.auto_load_sibling_tracks,
        }).catch(() => ({ paths: inputs, start_index: 0 }));
        const added = await invoke<TrackRecord[]>("add_files_to_library", { paths: expanded.paths }).catch(() => []);
        for (const rec of added) {
          if (!queue.some((q) => q.path.toLowerCase() === rec.path.toLowerCase())) {
            queue.push(rec);
          }
        }
        await persistQueue();
        toast(`${added.length}곡 추가됨`);
        render();
      }
    });

    document.getElementById("pl-rem")?.addEventListener("click", async () => {
      if (selectedIdx < 0 || selectedIdx >= queue.length) return;
      queue.splice(selectedIdx, 1);
      selectedIdx = Math.min(selectedIdx, queue.length - 1);
      await persistQueue();
      render();
    });

    document.getElementById("pl-up")?.addEventListener("click", async () => {
      if (selectedIdx > 0 && selectedIdx < queue.length) {
        [queue[selectedIdx - 1], queue[selectedIdx]] = [queue[selectedIdx], queue[selectedIdx - 1]];
        selectedIdx--;
        await persistQueue();
        render();
      }
    });

    document.getElementById("pl-dn")?.addEventListener("click", async () => {
      if (selectedIdx >= 0 && selectedIdx + 1 < queue.length) {
        [queue[selectedIdx + 1], queue[selectedIdx]] = [queue[selectedIdx], queue[selectedIdx + 1]];
        selectedIdx++;
        await persistQueue();
        render();
      }
    });

    document.getElementById("pl-save")?.addEventListener("click", async () => {
      const target = await save({ filters: [{ name: "M3U Playlist", extensions: ["m3u8", "m3u"] }] });
      if (target) {
        await invoke("save_playlist_file", { targetPath: target, trackPaths: queue.map((q) => q.path) });
        toast("재생목록 저장 완료");
      }
    });

    document.getElementById("pl-load")?.addEventListener("click", async () => {
      const src = await open({ filters: [{ name: "M3U Playlist", extensions: ["m3u8", "m3u"] }] });
      if (typeof src === "string") {
        const paths = await invoke<string[]>("load_playlist_file", { sourcePath: src });
        const added = await invoke<TrackRecord[]>("add_files_to_library", { paths }).catch(() => []);
        queue = added;
        await persistQueue();
        render();
      }
    });
  };

  await loadQueueFromSettings();
  await refreshLibrary();
  render();

  listen<string>("ongi-sync", async () => {
    customSkins = await invoke<CustomPhotoSkin[]>("list_custom_skins").catch(() => customSkins);
    await loadQueueFromSettings();
    playback = await invoke<PlaybackState>("get_playback_state");
    render();
  });

  listen<{ paths?: string[] }>("tauri://drag-drop", async (ev) => {
    const inputs = ev.payload?.paths || [];
    if (inputs.length > 0) {
      const expanded = await invoke<{ paths: string[]; start_index: number }>("expand_audio_paths", {
        inputs,
        autoLoadSiblings: settings.auto_load_sibling_tracks,
      }).catch(() => ({ paths: inputs, start_index: 0 }));
      const added = await invoke<TrackRecord[]>("add_files_to_library", { paths: expanded.paths }).catch(() => []);
      for (const rec of added) {
        if (!queue.some((q) => q.path.toLowerCase() === rec.path.toLowerCase())) {
          queue.push(rec);
        }
      }
      await persistQueue();
      render();
    }
  });

  window.setInterval(async () => {
    const cur = await invoke<PlaybackState>("get_playback_state").catch(() => playback);
    if (cur.path !== playback.path || cur.playing !== playback.playing) {
      playback = cur;
      render();
    }
  }, 500);
}
