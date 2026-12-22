import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open, save } from "@tauri-apps/plugin-dialog";
import { BUILTIN_SKINS } from "./skins";
import {
  bindStudioPanelEvents,
  cleanupStudioPreview,
  createBlankStudioDraft,
  createInitialStudioPanelState,
  renderStudioPanelHTML,
} from "./studioPanel";
import { ensureStudioSkinDefaults } from "./stickerCatalog";
import {
  AppSettings,
  AudioDeviceInfo,
  AutoSkinConfig,
  CustomPhotoSkin,
  CustomStickerAsset,
  FormatSupportRow,
  PlaybackState,
  StudioThemePreset,
} from "./types";

type PrefTab =
  | "general"
  | "title"
  | "playback"
  | "lyrics"
  | "hotkey"
  | "sound"
  | "skin"
  | "assoc"
  | "playlist"
  | "etc"
  | "help";

const NAV_ITEMS: { id: PrefTab; icon: string; label: string }[] = [
  { id: "general", icon: "⚙", label: "일반 설정" },
  { id: "title", icon: "🏷", label: "제목 형식" },
  { id: "playback", icon: "▶", label: "재생 설정" },
  { id: "lyrics", icon: "📝", label: "가사 설정" },
  { id: "hotkey", icon: "⌨", label: "핫키 설정" },
  { id: "sound", icon: "🎚", label: "소리 효과" },
  { id: "skin", icon: "🖼", label: "스킨 설정" },
  { id: "assoc", icon: "📁", label: "연결 파일" },
  { id: "playlist", icon: "📋", label: "목록 설정" },
  { id: "etc", icon: "🔧", label: "기타 설정" },
  { id: "help", icon: "❓", label: "도움말" },
];

const ASSOC_EXTENSIONS: { ext: string; desc: string }[] = [
  { ext: ".mp3", desc: "MPEG Audio Stream Layer-3" },
  { ext: ".wav", desc: "Microsoft Windows RIFF WAVE File" },
  { ext: ".flac", desc: "Free Lossless Audio Codec" },
  { ext: ".m4a", desc: "MPEG4 Audio Stream" },
  { ext: ".aac", desc: "Advanced Audio Coding File" },
  { ext: ".ogg", desc: "Vorbis Audio Codec" },
  { ext: ".opus", desc: "Opus Interactive Audio Codec" },
  { ext: ".wma", desc: "Windows Media Audio File" },
  { ext: ".aiff", desc: "Audio Interchange File Format" },
  { ext: ".alac", desc: "Apple Lossless Audio Codec" },
  { ext: ".m3u", desc: "M3U Playlist File" },
  { ext: ".m3u8", desc: "UTF-8 M3U Playlist File" },
  { ext: ".zip", desc: "Compressed Audio Archive (압축 음악)" },
];

export async function runSettingsWindow(initialTab: string) {
  let activeTab: PrefTab = (NAV_ITEMS.some((n) => n.id === initialTab) ? initialTab : "general") as PrefTab;
  let settings = await invoke<AppSettings>("get_settings");
  if (!Array.isArray(settings.associated_extensions)) settings.associated_extensions = [];
  if (typeof settings.assoc_notify !== "boolean") settings.assoc_notify = true;
  let assocDirty = false;
  let playback = await invoke<PlaybackState>("get_playback_state");
  let customSkins = await invoke<CustomPhotoSkin[]>("list_custom_skins").catch(() => []);
  let userPresets = await invoke<StudioThemePreset[]>("list_studio_presets_cmd").catch(() => []);
  let customStickers = await invoke<CustomStickerAsset[]>("list_custom_stickers_cmd").catch(() => []);
  let systemFonts = await invoke<string[]>("list_system_fonts_cmd").catch(() => []);
  let autoSkinConfig: AutoSkinConfig = await invoke<AutoSkinConfig>("get_auto_skin_config_cmd").catch(() => ({
    enabled: true,
    pinned_current: false,
    priority_order: ["track", "album", "artist", "playlist", "genre", "folder"],
    rules: [],
  }));
  let devices = await invoke<AudioDeviceInfo[]>("list_audio_devices").catch(() => []);
  let formatTable = await invoke<FormatSupportRow[]>("get_format_table").catch(() => []);
  let alwaysOnTop = false;
  let skinSubTab: "builtin" | "studio" | "autoskin" | "vault" = "builtin";
  let studioDraft: CustomPhotoSkin = ensureStudioSkinDefaults(
    customSkins.find((s) => s.id === settings.active_custom_skin_id) ||
      customSkins[0] ||
      createBlankStudioDraft()
  );
  const studioPanelState = createInitialStudioPanelState();
  let dupGroups: any[] = [];
  let missTracks: any[] = [];
  let benchText = "";

  const applyTheme = () => {
    const s = BUILTIN_SKINS.find((b) => b.id === settings.skin_id) || BUILTIN_SKINS[0];
    const root = document.documentElement;
    root.style.setProperty("--bg", s.bg);
    root.style.setProperty("--surface", s.surface);
    root.style.setProperty("--surface2", s.surface2);
    root.style.setProperty("--text", s.text);
    root.style.setProperty("--muted", s.muted);
    root.style.setProperty("--accent", settings.custom.accent_color || s.accent);
    root.style.setProperty("--border", s.border);
  };

  const saveAndSync = async () => {
    await invoke("save_app_settings", { newSettings: settings });
  };

  const toast = (msg: string) => {
    document.getElementById("ongi-toast")?.remove();
    const el = document.createElement("div");
    el.id = "ongi-toast";
    el.className = "toast";
    el.textContent = msg;
    document.body.appendChild(el);
    window.setTimeout(() => el.remove(), 2200);
  };

  listen<string>("settings-switch-tab", (ev) => {
    if (NAV_ITEMS.some((n) => n.id === ev.payload)) {
      activeTab = ev.payload as PrefTab;
      render();
    }
  });

  const renderPage = (): string => {
    if (activeTab === "general") {
      return `
        <div class="prefs-group">
          <div class="prefs-group-title">기본 설정</div>
          <div class="grid-2">
            <label><input type="checkbox" id="g-ontop" ${alwaysOnTop ? "checked" : ""} /> 항상 위에 보기</label>
            <label><input type="checkbox" id="g-autoresume" ${settings.auto_resume_play ? "checked" : ""} /> 실행 시 자동 재생</label>
            <label><input type="checkbox" id="g-tray" ${settings.close_to_tray ? "checked" : ""} /> 닫기 시 트레이로 숨기기</label>
            <label><input type="checkbox" id="g-taskbar" ${settings.show_title_in_taskbar ? "checked" : ""} /> 작업표시줄에 곡 제목 표시</label>
            <label><input type="checkbox" id="g-toast" ${settings.show_track_toast ? "checked" : ""} /> 곡 변경 시 정보 알림 보기</label>
            <label><input type="checkbox" id="g-reduced" ${settings.custom.reduced_motion ? "checked" : ""} /> 움직임 줄이기</label>
            <label><input type="checkbox" id="g-light" ${settings.lightweight_mode ? "checked" : ""} /> 저사양 경량 모드</label>
          </div>
          <label style="display:flex; align-items:center; justify-content:space-between;">
            <span>애니메이션 프레임:</span>
            <select id="g-fps">
              <option value="60" ${settings.animation_fps === 60 ? "selected" : ""}>60 FPS (부드러움)</option>
              <option value="30" ${settings.animation_fps === 30 ? "selected" : ""}>30 FPS (절전)</option>
              <option value="0" ${settings.animation_fps === 0 ? "selected" : ""}>정적 모드</option>
            </select>
          </label>
        </div>
        <div class="prefs-group">
          <div class="prefs-group-title">파일 열기 · 탐색기 더블 클릭으로 재생</div>
          <label><input type="radio" name="g-openmode" value="replace" ${settings.open_file_mode === "replace" ? "checked" : ""} /> 음악 파일을 새로 열고 재생 (기존 재생 목록 비우기)</label>
          <label><input type="radio" name="g-openmode" value="append" ${settings.open_file_mode !== "replace" ? "checked" : ""} /> 음악 파일을 재생 목록에 추가하고 재생 (기존 목록 유지)</label>
        </div>
      `;
    }
    if (activeTab === "title") {
      return `
        <div class="prefs-group">
          <div class="prefs-group-title">곡 제목 · 글꼴 표시</div>
          <label style="display:flex; justify-content:space-between; align-items:center;">
            <span>글자 크기 (${settings.custom.font_size}px)</span>
            <input type="range" id="t-fsize" min="11" max="17" value="${settings.custom.font_size}" />
          </label>
          <label style="display:flex; justify-content:space-between; align-items:center;">
            <span>창 투명도 (${Math.round(settings.custom.opacity * 100)}%)</span>
            <input type="range" id="t-opac" min="0.7" max="1" step="0.05" value="${settings.custom.opacity}" />
          </label>
          <label style="display:flex; justify-content:space-between; align-items:center;">
            <span>강조 색상</span>
            <input type="color" id="t-accent" value="${settings.custom.accent_color || "#d97745"}" />
          </label>
        </div>
      `;
    }
    if (activeTab === "playback") {
      return `
        <div class="prefs-group">
          <div class="prefs-group-title">일반 재생 설정</div>
          <label style="display:flex; justify-content:space-between; align-items:center;">
            <span>재생 중 앞으로/뒤로 가기 시간 단위 (초)</span>
            <input type="number" id="p-seekstep" min="1" max="60" value="${settings.seek_step_sec || 5}" style="width:72px;" />
          </label>
          <label><input type="checkbox" id="p-remember" ${settings.remember_position ? "checked" : ""} /> 종료 시 재생 중 파일의 재생 위치 기억하기</label>
          <label style="display:flex; justify-content:space-between; align-items:center;">
            <span>반복 모드</span>
            <select id="p-repeat">
              <option value="off" ${settings.repeat_mode === "off" ? "selected" : ""}>반복 안 함</option>
              <option value="all" ${settings.repeat_mode === "all" ? "selected" : ""}>전체 곡 반복</option>
              <option value="one" ${settings.repeat_mode === "one" ? "selected" : ""}>현재 곡 반복</option>
            </select>
          </label>
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <label><input type="checkbox" id="p-shuffle" ${settings.shuffle ? "checked" : ""} /> 셔플 재생 사용</label>
            <label>속도 <select id="p-speed">
              ${[0.5, 0.75, 1.0, 1.25, 1.5, 2.0]
                .map((sp) => `<option value="${sp}" ${Math.abs(settings.speed - sp) < 0.01 ? "selected" : ""}>${sp}x</option>`)
                .join("")}
            </select></label>
          </div>
        </div>
        <div class="prefs-group">
          <div class="prefs-group-title">Now Playing · 폴더 및 압축 파일 설정</div>
          <label><input type="checkbox" id="p-subfolders" ${settings.include_subfolders ? "checked" : ""} /> 폴더 추가 시 하위 폴더 포함</label>
          <label><input type="checkbox" id="p-archives" ${settings.support_archives ? "checked" : ""} /> 압축 파일 지원하기 (.zip 내 음악 자동 재생·추가)</label>
          <label><input type="checkbox" id="p-siblings" ${settings.auto_load_sibling_tracks ? "checked" : ""} /> 노래 파일 열기 시 같은 폴더의 모든 음악 파일 자동 추가</label>
        </div>
      `;
    }
    if (activeTab === "lyrics") {
      return `
        <div class="prefs-group">
          <div class="prefs-group-title">로컬 가사 · 바탕화면 가사(OSD)</div>
          <div style="font-size:11.5px; color:var(--muted);">음원과 같은 폴더의 <b>.lrc</b> 및 <b>.txt</b> 파일을 자동으로 불러옵니다. (외부 인터넷 수집 기본 꺼짐)</div>
          <div class="btn-group">
            <button id="l-osd" class="primary">바탕화면 가사(OSD) 열기/닫기</button>
            <button id="l-detach">독립 가사 창 열기/닫기</button>
          </div>
        </div>
      `;
    }
    if (activeTab === "hotkey") {
      return `
        <div class="prefs-group">
          <div class="prefs-group-title">단축키 안내</div>
          <table class="data-table">
            <thead><tr><th>단축키</th><th>동작</th></tr></thead>
            <tbody>
              <tr><td><b>Space</b></td><td>재생 / 일시 정지</td></tr>
              <tr><td><b>← / →</b></td><td>5초 뒤로 / 앞으로 이동</td></tr>
              <tr><td><b>↑ / ↓</b></td><td>음량 올리기 / 내리기</td></tr>
              <tr><td><b>M / N / P</b></td><td>음소거 / 다음 곡 / 이전 곡</td></tr>
              <tr><td><b>L</b></td><td>재생목록 열기 / 닫기</td></tr>
              <tr><td><b>F</b></td><td>스킨만 보기(집중 모드) 전환</td></tr>
              <tr><td><b>Ctrl + M</b></td><td>미니 플레이어 전환 / 복귀</td></tr>
              <tr><td><b>Esc</b></td><td>턴테이블 바늘 이동 취소</td></tr>
            </tbody>
          </table>
        </div>
      `;
    }
    if (activeTab === "sound") {
      const bands = ["31", "62", "125", "250", "500", "1k", "2k", "4k", "8k", "16k"];
      return `
        <div class="prefs-group">
          <div class="prefs-group-title">음향 효과 (기본 모두 꺼짐 — 원본 출력)</div>
          <div style="display:flex; gap:12px; flex-wrap:wrap;">
            <label><input type="checkbox" id="s-eq" ${playback.eq_enabled ? "checked" : ""} /> 10밴드 EQ</label>
            <label><input type="checkbox" id="s-norm" ${playback.normalize_enabled ? "checked" : ""} /> 음량 균일화</label>
            <label><input type="checkbox" id="s-vinyl" ${playback.vinyl_noise_enabled ? "checked" : ""} /> LP 잡음</label>
          </div>
          <div class="eq-sliders">
            ${bands
              .map(
                (hz, i) => `
              <div class="eq-col">
                <span>${(playback.eq_gains[i] || 0).toFixed(0)}</span>
                <input type="range" min="-12" max="12" step="1" value="${playback.eq_gains[i] || 0}" data-eq-i="${i}" />
                <span>${hz}</span>
              </div>`
              )
              .join("")}
          </div>
        </div>
        <div class="prefs-group">
          <div class="prefs-group-title">오디오 출력 장치 (WASAPI)</div>
          <div style="display:flex; gap:6px; align-items:center;">
            <select id="s-dev" style="flex:1;">
              <option value="">Windows 기본 출력 장치</option>
              ${devices.map((d) => `<option value="${d.name}" ${settings.output_device === d.name ? "selected" : ""}>${d.name}</option>`).join("")}
            </select>
            <button id="s-apply-dev" class="primary">적용</button>
          </div>
          <label><input type="checkbox" id="s-ex" ${settings.wasapi_exclusive ? "checked" : ""} /> WASAPI 독점 모드 검토(미호환 시 공유 모드 안내)</label>
        </div>
      `;
    }
    if (activeTab === "skin") {
      return `
        <div class="btn-group" style="flex-wrap:wrap;">
          <button class="${skinSubTab === "builtin" ? "primary" : ""}" data-sk-sub="builtin">기본 스킨 (${BUILTIN_SKINS.length}종)</button>
          <button class="${skinSubTab === "studio" ? "primary" : ""}" data-sk-sub="studio">🎨 사진 스킨 스튜디오</button>
          <button class="${skinSubTab === "vault" ? "primary" : ""}" data-sk-sub="vault">보관함 (${customSkins.length})</button>
          <button class="${skinSubTab === "autoskin" ? "primary" : ""}" data-sk-sub="autoskin">가수별 자동 스킨</button>
        </div>

        ${
          skinSubTab === "builtin"
            ? `<div style="display:flex; flex-direction:column; gap:10px;">
                 <div>
                   <div class="prefs-group-title" style="margin-bottom:5px;">기본 컬러 스킨 6종</div>
                   <div class="grid-2">
                     ${BUILTIN_SKINS.filter((s) => s.category === "color" || s.category === "hardware")
                       .map(
                         (s) => `
                       <button class="${!settings.active_custom_skin_id && settings.skin_id === s.id ? "primary" : ""}" data-pick-builtin="${s.id}" style="text-align:left; padding:7px 9px;">
                         <b>${s.code} ${s.name}</b><br/><span style="font-size:10.5px; opacity:0.8;">${s.subtitle}</span>
                       </button>`
                       )
                       .join("")}
                   </div>
                 </div>
                 <div>
                   <div class="prefs-group-title" style="margin-bottom:5px;">📻 빈티지 오디오 기기 10종</div>
                   <div class="grid-2">
                     ${BUILTIN_SKINS.filter((s) => s.category === "vintage")
                       .map(
                         (s) => `
                       <button class="${!settings.active_custom_skin_id && settings.skin_id === s.id ? "primary" : ""}" data-pick-builtin="${s.id}" style="text-align:left; padding:7px 9px;">
                         <b>${s.code} ${s.name}</b><br/><span style="font-size:10.5px; opacity:0.8;">${s.subtitle}</span>
                       </button>`
                       )
                       .join("")}
                   </div>
                 </div>
               </div>`
            : ""
        }

        ${
          skinSubTab === "studio"
            ? renderStudioPanelHTML({
                draft: studioDraft,
                setDraft: (n) => (studioDraft = n),
                panelState: studioPanelState,
                systemFonts,
                userPresets,
                setUserPresets: (l) => (userPresets = l),
                customStickers,
                setCustomStickers: (l) => (customStickers = l),
                getPlayback: () => playback,
                onSaveAndApply: async () => {},
                onLiveSync: async () => {},
                toast,
                rerender: () => render(),
              })
            : ""
        }

        ${
          skinSubTab === "autoskin"
            ? `<div class="prefs-group">
                 <div class="prefs-group-title">가수 · 앨범 · 곡별 자동 스킨 규칙</div>
                 <div style="display:flex; gap:10px;">
                   <label><input type="checkbox" id="as-en" ${autoSkinConfig.enabled ? "checked" : ""} /> 자동 변경 사용</label>
                   <label><input type="checkbox" id="as-pin" ${autoSkinConfig.pinned_current ? "checked" : ""} /> 현재 스킨 고정</label>
                 </div>
                 <div style="display:flex; gap:5px; flex-wrap:wrap;">
                   <select id="as-type"><option value="artist">가수</option><option value="album">앨범</option><option value="track">곡</option><option value="genre">장르</option></select>
                   <input type="text" id="as-val" placeholder="이름 입력..." style="flex:1;" />
                   <select id="as-skin">
                     ${customSkins.map((s) => `<option value="${s.id}">★ ${s.name}</option>`).join("")}
                     ${BUILTIN_SKINS.map((s) => `<option value="${s.id}">${s.code} ${s.name}</option>`).join("")}
                   </select>
                   <button id="as-add" class="primary">추가</button>
                 </div>
                 ${autoSkinConfig.rules
                   .map((r) => `<div style="display:flex; justify-content:space-between; font-size:11.5px;"><span>[${r.match_type}] ${r.match_value}</span><button data-as-del="${r.id}">삭제</button></div>`)
                   .join("")}
               </div>`
            : ""
        }

        ${
          skinSubTab === "vault"
            ? `<div class="prefs-group">
                 <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                   <div class="prefs-group-title" style="margin:0;">내가 저장한 사진 스킨 (${customSkins.length}개)</div>
                   <div class="btn-group">
                     <button id="v-import">불러오기</button>
                     <button id="v-backup">전체 백업</button>
                     <button id="v-restore">백업 복원</button>
                   </div>
                 </div>
                 ${
                   customSkins.length === 0
                     ? `<div style="font-size:11.5px; color:var(--muted); padding:16px 4px; text-align:center;">
                          아직 저장된 사진 스킨이 없습니다.<br/><b>🎨 사진 스킨 스튜디오</b>에서 사진을 꾸며 이름을 정해 저장해 보세요!
                        </div>`
                     : customSkins
                         .map(
                           (cs) => `
                         <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; border-bottom:1px solid var(--border); padding:6px 0;">
                           <div style="display:flex; align-items:center; gap:8px; flex:1; min-width:0;">
                             ${
                               cs.thumbnail || cs.photos[0]
                                 ? `<img src="${cs.thumbnail || cs.photos[0]}" alt="" style="width:50px; aspect-ratio:10/7; object-fit:cover; border-radius:4px; border:1px solid var(--border); flex-shrink:0;" />`
                                 : `<div style="width:50px; aspect-ratio:10/7; border-radius:4px; background:var(--surface2); border:1px solid var(--border); flex-shrink:0;"></div>`
                             }
                             <div style="min-width:0;">
                               <div style="font-size:12px; font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${cs.name}">
                                 ${settings.active_custom_skin_id === cs.id ? "✓ " : ""}${cs.name}
                               </div>
                               <div style="font-size:10.5px; color:var(--muted);">
                                 테두리: ${cs.frame_style || "없음"} · 효과 ${(cs.effects || []).length} · 이모티콘 ${(cs.stickers || []).length}
                               </div>
                             </div>
                           </div>
                           <div class="btn-group" style="flex-shrink:0; display:flex; gap:4px;">
                             <button class="${settings.active_custom_skin_id === cs.id ? "primary" : ""}" style="white-space:nowrap; padding:4px 9px;" data-v-apply="${cs.id}">적용</button>
                             <button style="white-space:nowrap; padding:4px 9px;" data-v-edit="${cs.id}">편집</button>
                             <button style="white-space:nowrap; padding:4px 9px;" data-v-del="${cs.id}">삭제</button>
                           </div>
                         </div>`
                         )
                         .join("")
                 }
               </div>`
            : ""
        }
      `;
    }
    if (activeTab === "assoc") {
      const selectedSet = new Set(settings.associated_extensions || []);
      return `
        <div class="prefs-group">
          <div class="prefs-group-title">연결 파일 설정</div>
          <div style="border:1px solid var(--border); border-radius:4px; background:var(--surface); max-height:208px; overflow-y:auto;">
            <table class="data-table" style="width:100%; border-collapse:collapse; margin:0;">
              <thead style="position:sticky; top:0; background:var(--surface-alt); z-index:1;">
                <tr>
                  <th style="width:94px; text-align:left; padding:5px 8px; border-bottom:1px solid var(--border);">확장자</th>
                  <th style="text-align:left; padding:5px 8px; border-bottom:1px solid var(--border);">설명</th>
                </tr>
              </thead>
              <tbody>
                ${ASSOC_EXTENSIONS.map(
                  (item) => `
                  <tr style="cursor:pointer;" data-assoc-row="${item.ext}">
                    <td style="padding:4px 8px; white-space:nowrap;">
                      <label style="display:flex; align-items:center; gap:6px; cursor:pointer; margin:0;">
                        <input type="checkbox" class="assoc-chk" data-ext="${item.ext}" ${selectedSet.has(item.ext) ? "checked" : ""} />
                        <span>${item.ext}</span>
                      </label>
                    </td>
                    <td style="padding:4px 8px; color:var(--text);">${item.desc}</td>
                  </tr>`
                ).join("")}
              </tbody>
            </table>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-top:8px; flex-wrap:wrap;">
            <div class="btn-group">
              <button id="a-defapps">Windows 설정 열기</button>
              <button id="a-reg" class="primary">선택 연결 적용</button>
            </div>
            <div class="btn-group">
              <button id="a-sel-all">전체 선택</button>
              <button id="a-sel-none">전체 해제</button>
            </div>
          </div>
          <label style="display:flex; align-items:center; gap:6px; margin-top:8px; font-size:12px;">
            <input type="checkbox" id="a-notify" ${settings.assoc_notify ? "checked" : ""} />
            <span>연결 파일 설정 변경 시 기본 프로그램 설정 알림 보기</span>
          </label>
          <div style="font-size:11px; color:var(--muted); line-height:1.45; margin-top:4px;">
            체크한 확장자를 적용하면 Windows <b>연결 프로그램</b> 목록에 ONGI가 등록됩니다. Windows 10·11 정책상 기본 앱 최종 지정은 <b>Windows 설정 열기</b>에서 ONGI를 선택해 주세요.
          </div>
        </div>
        <details class="prefs-group" style="padding:6px 10px;">
          <summary style="cursor:pointer; font-size:12px; font-weight:600; color:var(--text);">지원 오디오 형식 상세 표 (${formatTable.length}종)</summary>
          <table class="data-table" style="margin-top:6px;">
            <thead><tr><th>확장자</th><th>코덱</th><th>재생</th><th>비고</th></tr></thead>
            <tbody>
              ${formatTable.map((r) => `<tr><td><b>${r.extension}</b></td><td>${r.codec}</td><td>${r.playback}</td><td>${r.notes}</td></tr>`).join("")}
            </tbody>
          </table>
        </details>
      `;
    }
    if (activeTab === "playlist") {
      return `
        <div class="prefs-group">
          <div class="prefs-group-title">최근 들은 음악목록 설정</div>
          <label style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
            <input type="checkbox" id="pl-rec-lim-en" ${settings.recent_limit_enabled ? "checked" : ""} />
            <span>목록에 보여지는 파일 개수 최대</span>
            <input type="number" id="pl-rec-lim-cnt" min="1" max="2000" value="${settings.recent_limit_count || 100}" style="width:72px;" />
            <span>개로 설정</span>
          </label>
          <label style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
            <input type="checkbox" id="pl-rec-per-en" ${settings.recent_period_enabled ? "checked" : ""} />
            <span>최근</span>
            <input type="number" id="pl-rec-per-val" min="1" max="365" value="${settings.recent_period_value || 2}" style="width:60px;" />
            <select id="pl-rec-per-unit">
              <option value="day" ${settings.recent_period_unit === "day" ? "selected" : ""}>일</option>
              <option value="week" ${settings.recent_period_unit === "week" ? "selected" : ""}>주</option>
              <option value="month" ${settings.recent_period_unit === "month" ? "selected" : ""}>개월</option>
            </select>
            <span>이내의 파일만 보여지도록 설정</span>
          </label>
        </div>
        <div class="prefs-group">
          <div class="prefs-group-title">많이 들은 음악목록 설정</div>
          <label style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
            <input type="checkbox" id="pl-most-lim-en" ${settings.most_limit_enabled ? "checked" : ""} />
            <span>목록에 보여지는 파일 개수 최대</span>
            <input type="number" id="pl-most-lim-cnt" min="1" max="2000" value="${settings.most_limit_count || 100}" style="width:72px;" />
            <span>개로 설정</span>
          </label>
          <label style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
            <input type="checkbox" id="pl-most-min-en" ${settings.most_min_plays_enabled ? "checked" : ""} />
            <span>재생횟수</span>
            <input type="number" id="pl-most-min-val" min="1" max="999" value="${settings.most_min_plays || 3}" style="width:60px;" />
            <span>회 이상인 파일만 보여지도록 설정</span>
          </label>
        </div>
        <div class="prefs-group">
          <div class="prefs-group-title">음악 폴더 · 중복 · 누락 관리</div>
          <div class="btn-group">
            <button id="pl-add-dir" class="primary">+ 폴더 등록</button>
            <button id="pl-dup">중복 곡 검사</button>
            <button id="pl-miss">누락 파일 검사</button>
          </div>
          <div style="font-size:11.5px; color:var(--muted);">
            등록 폴더: ${settings.watched_folders.length > 0 ? settings.watched_folders.join(", ") : "없음"}<br/>
            중복 후보: ${dupGroups.length}그룹 · 누락 파일: ${missTracks.length}건
          </div>
        </div>
      `;
    }
    if (activeTab === "help") {
      return `
        <div class="prefs-group">
          <div class="prefs-group-title">🎵 1. 음악 열기 및 재생 (빠른 시작)</div>
          <div style="font-size:11.8px; line-height:1.65; color:var(--text);">
            • <b>파일 열기</b>: 상단 <b>MENU → 파일 → 파일 열기</b>, 하단 <b>⏏ 버튼</b>, 또는 탐색기에서 음악·폴더·<b>ZIP 압축 파일</b>을 창 위로 끌어다 놓으세요.<br/>
            • <b>같은 폴더 곡 자동 추가</b>: 노래 1곡만 열어도 같은 폴더의 음악이 재생목록에 함께 등록됩니다. (<i>재생 설정</i>에서 켜고 끌 수 있습니다.)<br/>
            • <b>곡 바꾸기</b>: <b>NOW PLAYING(목록)</b> 창에서 원하는 곡을 <b>더블클릭</b>하면 즉시 재생됩니다. (<i>재생목록 / 보관함 / 최근 / 많이들은곡</i> 모두 지원)<br/>
            • <b>재생 순서 버튼</b>: 하단 <b>순차(⇄) · 반복(🔁) · 무작위(🔀)</b> 아이콘으로 바로 전환합니다.
          </div>
        </div>

        <div class="prefs-group">
          <div class="prefs-group-title">💿 2. LP 턴테이블 · 스킨만 보기(◎)</div>
          <div style="font-size:11.8px; line-height:1.65; color:var(--text);">
            • <b>LP 바늘 이동</b>: <b>07 ONGI Vinyl</b> 스킨에서 재생 중 톤암 바늘을 마우스로 끌면 예상 시간이 보이고, 놓을 때 그 위치로 이동합니다. (<b>Esc</b> 키로 취소)<br/>
            • <b>스킨만 보기</b>: 상단 <b>◎</b> 버튼 또는 키보드 <b>F</b> 키를 누르면 메뉴·버튼을 숨기고 LP판·사진 스킨만 깔끔하게 감상할 수 있습니다.
          </div>
        </div>

        <div class="prefs-group">
          <div class="prefs-group-title">🎨 3. 나만의 사진 스킨 만들기 (스킨 스튜디오)</div>
          <div style="font-size:11.8px; line-height:1.65; color:var(--text);">
            • <b>만드는 순서</b>: 왼쪽 <b>스킨 설정 → 사진 스킨 스튜디오 → 사진 파일 선택</b>을 누르면 사진 색상을 자동 분석해 뒤쪽 메인 창에 바로 반영됩니다.<br/>
            • <b>10종 스타일 팝업</b>: <b>🎨 디자인 스타일 선택 (10종 팝업)</b> 버튼을 누르면 풀스크린 · 액자 · 클린 유리 · LP 라벨 · 픽처 디스크 · CD · 앨범 커버 등 10가지 스타일을 흐림 없이 선명하게 바로 비교·적용할 수 있습니다.<br/>
            • <b>가수별 자동 스킨</b>: <i>가수별 자동 스킨</i> 탭에서 특정 가수·앨범·곡에 스킨을 연결해 두면 해당 노래가 나올 때 자동으로 스킨이 바뀝니다.
          </div>
        </div>

        <div class="prefs-group">
          <div class="prefs-group-title">📝 4. 가사 보기 · 자동 찾기 · 싱크 조절</div>
          <div style="font-size:11.8px; line-height:1.65; color:var(--text);">
            • <b>가사 창 열기</b>: 플레이어 우측 하단 <b>T</b> 버튼을 누르면 가사 창이 바로 아래에 밀착되어 열립니다.<br/>
            • <b>자동 가사 표시</b>: ① 음원 파일 내장 가사 및 같은 폴더 <code>.lrc/.txt</code>를 먼저 읽고, ② 가사가 없으면 무료 공개 DB(<b>LRCLIB</b>)에서 자동으로 싱크 가사를 찾아 표시합니다.<br/>
            • <b>싱크 조절 · 바탕화면 가사</b>: 가사 창 하단 <b>-0.2초 / +0.2초</b> 버튼으로 타이밍을 맞추고, <b>OSD</b> 버튼으로 바탕화면 위에 떠 있는 가사를 켤 수 있습니다.
          </div>
        </div>

        <div class="prefs-group">
          <div class="prefs-group-title">🧲 5. 창 도킹 · 자석 붙기 · 축소 연동</div>
          <div style="font-size:11.8px; line-height:1.65; color:var(--text);">
            • <b>3단 일체형 창</b>: 메인(플레이어) · 가사(T) · 재생목록(≡) 창이 0px 간격으로 딱 붙어 함께 이동합니다. (창 가장자리를 끌어 떼어낼 수도 있습니다.)<br/>
            • <b>화면 모서리 자석</b>: 창을 모니터 가장자리 근처로 옮기면 화면 끝에 빈틈없이 자동으로 밀착됩니다.<br/>
            • <b>축소·복원 동시 연동</b>: 메인 창을 축소하거나 다시 열면 가사·목록 창도 함께 숨겨지고 함께 복귀합니다.
          </div>
        </div>

        <div class="prefs-group">
          <div class="prefs-group-title">📁 6. Windows 음악 파일 연결 (기본 프로그램 지정)</div>
          <div style="font-size:11.8px; line-height:1.65; color:var(--text);">
            • 왼쪽 <b>연결 파일</b> 메뉴에서 원하는 확장자(<code>.mp3</code>, <code>.wav</code>, <code>.flac</code> 등)를 체크한 뒤 <b>선택 연결 적용</b>을 누르세요.<br/>
            • 이어서 <b>Windows 설정 열기</b>를 눌러 <b>ONGI Music Player</b>를 기본 앱으로 지정하면, 탐색기에서 음악 파일을 더블클릭할 때 바로 재생됩니다.
          </div>
        </div>

        <div class="prefs-group">
          <div class="prefs-group-title">⌨ 7. 자주 쓰는 단축키</div>
          <div style="font-size:11.5px; line-height:1.6; color:var(--text);">
            <b>Space</b> 재생/일시정지 · <b>←/→</b> 5초 이동 · <b>↑/↓</b> 음량 · <b>N/P</b> 다음/이전 곡 · <b>M</b> 음소거 · <b>L</b> 목록 열기/닫기 · <b>F</b> 스킨만 보기 · <b>Ctrl+M</b> 미니 모드 · <b>Esc</b> 바늘 취소
          </div>
        </div>

        <div class="prefs-group">
          <div class="prefs-group-title">ℹ 8. 프로그램 정보 및 무료 이용 안내</div>
          <div style="font-size:11.5px; line-height:1.6; color:var(--muted);">
            <b>ONGI Music Player v1.0.0</b> (Windows 10·11 전용 · Tauri 2 + Rust 독립 오디오 엔진)<br/>
            • 광고·회원가입·강제 프로그램 설치 없이 오프라인에서 바로 사용할 수 있습니다.<br/>
            • 사용자가 불러온 사진과 음악 파일은 외부 서버로 전송하지 않고 내 PC에서만 안전하게 처리합니다.<br/>
            • 개인·학교·기업 모두 무료로 사용할 수 있습니다. (프로그램 자체의 유료 재판매는 제한됩니다.)
          </div>
        </div>
      `;
    }
    return `
      <div class="prefs-group">
        <div class="prefs-group-title">성능 자가 검증 (10만 곡 검색)</div>
        <button id="etc-bench">10만 건 메타데이터 검색 테스트</button>
        <div style="font-size:11.5px; color:var(--muted);">${benchText || "버튼을 눌러 SQLite 10만 건 검색 속도를 측정합니다."}</div>
      </div>
    `;
  };

  const render = () => {
    applyTheme();
    const curNav = NAV_ITEMS.find((n) => n.id === activeTab)!;
    document.getElementById("app")!.innerHTML = `
      <div class="prefs-window">
        <div class="prefs-main">
          <nav class="prefs-sidebar">
            ${NAV_ITEMS.map(
              (n) =>
                `<button class="prefs-nav-btn ${n.id === activeTab ? "active" : ""}" data-nav="${n.id}"><span>${n.icon}</span><span>${n.label}</span></button>`
            ).join("")}
          </nav>
          <section class="prefs-body ${activeTab === "skin" && skinSubTab === "studio" ? "is-studio-mode" : ""}">
            <div class="prefs-banner">${curNav.label}</div>
            ${renderPage()}
          </section>
        </div>
        <footer class="prefs-footer">
          <div class="btn-group">
            <button id="pf-reset-all">전체 초기화</button>
            <button id="pf-reset-page">페이지 초기화</button>
          </div>
          <div class="btn-group">
            <button id="pf-ok" class="primary">확인</button>
            <button id="pf-cancel">취소</button>
          </div>
        </footer>
      </div>
    `;

    document.querySelectorAll<HTMLElement>("[data-nav]").forEach((b) => {
      b.addEventListener("click", () => {
        activeTab = b.dataset.nav as PrefTab;
        render();
      });
    });

    document.getElementById("pf-ok")?.addEventListener("click", async () => {
      if (assocDirty) {
        try {
          await invoke<string>("register_file_associations", {
            extensions: settings.associated_extensions || [],
          });
          assocDirty = false;
        } catch {
          // ignore if registry unavailable
        }
      }
      await saveAndSync();
      await invoke("close_settings_window");
    });
    document.getElementById("pf-cancel")?.addEventListener("click", async () => {
      await invoke("close_settings_window");
    });
    document.getElementById("pf-reset-page")?.addEventListener("click", async () => {
      if (activeTab === "skin") {
        settings.skin_id = "01-ongi-classic";
        settings.active_custom_skin_id = null;
      } else if (activeTab === "sound") {
        playback.eq_gains = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        playback = await invoke<PlaybackState>("audio_set_dsp", {
          eqEnabled: false,
          eqGains: playback.eq_gains,
          normalizeEnabled: false,
          vinylNoiseEnabled: false,
        });
      } else if (activeTab === "assoc") {
        settings.associated_extensions = [];
        settings.assoc_notify = true;
        assocDirty = true;
      }
      await saveAndSync();
      toast("현재 페이지를 초기화했습니다.");
      render();
    });
    document.getElementById("pf-reset-all")?.addEventListener("click", async () => {
      settings.skin_id = "01-ongi-classic";
      settings.active_custom_skin_id = null;
      settings.custom.accent_color = "";
      settings.custom.font_size = 13;
      settings.custom.opacity = 1.0;
      settings.close_to_tray = true;
      await saveAndSync();
      toast("전체 설정을 기본값으로 초기화했습니다.");
      render();
    });

    // Tab bindings
    if (activeTab === "general") {
      document.getElementById("g-ontop")?.addEventListener("change", async (e) => {
        alwaysOnTop = (e.target as HTMLInputElement).checked;
        await invoke("set_always_on_top", { onTop: alwaysOnTop });
      });
      document.getElementById("g-autoresume")?.addEventListener("change", async (e) => {
        settings.auto_resume_play = (e.target as HTMLInputElement).checked;
        await saveAndSync();
      });
      document.getElementById("g-tray")?.addEventListener("change", async (e) => {
        settings.close_to_tray = (e.target as HTMLInputElement).checked;
        await saveAndSync();
      });
      document.getElementById("g-taskbar")?.addEventListener("change", async (e) => {
        settings.show_title_in_taskbar = (e.target as HTMLInputElement).checked;
        await saveAndSync();
      });
      document.getElementById("g-toast")?.addEventListener("change", async (e) => {
        settings.show_track_toast = (e.target as HTMLInputElement).checked;
        await saveAndSync();
      });
      document.querySelectorAll<HTMLInputElement>('input[name="g-openmode"]').forEach((r) => {
        r.addEventListener("change", async () => {
          if (r.checked) {
            settings.open_file_mode = r.value as "append" | "replace";
            await saveAndSync();
          }
        });
      });
      document.getElementById("g-reduced")?.addEventListener("change", async (e) => {
        settings.custom.reduced_motion = (e.target as HTMLInputElement).checked;
        await saveAndSync();
      });
      document.getElementById("g-light")?.addEventListener("change", async (e) => {
        settings.lightweight_mode = (e.target as HTMLInputElement).checked;
        await saveAndSync();
      });
      document.getElementById("g-fps")?.addEventListener("change", async (e) => {
        settings.animation_fps = Number((e.target as HTMLSelectElement).value);
        await saveAndSync();
      });
    } else if (activeTab === "title") {
      document.getElementById("t-fsize")?.addEventListener("input", async (e) => {
        settings.custom.font_size = Number((e.target as HTMLInputElement).value);
        await saveAndSync();
      });
      document.getElementById("t-opac")?.addEventListener("input", async (e) => {
        settings.custom.opacity = parseFloat((e.target as HTMLInputElement).value);
        await saveAndSync();
      });
      document.getElementById("t-accent")?.addEventListener("input", async (e) => {
        settings.custom.accent_color = (e.target as HTMLInputElement).value;
        await saveAndSync();
      });
    } else if (activeTab === "playback") {
      document.getElementById("p-seekstep")?.addEventListener("change", async (e) => {
        settings.seek_step_sec = Math.max(1, Math.min(60, Number((e.target as HTMLInputElement).value) || 5));
        await saveAndSync();
      });
      document.getElementById("p-remember")?.addEventListener("change", async (e) => {
        settings.remember_position = (e.target as HTMLInputElement).checked;
        await saveAndSync();
      });
      document.getElementById("p-repeat")?.addEventListener("change", async (e) => {
        settings.repeat_mode = (e.target as HTMLSelectElement).value as any;
        await saveAndSync();
      });
      document.getElementById("p-shuffle")?.addEventListener("change", async (e) => {
        settings.shuffle = (e.target as HTMLInputElement).checked;
        await saveAndSync();
      });
      document.getElementById("p-speed")?.addEventListener("change", async (e) => {
        settings.speed = parseFloat((e.target as HTMLSelectElement).value);
        await invoke("audio_set_speed", { speed: settings.speed });
        await saveAndSync();
      });
      document.getElementById("p-subfolders")?.addEventListener("change", async (e) => {
        settings.include_subfolders = (e.target as HTMLInputElement).checked;
        await saveAndSync();
      });
      document.getElementById("p-archives")?.addEventListener("change", async (e) => {
        settings.support_archives = (e.target as HTMLInputElement).checked;
        await saveAndSync();
      });
      document.getElementById("p-siblings")?.addEventListener("change", async (e) => {
        settings.auto_load_sibling_tracks = (e.target as HTMLInputElement).checked;
        await saveAndSync();
      });
    } else if (activeTab === "lyrics") {
      document.getElementById("l-osd")?.addEventListener("click", () => invoke("toggle_detached_window", { kind: "osd" }));
      document.getElementById("l-detach")?.addEventListener("click", () => invoke("toggle_detached_window", { kind: "lyrics" }));
    } else if (activeTab === "sound") {
      const pushDsp = async () => {
        const eq = (document.getElementById("s-eq") as HTMLInputElement).checked;
        const norm = (document.getElementById("s-norm") as HTMLInputElement).checked;
        const vn = (document.getElementById("s-vinyl") as HTMLInputElement).checked;
        playback = await invoke<PlaybackState>("audio_set_dsp", {
          eqEnabled: eq,
          eqGains: playback.eq_gains,
          normalizeEnabled: norm,
          vinylNoiseEnabled: vn,
        });
        settings.eq_enabled = eq;
        settings.eq_gains = [...playback.eq_gains];
        settings.normalize_enabled = norm;
        settings.vinyl_noise_enabled = vn;
        await saveAndSync();
      };
      document.getElementById("s-eq")?.addEventListener("change", pushDsp);
      document.getElementById("s-norm")?.addEventListener("change", pushDsp);
      document.getElementById("s-vinyl")?.addEventListener("change", pushDsp);
      document.querySelectorAll<HTMLInputElement>("[data-eq-i]").forEach((sl) => {
        sl.addEventListener("input", () => {
          playback.eq_gains[Number(sl.dataset.eqI)] = parseFloat(sl.value);
        });
        sl.addEventListener("change", pushDsp);
      });
      document.getElementById("s-apply-dev")?.addEventListener("click", async () => {
        const dev = (document.getElementById("s-dev") as HTMLSelectElement).value || null;
        const ex = (document.getElementById("s-ex") as HTMLInputElement).checked;
        settings.output_device = dev;
        settings.wasapi_exclusive = ex;
        const res = await invoke<string>("set_audio_device", { deviceName: dev, wasapiExclusive: ex });
        await saveAndSync();
        toast(`출력 장치 적용: ${res}`);
      });
    } else if (activeTab === "skin") {
      document.querySelectorAll<HTMLElement>("[data-sk-sub]").forEach((b) => {
        b.addEventListener("click", () => {
          cleanupStudioPreview();
          skinSubTab = b.dataset.skSub as any;
          render();
        });
      });
      document.querySelectorAll<HTMLElement>("[data-pick-builtin]").forEach((b) => {
        b.addEventListener("click", async () => {
          settings.skin_id = b.dataset.pickBuiltin!;
          settings.active_custom_skin_id = null;
          await saveAndSync();
          render();
        });
      });
      if (skinSubTab === "studio") {
        bindStudioPanelEvents({
          draft: studioDraft,
          setDraft: (n) => (studioDraft = n),
          panelState: studioPanelState,
          systemFonts,
          userPresets,
          setUserPresets: (l) => (userPresets = l),
          customStickers,
          setCustomStickers: (l) => (customStickers = l),
          getPlayback: () => playback,
          onSaveAndApply: async (skin, saveAsNew) => {
            customSkins = await invoke<CustomPhotoSkin[]>("save_custom_skin", { skin });
            settings.active_custom_skin_id = skin.id;
            await saveAndSync();
            await invoke("emit_sync_event", { kind: "skins" });
            toast(
              saveAsNew
                ? `새 스킨 '${skin.name}'(으)로 저장 및 적용되었습니다!`
                : `'${skin.name}' 스킨이 저장 및 적용되었습니다!`
            );
            render();
          },
          onLiveSync: async () => {
            // 편집 중에는 미리보기만 반영하고 원본 자동 저장은 하지 않음 (저장 버튼 클릭 시에만 반영)
          },
          toast,
          rerender: () => render(),
        });
      }

      // Auto skin
      document.getElementById("as-en")?.addEventListener("change", async (e) => {
        autoSkinConfig.enabled = (e.target as HTMLInputElement).checked;
        await invoke("save_auto_skin_config_cmd", { cfg: autoSkinConfig });
        await invoke("emit_sync_event", { kind: "skins" });
      });
      document.getElementById("as-pin")?.addEventListener("change", async (e) => {
        autoSkinConfig.pinned_current = (e.target as HTMLInputElement).checked;
        await invoke("save_auto_skin_config_cmd", { cfg: autoSkinConfig });
        await invoke("emit_sync_event", { kind: "skins" });
      });
      document.getElementById("as-add")?.addEventListener("click", async () => {
        const val = (document.getElementById("as-val") as HTMLInputElement).value.trim();
        if (!val) return;
        autoSkinConfig.rules.push({
          id: `rule_${Date.now()}`,
          match_type: (document.getElementById("as-type") as HTMLSelectElement).value as any,
          match_value: val,
          skin_ids: [(document.getElementById("as-skin") as HTMLSelectElement).value],
          selection_mode: "sequential",
          enabled: true,
        });
        await invoke("save_auto_skin_config_cmd", { cfg: autoSkinConfig });
        await invoke("emit_sync_event", { kind: "skins" });
        render();
      });
      document.querySelectorAll<HTMLElement>("[data-as-del]").forEach((b) => {
        b.addEventListener("click", async () => {
          autoSkinConfig.rules = autoSkinConfig.rules.filter((r) => r.id !== b.dataset.asDel);
          await invoke("save_auto_skin_config_cmd", { cfg: autoSkinConfig });
          render();
        });
      });

      // Vault
      document.querySelectorAll<HTMLElement>("[data-v-apply]").forEach((b) => {
        b.addEventListener("click", async () => {
          settings.active_custom_skin_id = b.dataset.vApply!;
          await saveAndSync();
          toast("스킨 적용 완료");
        });
      });
      document.querySelectorAll<HTMLElement>("[data-v-edit]").forEach((b) => {
        b.addEventListener("click", () => {
          const found = customSkins.find((s) => s.id === b.dataset.vEdit);
          if (found) studioDraft = ensureStudioSkinDefaults(JSON.parse(JSON.stringify(found)));
          skinSubTab = "studio";
          render();
        });
      });
      document.querySelectorAll<HTMLElement>("[data-v-del]").forEach((b) => {
        b.addEventListener("click", async () => {
          customSkins = await invoke<CustomPhotoSkin[]>("delete_custom_skin_cmd", { skinId: b.dataset.vDel });
          await invoke("emit_sync_event", { kind: "skins" });
          render();
        });
      });
      document.getElementById("v-import")?.addEventListener("click", async () => {
        const src = await open({ filters: [{ name: "ONGI Skin", extensions: ["ongiskin", "json"] }] });
        if (typeof src === "string") {
          await invoke("import_custom_skin_cmd", { sourcePath: src });
          customSkins = await invoke<CustomPhotoSkin[]>("list_custom_skins");
          await invoke("emit_sync_event", { kind: "skins" });
          render();
        }
      });
      document.getElementById("v-backup")?.addEventListener("click", async () => {
        const target = await save({ filters: [{ name: "ONGI Backup", extensions: ["json"] }] });
        if (target) {
          const cnt = await invoke<number>("backup_all_skins_cmd", { targetPath: target });
          toast(`${cnt}종 스킨 백업 완료`);
        }
      });
      document.getElementById("v-restore")?.addEventListener("click", async () => {
        const src = await open({ filters: [{ name: "ONGI Backup", extensions: ["json"] }] });
        if (typeof src === "string") {
          const cnt = await invoke<number>("restore_all_skins_cmd", { sourcePath: src });
          customSkins = await invoke<CustomPhotoSkin[]>("list_custom_skins");
          await invoke("emit_sync_event", { kind: "skins" });
          toast(`${cnt}종 스킨 복원 완료`);
          render();
        }
      });
    } else if (activeTab === "assoc") {
      document.querySelectorAll<HTMLInputElement>(".assoc-chk").forEach((chk) => {
        chk.addEventListener("change", () => {
          const ext = chk.dataset.ext!;
          const cur = new Set(settings.associated_extensions || []);
          if (chk.checked) cur.add(ext);
          else cur.delete(ext);
          settings.associated_extensions = ASSOC_EXTENSIONS.map((x) => x.ext).filter((e) => cur.has(e));
          assocDirty = true;
        });
      });
      document.getElementById("a-sel-all")?.addEventListener("click", () => {
        settings.associated_extensions = ASSOC_EXTENSIONS.map((x) => x.ext);
        assocDirty = true;
        render();
      });
      document.getElementById("a-sel-none")?.addEventListener("click", () => {
        settings.associated_extensions = [];
        assocDirty = true;
        render();
      });
      document.getElementById("a-notify")?.addEventListener("change", async (e) => {
        settings.assoc_notify = (e.target as HTMLInputElement).checked;
        await saveAndSync();
      });
      document.getElementById("a-reg")?.addEventListener("click", async () => {
        try {
          const msg = await invoke<string>("register_file_associations", {
            extensions: settings.associated_extensions || [],
          });
          assocDirty = false;
          await saveAndSync();
          toast(msg);
          if (settings.assoc_notify && (settings.associated_extensions || []).length > 0) {
            setTimeout(() => {
              toast("기본 앱으로 지정하려면 'Windows 설정 열기'에서 ONGI를 선택하세요.");
            }, 2300);
          }
        } catch (e) {
          toast(String(e));
        }
      });
      document.getElementById("a-defapps")?.addEventListener("click", async () => {
        await invoke("open_windows_default_apps").catch(() => {});
      });
    } else if (activeTab === "playlist") {
      document.getElementById("pl-rec-lim-en")?.addEventListener("change", async (e) => {
        settings.recent_limit_enabled = (e.target as HTMLInputElement).checked;
        await saveAndSync();
      });
      document.getElementById("pl-rec-lim-cnt")?.addEventListener("change", async (e) => {
        settings.recent_limit_count = Math.max(1, Number((e.target as HTMLInputElement).value) || 100);
        await saveAndSync();
      });
      document.getElementById("pl-rec-per-en")?.addEventListener("change", async (e) => {
        settings.recent_period_enabled = (e.target as HTMLInputElement).checked;
        await saveAndSync();
      });
      document.getElementById("pl-rec-per-val")?.addEventListener("change", async (e) => {
        settings.recent_period_value = Math.max(1, Number((e.target as HTMLInputElement).value) || 2);
        await saveAndSync();
      });
      document.getElementById("pl-rec-per-unit")?.addEventListener("change", async (e) => {
        settings.recent_period_unit = (e.target as HTMLSelectElement).value as any;
        await saveAndSync();
      });
      document.getElementById("pl-most-lim-en")?.addEventListener("change", async (e) => {
        settings.most_limit_enabled = (e.target as HTMLInputElement).checked;
        await saveAndSync();
      });
      document.getElementById("pl-most-lim-cnt")?.addEventListener("change", async (e) => {
        settings.most_limit_count = Math.max(1, Number((e.target as HTMLInputElement).value) || 100);
        await saveAndSync();
      });
      document.getElementById("pl-most-min-en")?.addEventListener("change", async (e) => {
        settings.most_min_plays_enabled = (e.target as HTMLInputElement).checked;
        await saveAndSync();
      });
      document.getElementById("pl-most-min-val")?.addEventListener("change", async (e) => {
        settings.most_min_plays = Math.max(1, Number((e.target as HTMLInputElement).value) || 3);
        await saveAndSync();
      });
      document.getElementById("pl-add-dir")?.addEventListener("click", async () => {
        const dir = await open({ directory: true, multiple: false });
        if (typeof dir === "string") {
          await invoke("scan_folder", { folder: dir });
          settings = await invoke<AppSettings>("get_settings");
          toast("폴더 스캔을 시작했습니다.");
          render();
        }
      });
      document.getElementById("pl-dup")?.addEventListener("click", async () => {
        dupGroups = await invoke<any[]>("find_duplicate_tracks");
        render();
      });
      document.getElementById("pl-miss")?.addEventListener("click", async () => {
        missTracks = await invoke<any[]>("check_missing_tracks");
        render();
      });
    } else if (activeTab === "etc") {
      document.getElementById("etc-bench")?.addEventListener("click", async () => {
        const r = await invoke<{ matched_count: number; search_ms: number; insert_ms: number }>(
          "run_100k_search_bench",
          { query: "ONGI Vinyl" }
        );
        benchText = `10만 건 검색: ${r.search_ms.toFixed(2)}ms (일치 ${r.matched_count}건)`;
        render();
      });
    }
  };

  render();
}
