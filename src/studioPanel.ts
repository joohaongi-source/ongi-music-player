import { invoke } from "@tauri-apps/api/core";
import {
  BUILTIN_STICKER_PACKS,
  BUILTIN_THEME_PRESETS,
  DEFAULT_AUTO_STICKER,
  EFFECT_CATALOG,
  ensureStudioSkinDefaults,
  FRAME_STYLES,
  getStickerPackUrls,
  STICKER_ANIMATIONS,
  STICKER_BG_STYLES,
  STICKER_CATEGORIES,
  STICKER_ENTRANCES,
  STUDIO_FONTS,
  STUDIO_SAMPLE_PHOTOS,
} from "./stickerCatalog";
import { createSkinFromAnalysis, optimizeAndAnalyzePhoto } from "./photoAnalyzer";
import {
  renderStudioDecoratedStageHTML,
  startStudioEffectsLoop,
  stopStudioEffectsLoop,
} from "./studioRenderer";
import {
  CustomPhotoSkin,
  CustomStickerAsset,
  FrameStyleId,
  PlaybackState,
  StudioEffectItem,
  StudioStickerItem,
  StudioTextItem,
  StudioThemePreset,
} from "./types";

export type StudioToolTab = "photo" | "frame" | "effect" | "text" | "sticker" | "preset";

export interface StudioPanelState {
  toolTab: StudioToolTab;
  stickerCategory: string;
  stickerPackId: string;
  stickerPage: number;
  selectedLayer: { kind: "sticker" | "text" | "effect" | "auto"; id: string } | null;
  presetNameInput: string;
  presetCatInput: string;
  newTextInput: string;
  fontSearch: string;
  photoNaturalSize: string; // e.g. "1920 × 1280px"
  photoLowResWarn: boolean;
}

export function createInitialStudioPanelState(): StudioPanelState {
  return {
    toolTab: "photo",
    stickerCategory: STICKER_CATEGORIES[0],
    stickerPackId: BUILTIN_STICKER_PACKS[0].id,
    stickerPage: 0,
    selectedLayer: null,
    presetNameInput: "",
    presetCatInput: "내 테마",
    newTextInput: "",
    fontSearch: "",
    photoNaturalSize: "",
    photoLowResWarn: false,
  };
}

export function createBlankStudioDraft(sampleSrc = STUDIO_SAMPLE_PHOTOS[0].src): CustomPhotoSkin {
  const now = new Date().toISOString();
  return ensureStudioSkinDefaults({
    id: `skin_${Date.now()}`,
    name: "",
    template_id: "photo-01-full",
    proposal_id: "custom",
    favorite: false,
    photos: sampleSrc ? [sampleSrc] : [],
    thumbnail: sampleSrc || "",
    dominant_color: "#2b241f",
    secondary_color: "#c86d41",
    text_color: "#f8f4ee",
    accent_color: "#e68a5c",
    panel_bg: "rgba(22, 18, 15, 0.52)",
    font_family: STUDIO_FONTS[0].value,
    font_size: 14,
    icon_style: "classic",
    button_opacity: 0.92,
    transform: {
      zoom: 1.0,
      offset_x: 0,
      offset_y: 0,
      rotation: 0,
      flip_h: false,
      fit_mode: "cover",
      brightness: 1.0,
      contrast: 1.0,
      bg_opacity: 0.96,
      blur_px: 0,
      gradient_strength: 0.24,
      spin_picture_disc: false,
    },
    free_widgets: [],
    slideshow_interval_sec: 8,
    frame_style: "minimal_white",
    music_reactive_frame: false,
    effects: [],
    texts: [],
    auto_sticker: { ...DEFAULT_AUTO_STICKER },
    stickers: [],
    created_at: now,
    updated_at: now,
  });
}

function esc(s: string): string {
  return (s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export interface StudioPanelContext {
  draft: CustomPhotoSkin;
  setDraft: (next: CustomPhotoSkin) => void;
  panelState: StudioPanelState;
  systemFonts: string[];
  userPresets: StudioThemePreset[];
  setUserPresets: (list: StudioThemePreset[]) => void;
  customStickers: CustomStickerAsset[];
  setCustomStickers: (list: CustomStickerAsset[]) => void;
  getPlayback: () => PlaybackState;
  onSaveAndApply: (skin: CustomPhotoSkin, saveAsNew?: boolean) => Promise<void>;
  onLiveSync: (skin: CustomPhotoSkin) => Promise<void>;
  toast: (msg: string) => void;
  rerender: () => void;
}

function renderSelectedQuickBar(draft: CustomPhotoSkin, ps: StudioPanelState): string {
  if (!ps.selectedLayer) {
    return `<div class="st-quickbar st-quickbar-hint"><span>💡 사진: 휠(확대·축소)·드래그(위치) · 이모티콘/글씨: 클릭해 조절 · <b>Del/우클릭</b> 삭제</span></div>`;
  }
  if (ps.selectedLayer.kind === "sticker") {
    const st = (draft.stickers || []).find((s) => s.id === ps.selectedLayer!.id);
    if (!st) return "";
    const bw = st.border_width ?? 0;
    const bc = st.border_color || "#ffffff";
    const bg = st.bg_style || "none";
    const ent = st.entrance || "none";
    return `
      <div class="st-quickbar">
        <div class="st-qb-row">
          <span class="st-qb-tag">😊 이모티콘</span>
          <button id="st2-qb-sz-minus" title="작게">－</button>
          <input type="range" id="st2-qb-sz" min="28" max="190" value="${Math.round(st.size)}" style="width:74px;" title="크기 (${Math.round(st.size)}px)" />
          <button id="st2-qb-sz-plus" title="크게">＋</button>
          <span class="st-qb-val">${Math.round(st.size)}px</span>
          <label class="st-qb-inline">회전 <input type="range" id="st2-qb-rot" min="-45" max="45" value="${Math.round(st.rotation)}" style="width:54px;" /></label>
          <button id="st2-qb-del" style="margin-left:auto;">삭제</button>
        </div>
        <div class="st-qb-row">
          <select id="st2-qb-ent" title="나타날 때 효과">
            ${STICKER_ENTRANCES.map((e) => `<option value="${e.id}" ${ent === e.id ? "selected" : ""}>등장: ${e.label}</option>`).join("")}
          </select>
          <select id="st2-qb-anim" title="움직임 효과">
            ${STICKER_ANIMATIONS.map((a) => `<option value="${a.id}" ${st.animation === a.id ? "selected" : ""}>움직임: ${a.label}</option>`).join("")}
          </select>
          <select id="st2-qb-bw" title="테두리 두께 (포인트)">
            ${[0, 1, 2, 3, 4, 5, 6].map((pt) => `<option value="${pt}" ${bw === pt ? "selected" : ""}>테두리 ${pt === 0 ? "없음(0)" : `${pt}pt`}</option>`).join("")}
          </select>
          <input type="color" id="st2-qb-bc" value="${esc(bc)}" title="테두리 색상" style="width:24px; height:22px; padding:0;" />
          <select id="st2-qb-bg" title="이모티콘 배경">
            ${STICKER_BG_STYLES.map((b) => `<option value="${b.id}" ${bg === b.id ? "selected" : ""}>${b.label}</option>`).join("")}
          </select>
        </div>
      </div>`;
  }
  if (ps.selectedLayer.kind === "text") {
    const t = (draft.texts || []).find((x) => x.id === ps.selectedLayer!.id);
    if (!t) return "";
    return `
      <div class="st-quickbar">
        <div class="st-qb-row">
          <span class="st-qb-tag">🔤 글씨</span>
          <input type="text" id="st2-qb-txt" value="${esc(t.text)}" style="flex:1; min-width:90px; padding:2px 6px;" />
          <input type="range" id="st2-qb-tsz" min="10" max="36" value="${t.font_size}" style="width:66px;" />
          <span class="st-qb-val">${t.font_size}px</span>
          <input type="color" id="st2-qb-tcol" value="${esc(t.color)}" style="width:24px; height:22px; padding:0;" />
          <button id="st2-qb-tdel">삭제</button>
        </div>
      </div>`;
  }
  if (ps.selectedLayer.kind === "effect") {
    const ef = (draft.effects || []).find((e) => e.id === ps.selectedLayer!.id);
    if (!ef) return "";
    const meta = EFFECT_CATALOG.find((c) => c.kind === ef.kind);
    return `
      <div class="st-quickbar">
        <div class="st-qb-row">
          <span class="st-qb-tag">${meta?.icon || "✨"} ${meta?.name || ef.kind}</span>
          <label class="st-qb-inline">크기 <input type="range" id="st2-qb-esc" min="0.4" max="2.0" step="0.1" value="${ef.scale}" style="width:62px;" /></label>
          <label class="st-qb-inline">강도 <input type="range" id="st2-qb-eint" min="0.2" max="1" step="0.05" value="${ef.intensity}" style="width:62px;" /></label>
          <button id="st2-qb-edel" style="margin-left:auto;">삭제</button>
        </div>
      </div>`;
  }
  return "";
}

export function renderStudioPanelHTML(ctx: StudioPanelContext): string {
  const draft = ensureStudioSkinDefaults(ctx.draft);
  const ps = ctx.panelState;
  const photoSrc = draft.photos[0] || "";
  const pb = ctx.getPlayback();

  const previewHtml = renderStudioDecoratedStageHTML(draft, {
    photoSrc,
    trackTitle: pb.path ? pb.path.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, "") : "현재 재생 중인 곡",
    trackArtist: "ONGI Music",
    interactive: true,
    isPlaying: true,
    selectedLayer: ps.selectedLayer,
    canvasId: "studio-preview-canvas",
  });

  // Build active tool tab body
  let toolBody = "";
  if (ps.toolTab === "photo") {
    toolBody = `
      <div class="st-tool-section">
        <input type="file" id="st2-file" accept="image/*" style="display:none;" />
        <div style="display:flex; gap:5px; align-items:center; flex-wrap:wrap;">
          <button id="st2-pick-file" class="primary">📷 내 사진 불러오기</button>
          <button id="st2-fit">${draft.transform.fit_mode === "contain" ? "전체 보이기(여백)" : "화면 꽉 채우기"}</button>
          <button id="st2-reset-pos">위치 초기화</button>
          <button id="st2-rot">90° 회전</button>
          <button id="st2-flip">좌우 반전</button>
        </div>
        <div class="st-photo-guide">
          📐 <b>스킨 적용 크기: 400×280px (10:7 비율)</b> · 권장 원본 800×560px 이상<br/>
          🖱 미리보기 사진 위에서 <b>마우스 휠로 확대·축소</b>하고, <b>끌어서 원하는 부분</b>을 맞추세요.
          ${
            ps.photoNaturalSize
              ? `<br/>현재 불러온 사진: <b>${ps.photoNaturalSize}</b>${
                  ps.photoLowResWarn ? ` <span style="color:#d9534f;">(작은 사진이라 확대 시 살짝 흐릴 수 있습니다)</span>` : ""
                }`
              : ""
          }
        </div>
        <div class="grid-2" style="font-size:11px; margin-top:5px;">
          <label>확대/축소 (<span id="st2-zoom-val">${draft.transform.zoom.toFixed(2)}</span>x) <input type="range" id="st2-zoom" min="0.2" max="3.0" step="0.05" value="${draft.transform.zoom}" style="width:100%;" /></label>
          <label>밝기 (${Math.round(draft.transform.brightness * 100)}%) <input type="range" id="st2-bright" min="0.5" max="1.5" step="0.05" value="${draft.transform.brightness}" style="width:100%;" /></label>
          <label>대비 (${Math.round(draft.transform.contrast * 100)}%) <input type="range" id="st2-contrast" min="0.6" max="1.5" step="0.05" value="${draft.transform.contrast}" style="width:100%;" /></label>
          <label>흐림 (${draft.transform.blur_px}px) <input type="range" id="st2-blur" min="0" max="12" step="1" value="${draft.transform.blur_px}" style="width:100%;" /></label>
        </div>
        <div class="st-mini-label" style="margin-top:7px;">체험용 감성 샘플 배경 (실제 플레이어 10:7 비율)</div>
        <div class="st-sample-grid">
          ${STUDIO_SAMPLE_PHOTOS.map(
            (sp) => `
            <button class="st-sample-card ${photoSrc === sp.src ? "active" : ""}" data-st2-sample="${sp.src}" title="${sp.name} (${sp.mood})">
              <img src="${sp.src}" alt="${sp.name}" />
              <span>${sp.name}</span>
            </button>`
          ).join("")}
        </div>
      </div>
    `;
  } else if (ps.toolTab === "frame") {
    toolBody = `
      <div class="st-tool-section">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; gap:8px; flex-wrap:wrap;">
          <span class="st-mini-label" style="margin:0;">프레임 · 테두리 스타일 (${FRAME_STYLES.length}종)</span>
          <label style="font-size:11.5px; display:flex; align-items:center; gap:5px; cursor:pointer;">
            <input type="checkbox" id="st2-music-frame" ${draft.music_reactive_frame ? "checked" : ""} />
            🎵 음악 반응형 테두리 빛
          </label>
        </div>
        <div class="st-frame-grid">
          ${FRAME_STYLES.map(
            (f) => `
            <button class="st-frame-card ${draft.frame_style === f.id ? "active" : ""}" data-st2-frame="${f.id}">
              <div class="st-frame-head"><b>${f.name}</b><span class="st-badge">${f.badge}</span></div>
              <div class="st-frame-desc">${f.desc}</div>
            </button>`
          ).join("")}
        </div>
      </div>
    `;
  } else if (ps.toolTab === "effect") {
    const bgEffects = EFFECT_CATALOG.filter((e) => !e.positional);
    const posEffects = EFFECT_CATALOG.filter((e) => e.positional);
    const selEff =
      ps.selectedLayer?.kind === "effect"
        ? (draft.effects || []).find((e) => e.id === ps.selectedLayer!.id) || null
        : (draft.effects || [])[0] || null;
    const selMeta = selEff ? EFFECT_CATALOG.find((c) => c.kind === selEff.kind) : null;

    toolBody = `
      <div class="st-tool-section">
        <div class="st-mini-label">① 배경 전체 효과 (사진 전체에 자연스럽게 적용)</div>
        <div class="st-chip-wrap">
          ${bgEffects
            .map((ef) => `<button class="st-chip-btn" data-st2-add-eff="${ef.kind}">${ef.icon} ${ef.name}</button>`)
            .join("")}
        </div>
        <div class="st-mini-label" style="margin-top:6px;">② 위치·크기 지정 효과 (여러 개 올려 드래그로 원하는 자리에 배치)</div>
        <div class="st-chip-wrap">
          ${posEffects
            .map((ef) => `<button class="st-chip-btn" data-st2-add-eff="${ef.kind}">${ef.icon} ${ef.name}</button>`)
            .join("")}
        </div>
        ${
          (draft.effects || []).length > 0
            ? `<div class="st-mini-label" style="margin-top:7px;">적용된 효과 (클릭해 스타일·크기·강도 조절)</div>
               <div class="st-layer-list">
                 ${(draft.effects || [])
                   .map((ef) => {
                     const meta = EFFECT_CATALOG.find((c) => c.kind === ef.kind);
                     const varLabel = meta?.variants?.find((v) => v.id === ef.style_variant)?.label;
                     const isSel = selEff?.id === ef.id;
                     return `<div class="st-layer-row ${isSel ? "active" : ""}" data-st2-sel-eff="${ef.id}">
                       <span>${meta?.icon || "✨"} ${meta?.name || ef.kind}${varLabel ? ` · ${varLabel}` : ""}${ef.music_reactive ? " (🎵)" : ""}</span>
                       <button data-st2-del-eff="${ef.id}">삭제</button>
                     </div>`;
                   })
                   .join("")}
               </div>`
            : `<div class="st-empty-hint">위 버튼을 눌러 눈·비·별·폭죽·햇빛 번짐·옛날 필름 질감을 추가해 보세요.</div>`
        }
        ${
          selEff && selMeta
            ? `<div class="st-sub-box">
                 ${
                   selMeta.variants && selMeta.variants.length > 0
                     ? `<div style="display:flex; align-items:center; gap:6px; margin-bottom:5px; flex-wrap:wrap;">
                          <span style="font-size:11px; font-weight:600;">모양/스타일:</span>
                          ${selMeta.variants
                            .map(
                              (v) =>
                                `<button class="st-pack-btn ${(selEff.style_variant || selMeta.defaultVariant) === v.id ? "active" : ""}" data-st2-eff-var="${v.id}">${v.label}</button>`
                            )
                            .join("")}
                        </div>`
                     : ""
                 }
                 <div class="grid-2" style="font-size:11px;">
                   <label>크기 (${selEff.scale.toFixed(1)}x) <input type="range" id="st2-eff-scale" min="0.4" max="2.0" step="0.1" value="${selEff.scale}" style="width:100%;" /></label>
                   <label>양 / 강도 (${Math.round(selEff.intensity * 100)}%) <input type="range" id="st2-eff-int" min="0.15" max="1" step="0.05" value="${selEff.intensity}" style="width:100%;" /></label>
                 </div>
                 <label style="font-size:11.5px; display:flex; align-items:center; gap:5px; margin-top:4px;">
                   <input type="checkbox" id="st2-eff-music" ${selEff.music_reactive ? "checked" : ""} />
                   🎵 음악 소리에 맞춰 반응
                 </label>
               </div>`
            : ""
        }
      </div>
    `;
  } else if (ps.toolTab === "text") {
    const selTxt =
      ps.selectedLayer?.kind === "text"
        ? (draft.texts || []).find((t) => t.id === ps.selectedLayer!.id) || null
        : (draft.texts || [])[0] || null;
    const auto = draft.auto_sticker || DEFAULT_AUTO_STICKER;
    const q = ps.fontSearch.trim().toLowerCase();
    const filteredFonts = (ctx.systemFonts.length > 0 ? ctx.systemFonts : STUDIO_FONTS.map((f) => f.label)).filter(
      (f) => !q || f.toLowerCase().includes(q)
    );
    const activeFont = selTxt ? selTxt.font_family : draft.font_family;

    toolBody = `
      <div class="st-tool-section">
        <div class="st-mini-label">① 사용자 문구 추가 (미리보기에서 드래그로 위치 이동)</div>
        <div style="display:flex; gap:5px; margin-bottom:6px;">
          <input type="text" id="st2-new-txt" value="${esc(ps.newTextInput)}" placeholder="사진에 넣을 문구 입력 (예: 오늘도 좋은 하루♪)" style="flex:1;" />
          <button id="st2-add-txt" class="primary">+ 문구 추가</button>
        </div>
        ${
          (draft.texts || []).length > 0
            ? `<div class="st-layer-list">
                ${(draft.texts || [])
                  .map(
                    (t) => `<div class="st-layer-row ${selTxt?.id === t.id ? "active" : ""}" data-st2-sel-txt="${t.id}">
                      <span>T "${esc(t.text)}"</span>
                      <button data-st2-del-txt="${t.id}">삭제</button>
                    </div>`
                  )
                  .join("")}
               </div>`
            : ""
        }
        <div class="st-sub-box">
          <div class="st-mini-label">내 PC 설치 글꼴 전체 (${ctx.systemFonts.length}개 불러옴 · 검색 가능)</div>
          <div style="display:flex; gap:5px; flex-wrap:wrap; align-items:center;">
            <input type="text" id="st2-font-search" value="${esc(ps.fontSearch)}" placeholder="글꼴 검색 (예: 나눔, 손글씨, 궁서, 맑은...)" style="width:165px;" />
            <select id="st2-txt-font" style="flex:1; min-width:140px;">
              ${filteredFonts
                .slice(0, 250)
                .map((fn) => {
                  const val = `'${fn}', 'Malgun Gothic', sans-serif`;
                  const isSel = activeFont.includes(fn);
                  return `<option value="${esc(val)}" ${isSel ? "selected" : ""}>${esc(fn)}</option>`;
                })
                .join("")}
            </select>
          </div>
          <div style="margin-top:4px; font-size:12px; padding:3px 6px; border-radius:4px; background:var(--surface); border:1px solid var(--border); font-family:${esc(activeFont)};">
            미리보기: 아름다운 음악과 함께하는 ONGI ♪ 1234
          </div>
          ${
            selTxt
              ? `<div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center; margin-top:6px;">
                   <input type="text" id="st2-txt-val" value="${esc(selTxt.text)}" style="flex:1; min-width:110px;" />
                   <input type="color" id="st2-txt-color" value="${esc(selTxt.color)}" title="글자 색상" style="width:28px; height:24px; padding:0;" />
                   <label style="font-size:11px;">크기(${selTxt.font_size}) <input type="range" id="st2-txt-size" min="10" max="36" value="${selTxt.font_size}" style="width:70px;" /></label>
                 </div>
                 <div style="display:flex; gap:10px; font-size:11px; margin-top:4px; flex-wrap:wrap;">
                   <label><input type="checkbox" id="st2-txt-bold" ${selTxt.bold ? "checked" : ""} /> 굵게</label>
                   <label><input type="checkbox" id="st2-txt-shadow" ${selTxt.shadow ? "checked" : ""} /> 그림자</label>
                   <label><input type="checkbox" id="st2-txt-pill" ${selTxt.bg_pill ? "checked" : ""} /> 배경 라벨</label>
                 </div>`
              : ""
          }
        </div>

        <div class="st-mini-label" style="margin-top:8px;">② 자동 정보 스티커 (재생 중인 곡 제목 · 가수 · 날짜)</div>
        <div class="st-sub-box">
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            <label style="font-size:11.5px; font-weight:600;"><input type="checkbox" id="st2-auto-en" ${auto.enabled ? "checked" : ""} /> 사용</label>
            <select id="st2-auto-preset">
              <option value="stamp" ${auto.preset === "stamp" ? "selected" : ""}>도장 스타일</option>
              <option value="label" ${auto.preset === "label" ? "selected" : ""}>투명 라벨</option>
              <option value="polaroid_caption" ${auto.preset === "polaroid_caption" ? "selected" : ""}>폴라로이드 메모</option>
              <option value="tape_note" ${auto.preset === "tape_note" ? "selected" : ""}>테이프 메모지</option>
            </select>
            <input type="color" id="st2-auto-color" value="${esc(auto.color)}" title="글자 색상" style="width:26px; height:22px; padding:0;" />
            <label style="font-size:11px;">크기 <input type="range" id="st2-auto-scale" min="0.7" max="1.4" step="0.05" value="${auto.scale}" style="width:65px;" /></label>
          </div>
          <div style="display:flex; gap:10px; font-size:11px; margin-top:4px; flex-wrap:wrap;">
            <label><input type="checkbox" id="st2-auto-title" ${auto.show_title ? "checked" : ""} /> 곡 제목</label>
            <label><input type="checkbox" id="st2-auto-artist" ${auto.show_artist ? "checked" : ""} /> 가수</label>
            <label><input type="checkbox" id="st2-auto-date" ${auto.show_date ? "checked" : ""} /> 오늘 날짜</label>
          </div>
        </div>
      </div>
    `;
  } else if (ps.toolTab === "sticker") {
    const isMyTab = ps.stickerCategory === "내 이모티콘";
    const packsInCat = BUILTIN_STICKER_PACKS.filter((p) => p.category === ps.stickerCategory);
    const activePack = packsInCat.find((p) => p.id === ps.stickerPackId) || packsInCat[0];
    const allItems = isMyTab
      ? ctx.customStickers.map((c) => ({ id: c.id, src: c.src, name: c.name, custom: true }))
      : activePack
      ? getStickerPackUrls(activePack.id, activePack.count).map((u, idx) => ({
          id: `${activePack.id}_${idx}`,
          src: u,
          name: `${activePack.name} ${idx + 1}`,
          custom: false,
        }))
      : [];

    toolBody = `
      <div class="st-tool-section">
        <input type="file" id="st2-custom-stk-file" accept="image/png,image/gif,image/webp,image/jpeg,image/svg+xml" style="display:none;" />
        <div class="st-cat-tabs">
          ${STICKER_CATEGORIES.map(
            (cat) => `<button class="st-cat-btn ${ps.stickerCategory === cat ? "active" : ""}" data-st2-stk-cat="${cat}">${cat}</button>`
          ).join("")}
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin:5px 0; flex-wrap:wrap;">
          <div style="display:flex; gap:4px; flex-wrap:wrap; align-items:center;">
            ${
              isMyTab
                ? `<button id="st2-add-custom-stk" class="primary">+ 내 이모티콘 파일 추가</button>`
                : packsInCat
                    .map(
                      (pk) =>
                        `<button class="st-pack-btn ${activePack?.id === pk.id ? "active" : ""}" data-st2-stk-pack="${pk.id}">${pk.name} (${pk.count})</button>`
                    )
                    .join("")
            }
          </div>
          <span style="font-size:10.5px; color:var(--muted);">전체 ${allItems.length}종 한눈에 보기</span>
        </div>
        <div class="st-sticker-grid">
          ${
            allItems.length > 0
              ? allItems
                  .map(
                    (it) => `
                  <div class="st-sticker-cell">
                    <button class="st-sticker-pick" data-st2-pick-stk="${esc(it.src)}" title="${esc(it.name)} (클릭해 사진에 올리기)">
                      <img src="${esc(it.src)}" alt="${esc(it.name)}" />
                    </button>
                    ${it.custom ? `<button class="st-sticker-del-x" data-st2-del-cstk="${esc(it.id)}" title="내 이모티콘 삭제">×</button>` : ""}
                  </div>`
                  )
                  .join("")
              : `<div class="st-empty-hint" style="grid-column:1/-1;">추가한 내 이모티콘이 없습니다. [+ 내 이모티콘 파일 추가]로 PNG/GIF/WebP 이미지를 올려보세요.</div>`
          }
        </div>
      </div>
    `;
  } else if (ps.toolTab === "preset") {
    const allPresets = [...BUILTIN_THEME_PRESETS, ...ctx.userPresets];
    toolBody = `
      <div class="st-tool-section">
        <div class="st-mini-label">원클릭 테마 묶음 프리셋 (테두리 + 효과 + 글꼴 + 스티커 일괄 적용)</div>
        <div class="st-preset-grid">
          ${allPresets
            .map(
              (pr) => `
            <div class="st-preset-card">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
                <b style="font-size:11.5px;">${esc(pr.name)}</b>
                <span class="st-badge">${esc(pr.category)}</span>
              </div>
              <div style="font-size:10.5px; color:var(--muted); margin:3px 0;">
                테두리: ${FRAME_STYLES.find((f) => f.id === pr.frame_style)?.name || pr.frame_style} · 효과 ${pr.effects.length}개
              </div>
              <div style="display:flex; gap:4px; margin-top:4px;">
                <button class="primary" style="flex:1; padding:3px 6px; font-size:11px;" data-st2-apply-preset="${esc(pr.id)}">적용</button>
                ${!pr.builtin ? `<button style="padding:3px 6px; font-size:11px;" data-st2-del-preset="${esc(pr.id)}">삭제</button>` : ""}
              </div>
            </div>`
            )
            .join("")}
        </div>
        <div class="st-sub-box" style="margin-top:8px;">
          <div class="st-mini-label">현재 꾸민 조합을 나만의 테마 프리셋으로 저장</div>
          <div style="display:flex; gap:5px; flex-wrap:wrap;">
            <input type="text" id="st2-pr-name" value="${esc(ps.presetNameInput)}" placeholder="테마 이름 (예: 비 오는 밤 재즈)" style="flex:1; min-width:130px;" />
            <select id="st2-pr-cat" style="width:92px;">
              ${["내 테마", "계절", "감성", "빈티지", "가족", "여행"]
                .map((c) => `<option value="${c}" ${ps.presetCatInput === c ? "selected" : ""}>${c}</option>`)
                .join("")}
            </select>
            <button id="st2-save-preset" class="primary">프리셋 저장</button>
          </div>
        </div>
      </div>
    `;
  }

  return `
    <div class="st-studio-root">
      <div class="st-top-bar">
        <input type="text" id="st2-skin-name" value="${esc(draft.name)}" placeholder="스킨 이름을 입력하세요 (예: 겨울 창가)" style="flex:1; min-width:110px; font-weight:600;" />
        <button id="st2-reset-work" title="불러온 사진은 유지하고 테두리·효과·글씨·이모티콘만 처음 상태로 되돌림">🔄 작업 초기화</button>
        <button id="st2-new-skin" title="새 스킨 만들기">새로 만들기</button>
        <button id="st2-save-as" title="새 이름으로 보관함에 하나 더 저장">다른 이름으로 저장</button>
        <button id="st2-save-skin" class="primary">💾 저장 및 적용</button>
      </div>

      <div class="st-studio-split">
        <div class="st-preview-pane">
          <div class="st-preview-wrap" id="st2-preview-wrap">
            ${previewHtml}
          </div>
          ${renderSelectedQuickBar(draft, ps)}
        </div>

        <div class="st-tools-pane">
          <div class="st-tool-tabs">
            <button class="${ps.toolTab === "photo" ? "primary" : ""}" data-st2-tab="photo">📷 사진</button>
            <button class="${ps.toolTab === "frame" ? "primary" : ""}" data-st2-tab="frame">🖼 테두리</button>
            <button class="${ps.toolTab === "effect" ? "primary" : ""}" data-st2-tab="effect">✨ 효과</button>
            <button class="${ps.toolTab === "text" ? "primary" : ""}" data-st2-tab="text">🔤 텍스트</button>
            <button class="${ps.toolTab === "sticker" ? "primary" : ""}" data-st2-tab="sticker">😊 이모티콘</button>
            <button class="${ps.toolTab === "preset" ? "primary" : ""}" data-st2-tab="preset">🎁 프리셋</button>
          </div>
          <div class="st-tools-scroll">
            ${toolBody}
          </div>
        </div>
      </div>
    </div>
  `;
}

export function bindStudioPanelEvents(ctx: StudioPanelContext) {
  const draft = ensureStudioSkinDefaults(ctx.draft);
  const ps = ctx.panelState;

  const canvas = document.getElementById("studio-preview-canvas") as HTMLCanvasElement | null;
  startStudioEffectsLoop(canvas, draft, () => {
    const pb = ctx.getPlayback();
    return {
      bass: pb.bass_level || (pb.playing ? 0.45 : 0.28),
      level: Math.max(pb.vu_left || 0, pb.vu_right || 0) || 0.32,
      playing: true,
    };
  });

  // Top bar: name / new / save / save-as
  const nameInput = document.getElementById("st2-skin-name") as HTMLInputElement | null;
  nameInput?.addEventListener("input", (e) => {
    draft.name = (e.target as HTMLInputElement).value;
    ctx.setDraft(draft);
  });
  document.getElementById("st2-reset-work")?.addEventListener("click", () => {
    draft.frame_style = "none";
    draft.music_reactive_frame = false;
    draft.effects = [];
    draft.texts = [];
    draft.stickers = [];
    draft.auto_sticker = { ...DEFAULT_AUTO_STICKER };
    draft.transform = {
      ...draft.transform,
      zoom: 1.0,
      offset_x: 0,
      offset_y: 0,
      rotation: 0,
      flip_h: false,
      brightness: 1.0,
      contrast: 1.0,
      blur_px: 0,
      fit_mode: "contain",
    };
    ps.selectedLayer = null;
    ctx.setDraft(draft);
    ctx.toast("사진은 유지하고 꾸미기 작업을 처음 상태로 초기화했습니다.");
    ctx.rerender();
  });
  document.getElementById("st2-new-skin")?.addEventListener("click", () => {
    const fresh = createBlankStudioDraft();
    ps.selectedLayer = null;
    ps.photoNaturalSize = "";
    ps.photoLowResWarn = false;
    ctx.setDraft(fresh);
    ctx.toast("새 사진 스킨 작업을 시작했습니다.");
    ctx.rerender();
  });
  const doSave = async (asNew: boolean) => {
    const nm = (draft.name || "").trim();
    if (!nm) {
      ctx.toast("스킨 이름을 먼저 입력해 주세요!");
      nameInput?.focus();
      return;
    }
    if (!draft.thumbnail && draft.photos[0]) {
      draft.thumbnail = draft.photos[0];
    }
    const payload: CustomPhotoSkin = asNew
      ? { ...draft, id: `skin_${Date.now()}`, name: nm, created_at: new Date().toISOString() }
      : { ...draft, name: nm };
    ctx.setDraft(payload);
    await ctx.onSaveAndApply(payload, asNew);
  };
  document.getElementById("st2-save-skin")?.addEventListener("click", () => doSave(false));
  document.getElementById("st2-save-as")?.addEventListener("click", () => doSave(true));

  // Tool tabs
  document.querySelectorAll<HTMLElement>("[data-st2-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      ps.toolTab = btn.dataset.st2Tab as StudioToolTab;
      ctx.rerender();
    });
  });

  // ===== Preview Interactions: 1) Layer drag, 2) Sticker corner resize (↘), 3) Photo pan drag =====
  const previewWrap = document.getElementById("st2-preview-wrap");
  const layersRoot = previewWrap?.querySelector(".st-layers-root") as HTMLElement | null;

  // Photo pan drag + mouse wheel zoom on preview!
  const photoImg = previewWrap?.querySelector(".is-photo-pan") as HTMLElement | null;
  const applyPhotoTransformLive = () => {
    if (!photoImg) return;
    photoImg.style.transform = `translate(${draft.transform.offset_x}%, ${draft.transform.offset_y}%) scale(${draft.transform.zoom}) rotate(${draft.transform.rotation}deg) ${
      draft.transform.flip_h ? "scaleX(-1)" : ""
    }`;
  };
  if (photoImg && previewWrap) {
    photoImg.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      const startX = ev.clientX;
      const startY = ev.clientY;
      const initOx = draft.transform.offset_x;
      const initOy = draft.transform.offset_y;
      const rect = previewWrap.getBoundingClientRect();
      const onMove = (mv: PointerEvent) => {
        const dxPct = ((mv.clientX - startX) / rect.width) * 100;
        const dyPct = ((mv.clientY - startY) / rect.height) * 100;
        draft.transform.offset_x = Math.max(-80, Math.min(80, Math.round(initOx + dxPct)));
        draft.transform.offset_y = Math.max(-80, Math.min(80, Math.round(initOy + dyPct)));
        applyPhotoTransformLive();
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        ctx.setDraft(draft);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    });

    previewWrap.addEventListener(
      "wheel",
      (ev) => {
        ev.preventDefault();
        const step = ev.deltaY < 0 ? 0.08 : -0.08;
        const nextZoom = Math.max(0.2, Math.min(3.0, Math.round((draft.transform.zoom + step) * 100) / 100));
        if (nextZoom === draft.transform.zoom) return;
        draft.transform.zoom = nextZoom;
        applyPhotoTransformLive();
        const zSlider = document.getElementById("st2-zoom") as HTMLInputElement | null;
        if (zSlider) zSlider.value = String(nextZoom);
        const zLbl = document.getElementById("st2-zoom-val");
        if (zLbl) zLbl.textContent = nextZoom.toFixed(2);
        ctx.setDraft(draft);
      },
      { passive: false }
    );
  }

  // Direct mouse × delete button, right-click delete, and keyboard Del key delete
  const deleteLayerByKindId = async (kind: string, id: string) => {
    if (kind === "sticker") {
      draft.stickers = (draft.stickers || []).filter((x) => x.id !== id);
    } else if (kind === "text") {
      draft.texts = (draft.texts || []).filter((x) => x.id !== id);
    } else if (kind === "effect") {
      draft.effects = (draft.effects || []).filter((x) => x.id !== id);
    } else if (kind === "auto" && draft.auto_sticker) {
      draft.auto_sticker.enabled = false;
    } else {
      return;
    }
    if (ps.selectedLayer?.id === id) ps.selectedLayer = null;
    ctx.setDraft(draft);
    await ctx.onLiveSync(draft);
    ctx.rerender();
  };

  if (layersRoot) {
    layersRoot.querySelectorAll<HTMLElement>("[data-del-layer-id]").forEach((btn) => {
      btn.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
      });
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        deleteLayerByKindId(btn.dataset.delLayerKind!, btn.dataset.delLayerId!);
      });
    });

    // Right-click on any placed item deletes it immediately
    layersRoot.querySelectorAll<HTMLElement>(".is-draggable").forEach((el) => {
      el.addEventListener("contextmenu", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const kind = el.dataset.layerKind || "";
        const id = el.dataset.layerId || "";
        deleteLayerByKindId(kind, id);
      });
    });
  }

  // Keyboard Delete key deletes currently selected sticker/text/effect
  const prevDelHandler = (window as any).__ONGI_STUDIO_DEL_HANDLER__;
  if (prevDelHandler) {
    window.removeEventListener("keydown", prevDelHandler);
  }
  const onStudioKeyDown = (ev: KeyboardEvent) => {
    if (ev.key !== "Delete") return;
    const tag = (document.activeElement?.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return;
    if (!ps.selectedLayer) return;
    ev.preventDefault();
    deleteLayerByKindId(ps.selectedLayer.kind, ps.selectedLayer.id);
  };
  (window as any).__ONGI_STUDIO_DEL_HANDLER__ = onStudioKeyDown;
  window.addEventListener("keydown", onStudioKeyDown);

  // Sticker direct corner resize handle (↘)
  if (layersRoot) {
    layersRoot.querySelectorAll<HTMLElement>("[data-resize-stk]").forEach((hdl) => {
      hdl.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const id = hdl.dataset.resizeStk!;
        const st = (draft.stickers || []).find((s) => s.id === id);
        const parentEl = hdl.closest(".st-sticker-item") as HTMLElement | null;
        if (!st || !parentEl) return;
        const startX = ev.clientX;
        const startY = ev.clientY;
        const initSz = st.size;
        const onMove = (mv: PointerEvent) => {
          const delta = ((mv.clientX - startX) + (mv.clientY - startY)) * 0.9;
          st.size = Math.max(28, Math.min(190, Math.round(initSz + delta)));
          parentEl.style.width = `${st.size}px`;
        };
        const onUp = async () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          ctx.setDraft(draft);
          await ctx.onLiveSync(draft);
          ctx.rerender();
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      });
    });

    // Drag layers (stickers, texts, positional effects, auto info sticker)
    layersRoot.querySelectorAll<HTMLElement>(".is-draggable").forEach((el) => {
      el.addEventListener("pointerdown", (ev) => {
        if ((ev.target as HTMLElement).closest("[data-resize-stk]")) return;
        ev.preventDefault();
        ev.stopPropagation();
        const kind = el.dataset.layerKind as "sticker" | "text" | "effect" | "auto";
        const id = el.dataset.layerId || "";
        ps.selectedLayer = { kind, id };
        const rect = layersRoot.getBoundingClientRect();
        const onMove = (mv: PointerEvent) => {
          const nx = Math.max(4, Math.min(96, ((mv.clientX - rect.left) / rect.width) * 100));
          const ny = Math.max(4, Math.min(96, ((mv.clientY - rect.top) / rect.height) * 100));
          el.style.left = `${nx}%`;
          el.style.top = `${ny}%`;
          if (kind === "sticker") {
            const item = (draft.stickers || []).find((s) => s.id === id);
            if (item) { item.x = Math.round(nx); item.y = Math.round(ny); }
          } else if (kind === "text") {
            const item = (draft.texts || []).find((t) => t.id === id);
            if (item) { item.x = Math.round(nx); item.y = Math.round(ny); }
          } else if (kind === "effect") {
            const item = (draft.effects || []).find((f) => f.id === id);
            if (item) { item.x = Math.round(nx); item.y = Math.round(ny); }
          } else if (kind === "auto" && draft.auto_sticker) {
            draft.auto_sticker.x = Math.round(nx);
            draft.auto_sticker.y = Math.round(ny);
          }
        };
        const onUp = async () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          ctx.setDraft(draft);
          await ctx.onLiveSync(draft);
          ctx.rerender();
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      });
    });
  }

  // ===== Quickbar Events (always visible right under preview!) =====
  if (ps.selectedLayer?.kind === "sticker") {
    const st = (draft.stickers || []).find((s) => s.id === ps.selectedLayer!.id);
    if (st) {
      const updateStk = async () => {
        ctx.setDraft(draft);
        await ctx.onLiveSync(draft);
        ctx.rerender();
      };
      document.getElementById("st2-qb-sz-minus")?.addEventListener("click", () => {
        st.size = Math.max(28, Math.round(st.size - 10));
        updateStk();
      });
      document.getElementById("st2-qb-sz-plus")?.addEventListener("click", () => {
        st.size = Math.min(190, Math.round(st.size + 10));
        updateStk();
      });
      document.getElementById("st2-qb-sz")?.addEventListener("change", (e) => {
        st.size = parseFloat((e.target as HTMLInputElement).value);
        updateStk();
      });
      document.getElementById("st2-qb-rot")?.addEventListener("change", (e) => {
        st.rotation = parseFloat((e.target as HTMLInputElement).value);
        updateStk();
      });
      document.getElementById("st2-qb-ent")?.addEventListener("change", (e) => {
        st.entrance = (e.target as HTMLSelectElement).value as any;
        updateStk();
      });
      document.getElementById("st2-qb-anim")?.addEventListener("change", (e) => {
        st.animation = (e.target as HTMLSelectElement).value as any;
        updateStk();
      });
      document.getElementById("st2-qb-bw")?.addEventListener("change", (e) => {
        st.border_width = parseInt((e.target as HTMLSelectElement).value, 10) || 0;
        updateStk();
      });
      document.getElementById("st2-qb-bc")?.addEventListener("change", (e) => {
        st.border_color = (e.target as HTMLInputElement).value;
        updateStk();
      });
      document.getElementById("st2-qb-bg")?.addEventListener("change", (e) => {
        st.bg_style = (e.target as HTMLSelectElement).value as any;
        updateStk();
      });
      document.getElementById("st2-qb-del")?.addEventListener("click", () => {
        draft.stickers = (draft.stickers || []).filter((x) => x.id !== st.id);
        ps.selectedLayer = null;
        updateStk();
      });
    }
  } else if (ps.selectedLayer?.kind === "text") {
    const t = (draft.texts || []).find((x) => x.id === ps.selectedLayer!.id);
    if (t) {
      const updateT = async () => {
        ctx.setDraft(draft);
        await ctx.onLiveSync(draft);
        ctx.rerender();
      };
      document.getElementById("st2-qb-txt")?.addEventListener("change", (e) => {
        t.text = (e.target as HTMLInputElement).value;
        updateT();
      });
      document.getElementById("st2-qb-tsz")?.addEventListener("change", (e) => {
        t.font_size = parseInt((e.target as HTMLInputElement).value, 10) || 16;
        updateT();
      });
      document.getElementById("st2-qb-tcol")?.addEventListener("change", (e) => {
        t.color = (e.target as HTMLInputElement).value;
        updateT();
      });
      document.getElementById("st2-qb-tdel")?.addEventListener("click", () => {
        draft.texts = (draft.texts || []).filter((x) => x.id !== t.id);
        ps.selectedLayer = null;
        updateT();
      });
    }
  } else if (ps.selectedLayer?.kind === "effect") {
    const ef = (draft.effects || []).find((e) => e.id === ps.selectedLayer!.id);
    if (ef) {
      const updateE = async () => {
        ctx.setDraft(draft);
        await ctx.onLiveSync(draft);
        ctx.rerender();
      };
      document.getElementById("st2-qb-esc")?.addEventListener("change", (e) => {
        ef.scale = parseFloat((e.target as HTMLInputElement).value);
        updateE();
      });
      document.getElementById("st2-qb-eint")?.addEventListener("change", (e) => {
        ef.intensity = parseFloat((e.target as HTMLInputElement).value);
        updateE();
      });
      document.getElementById("st2-qb-edel")?.addEventListener("click", () => {
        draft.effects = (draft.effects || []).filter((x) => x.id !== ef.id);
        ps.selectedLayer = null;
        updateE();
      });
    }
  }

  // ===== Photo Tab =====
  const fileIn = document.getElementById("st2-file") as HTMLInputElement | null;
  document.getElementById("st2-pick-file")?.addEventListener("click", () => fileIn?.click());
  fileIn?.addEventListener("change", async () => {
    const file = fileIn.files?.[0];
    if (!file) return;
    // Measure original dimensions
    const objUrl = URL.createObjectURL(file);
    const probe = new Image();
    probe.onload = () => {
      ps.photoNaturalSize = `${probe.naturalWidth} × ${probe.naturalHeight}px`;
      ps.photoLowResWarn = probe.naturalWidth < 600 || probe.naturalHeight < 420;
      URL.revokeObjectURL(objUrl);
    };
    probe.src = objUrl;

    const res = await optimizeAndAnalyzePhoto(file);
    const analyzed = createSkinFromAnalysis(
      draft.name || "",
      [res.optimizedDataUrl],
      res.thumbnailDataUrl,
      res.analysis,
      0
    );
    draft.photos = [res.optimizedDataUrl];
    draft.thumbnail = res.thumbnailDataUrl;
    draft.dominant_color = analyzed.dominant_color;
    draft.secondary_color = analyzed.secondary_color;
    draft.text_color = analyzed.text_color;
    draft.accent_color = analyzed.accent_color;
    draft.panel_bg = analyzed.panel_bg;
    draft.transform.fit_mode = "contain";
    draft.transform.offset_x = 0;
    draft.transform.offset_y = 0;
    draft.transform.zoom = 1.0;
    ctx.setDraft(draft);
    ctx.toast("사진 전체가 보이도록 불러왔습니다! 마우스 휠(확대·축소)과 드래그로 원하는 부분을 맞추세요.");
    ctx.rerender();
  });
  document.querySelectorAll<HTMLElement>("[data-st2-sample]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const src = btn.dataset.st2Sample!;
      draft.photos = [src];
      draft.thumbnail = src;
      draft.transform.offset_x = 0;
      draft.transform.offset_y = 0;
      ps.photoNaturalSize = "기본 샘플 (960px 최적화)";
      ps.photoLowResWarn = false;
      ctx.setDraft(draft);
      await ctx.onLiveSync(draft);
      ctx.rerender();
    });
  });
  document.getElementById("st2-reset-pos")?.addEventListener("click", async () => {
    draft.transform.offset_x = 0;
    draft.transform.offset_y = 0;
    draft.transform.zoom = 1.0;
    draft.transform.rotation = 0;
    draft.transform.flip_h = false;
    ctx.setDraft(draft);
    await ctx.onLiveSync(draft);
    ctx.rerender();
  });
  const bindTransformRange = (id: string, apply: (v: number) => void) => {
    document.getElementById(id)?.addEventListener("input", (e) => {
      const v = parseFloat((e.target as HTMLInputElement).value);
      apply(v);
      if (id === "st2-zoom") {
        applyPhotoTransformLive();
        const zLbl = document.getElementById("st2-zoom-val");
        if (zLbl) zLbl.textContent = v.toFixed(2);
      }
      ctx.setDraft(draft);
    });
    document.getElementById(id)?.addEventListener("change", (e) => {
      apply(parseFloat((e.target as HTMLInputElement).value));
      ctx.setDraft(draft);
      ctx.rerender();
    });
  };
  bindTransformRange("st2-zoom", (v) => (draft.transform.zoom = v));
  bindTransformRange("st2-bright", (v) => (draft.transform.brightness = v));
  bindTransformRange("st2-contrast", (v) => (draft.transform.contrast = v));
  bindTransformRange("st2-blur", (v) => (draft.transform.blur_px = v));
  document.getElementById("st2-rot")?.addEventListener("click", async () => {
    draft.transform.rotation = (draft.transform.rotation + 90) % 360;
    ctx.setDraft(draft);
    await ctx.onLiveSync(draft);
    ctx.rerender();
  });
  document.getElementById("st2-flip")?.addEventListener("click", async () => {
    draft.transform.flip_h = !draft.transform.flip_h;
    ctx.setDraft(draft);
    await ctx.onLiveSync(draft);
    ctx.rerender();
  });
  document.getElementById("st2-fit")?.addEventListener("click", async () => {
    draft.transform.fit_mode = draft.transform.fit_mode === "cover" ? "contain" : "cover";
    ctx.setDraft(draft);
    await ctx.onLiveSync(draft);
    ctx.rerender();
  });

  // ===== Frame Tab =====
  document.querySelectorAll<HTMLElement>("[data-st2-frame]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      draft.frame_style = btn.dataset.st2Frame as FrameStyleId;
      ctx.setDraft(draft);
      await ctx.onLiveSync(draft);
      ctx.rerender();
    });
  });
  document.getElementById("st2-music-frame")?.addEventListener("change", async (e) => {
    draft.music_reactive_frame = (e.target as HTMLInputElement).checked;
    ctx.setDraft(draft);
    await ctx.onLiveSync(draft);
    ctx.rerender();
  });

  // ===== Effect Tab =====
  document.querySelectorAll<HTMLElement>("[data-st2-add-eff]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const kind = btn.dataset.st2AddEff as StudioEffectItem["kind"];
      const meta = EFFECT_CATALOG.find((c) => c.kind === kind);
      const existingCount = (draft.effects || []).filter((e) => e.kind === kind).length;
      const item: StudioEffectItem = {
        id: `eff_${Date.now()}_${Math.floor(Math.random() * 999)}`,
        kind,
        style_variant: meta?.defaultVariant || "",
        x: meta?.positional ? Math.min(84, 28 + existingCount * 22) : 50,
        y: meta?.positional ? (kind === "lens_flare" ? 24 : 34 + (existingCount % 2) * 20) : 50,
        scale: 1.0,
        intensity: 0.8,
        music_reactive: false,
        enabled: true,
      };
      draft.effects = [...(draft.effects || []), item];
      ps.selectedLayer = { kind: "effect", id: item.id };
      ctx.setDraft(draft);
      await ctx.onLiveSync(draft);
      ctx.rerender();
    });
  });
  document.querySelectorAll<HTMLElement>("[data-st2-sel-eff]").forEach((row) => {
    row.addEventListener("click", (e) => {
      if ((e.target as HTMLElement).closest("[data-st2-del-eff]")) return;
      ps.selectedLayer = { kind: "effect", id: row.dataset.st2SelEff! };
      ctx.rerender();
    });
  });
  document.querySelectorAll<HTMLElement>("[data-st2-del-eff]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.st2DelEff!;
      draft.effects = (draft.effects || []).filter((e) => e.id !== id);
      if (ps.selectedLayer?.id === id) ps.selectedLayer = null;
      ctx.setDraft(draft);
      await ctx.onLiveSync(draft);
      ctx.rerender();
    });
  });
  const getSelEff = () =>
    ps.selectedLayer?.kind === "effect"
      ? (draft.effects || []).find((e) => e.id === ps.selectedLayer!.id) || null
      : (draft.effects || [])[0] || null;
  document.querySelectorAll<HTMLElement>("[data-st2-eff-var]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const ef = getSelEff();
      if (!ef) return;
      ef.style_variant = btn.dataset.st2EffVar!;
      ctx.setDraft(draft);
      await ctx.onLiveSync(draft);
      ctx.rerender();
    });
  });
  document.getElementById("st2-eff-scale")?.addEventListener("change", async (e) => {
    const ef = getSelEff();
    if (!ef) return;
    ef.scale = parseFloat((e.target as HTMLInputElement).value);
    ctx.setDraft(draft);
    await ctx.onLiveSync(draft);
    ctx.rerender();
  });
  document.getElementById("st2-eff-int")?.addEventListener("change", async (e) => {
    const ef = getSelEff();
    if (!ef) return;
    ef.intensity = parseFloat((e.target as HTMLInputElement).value);
    ctx.setDraft(draft);
    await ctx.onLiveSync(draft);
    ctx.rerender();
  });
  document.getElementById("st2-eff-music")?.addEventListener("change", async (e) => {
    const ef = getSelEff();
    if (!ef) return;
    ef.music_reactive = (e.target as HTMLInputElement).checked;
    ctx.setDraft(draft);
    await ctx.onLiveSync(draft);
    ctx.rerender();
  });

  // ===== Text & PC Fonts Tab =====
  document.getElementById("st2-new-txt")?.addEventListener("input", (e) => {
    ps.newTextInput = (e.target as HTMLInputElement).value;
  });
  document.getElementById("st2-font-search")?.addEventListener("input", (e) => {
    ps.fontSearch = (e.target as HTMLInputElement).value;
    ctx.rerender();
    const inp = document.getElementById("st2-font-search") as HTMLInputElement | null;
    if (inp) {
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  });
  document.getElementById("st2-add-txt")?.addEventListener("click", async () => {
    const val = ps.newTextInput.trim() || "오늘의 음악♪";
    const item: StudioTextItem = {
      id: `txt_${Date.now()}`,
      text: val,
      x: 50,
      y: 22,
      font_size: 16,
      color: "#ffffff",
      font_family: draft.font_family || STUDIO_FONTS[0].value,
      bold: true,
      shadow: true,
      bg_pill: false,
    };
    draft.texts = [...(draft.texts || []), item];
    ps.newTextInput = "";
    ps.selectedLayer = { kind: "text", id: item.id };
    ctx.setDraft(draft);
    await ctx.onLiveSync(draft);
    ctx.rerender();
  });
  document.querySelectorAll<HTMLElement>("[data-st2-sel-txt]").forEach((row) => {
    row.addEventListener("click", (e) => {
      if ((e.target as HTMLElement).closest("[data-st2-del-txt]")) return;
      ps.selectedLayer = { kind: "text", id: row.dataset.st2SelTxt! };
      ctx.rerender();
    });
  });
  document.querySelectorAll<HTMLElement>("[data-st2-del-txt]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.st2DelTxt!;
      draft.texts = (draft.texts || []).filter((t) => t.id !== id);
      if (ps.selectedLayer?.id === id) ps.selectedLayer = null;
      ctx.setDraft(draft);
      await ctx.onLiveSync(draft);
      ctx.rerender();
    });
  });
  const getSelTxt = () =>
    ps.selectedLayer?.kind === "text"
      ? (draft.texts || []).find((t) => t.id === ps.selectedLayer!.id) || null
      : (draft.texts || [])[0] || null;
  document.getElementById("st2-txt-font")?.addEventListener("change", async (e) => {
    const val = (e.target as HTMLSelectElement).value;
    draft.font_family = val;
    const t = getSelTxt();
    if (t) t.font_family = val;
    ctx.setDraft(draft);
    await ctx.onLiveSync(draft);
    ctx.rerender();
  });
  document.getElementById("st2-txt-val")?.addEventListener("change", async (e) => {
    const t = getSelTxt();
    if (!t) return;
    t.text = (e.target as HTMLInputElement).value;
    ctx.setDraft(draft);
    await ctx.onLiveSync(draft);
    ctx.rerender();
  });
  document.getElementById("st2-txt-color")?.addEventListener("change", async (e) => {
    const t = getSelTxt();
    if (!t) return;
    t.color = (e.target as HTMLInputElement).value;
    ctx.setDraft(draft);
    await ctx.onLiveSync(draft);
    ctx.rerender();
  });
  document.getElementById("st2-txt-size")?.addEventListener("change", async (e) => {
    const t = getSelTxt();
    if (!t) return;
    t.font_size = parseInt((e.target as HTMLInputElement).value, 10) || 16;
    ctx.setDraft(draft);
    await ctx.onLiveSync(draft);
    ctx.rerender();
  });
  document.getElementById("st2-txt-bold")?.addEventListener("change", async (e) => {
    const t = getSelTxt();
    if (!t) return;
    t.bold = (e.target as HTMLInputElement).checked;
    ctx.setDraft(draft);
    await ctx.onLiveSync(draft);
    ctx.rerender();
  });
  document.getElementById("st2-txt-shadow")?.addEventListener("change", async (e) => {
    const t = getSelTxt();
    if (!t) return;
    t.shadow = (e.target as HTMLInputElement).checked;
    ctx.setDraft(draft);
    await ctx.onLiveSync(draft);
    ctx.rerender();
  });
  document.getElementById("st2-txt-pill")?.addEventListener("change", async (e) => {
    const t = getSelTxt();
    if (!t) return;
    t.bg_pill = (e.target as HTMLInputElement).checked;
    ctx.setDraft(draft);
    await ctx.onLiveSync(draft);
    ctx.rerender();
  });

  // Auto info sticker
  const auto = draft.auto_sticker || { ...DEFAULT_AUTO_STICKER };
  draft.auto_sticker = auto;
  const syncAuto = async () => {
    ctx.setDraft(draft);
    await ctx.onLiveSync(draft);
    ctx.rerender();
  };
  document.getElementById("st2-auto-en")?.addEventListener("change", (e) => {
    auto.enabled = (e.target as HTMLInputElement).checked;
    syncAuto();
  });
  document.getElementById("st2-auto-preset")?.addEventListener("change", (e) => {
    auto.preset = (e.target as HTMLSelectElement).value as any;
    syncAuto();
  });
  document.getElementById("st2-auto-color")?.addEventListener("change", (e) => {
    auto.color = (e.target as HTMLInputElement).value;
    syncAuto();
  });
  document.getElementById("st2-auto-scale")?.addEventListener("change", (e) => {
    auto.scale = parseFloat((e.target as HTMLInputElement).value) || 1.0;
    syncAuto();
  });
  document.getElementById("st2-auto-title")?.addEventListener("change", (e) => {
    auto.show_title = (e.target as HTMLInputElement).checked;
    syncAuto();
  });
  document.getElementById("st2-auto-artist")?.addEventListener("change", (e) => {
    auto.show_artist = (e.target as HTMLInputElement).checked;
    syncAuto();
  });
  document.getElementById("st2-auto-date")?.addEventListener("change", (e) => {
    auto.show_date = (e.target as HTMLInputElement).checked;
    syncAuto();
  });

  // ===== Sticker Tab =====
  document.querySelectorAll<HTMLElement>("[data-st2-stk-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      ps.stickerCategory = btn.dataset.st2StkCat!;
      const firstPack = BUILTIN_STICKER_PACKS.find((p) => p.category === ps.stickerCategory);
      if (firstPack) ps.stickerPackId = firstPack.id;
      ps.stickerPage = 0;
      ctx.rerender();
    });
  });
  document.querySelectorAll<HTMLElement>("[data-st2-stk-pack]").forEach((btn) => {
    btn.addEventListener("click", () => {
      ps.stickerPackId = btn.dataset.st2StkPack!;
      ps.stickerPage = 0;
      ctx.rerender();
    });
  });
  document.getElementById("st2-stk-prev")?.addEventListener("click", () => {
    ps.stickerPage = Math.max(0, ps.stickerPage - 1);
    ctx.rerender();
  });
  document.getElementById("st2-stk-next")?.addEventListener("click", () => {
    ps.stickerPage += 1;
    ctx.rerender();
  });
  document.querySelectorAll<HTMLElement>("[data-st2-pick-stk]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const src = btn.dataset.st2PickStk!;
      const item: StudioStickerItem = {
        id: `stk_${Date.now()}_${Math.floor(Math.random() * 999)}`,
        src,
        x: 74,
        y: 26,
        size: 74,
        rotation: 0,
        opacity: 1.0,
        animation: "wiggle",
        entrance: "pop_in",
        border_width: 2,
        border_color: "#ffffff",
        bg_style: "none",
      };
      draft.stickers = [...(draft.stickers || []), item];
      ps.selectedLayer = { kind: "sticker", id: item.id };
      ctx.setDraft(draft);
      await ctx.onLiveSync(draft);
      ctx.rerender();
    });
  });
  const cstkIn = document.getElementById("st2-custom-stk-file") as HTMLInputElement | null;
  document.getElementById("st2-add-custom-stk")?.addEventListener("click", () => cstkIn?.click());
  cstkIn?.addEventListener("change", async () => {
    const file = cstkIn.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || "");
      if (!dataUrl.startsWith("data:image/")) return;
      const item: CustomStickerAsset = {
        id: `cstk_${Date.now()}`,
        name: file.name.replace(/\.[^.]+$/, ""),
        src: dataUrl,
        created_at: new Date().toISOString(),
      };
      const updated = await invoke<CustomStickerAsset[]>("add_custom_sticker_cmd", { item });
      ctx.setCustomStickers(updated);
      ctx.toast("내 이모티콘이 추가되었습니다!");
      ctx.rerender();
    };
    reader.readAsDataURL(file);
  });
  document.querySelectorAll<HTMLElement>("[data-st2-del-cstk]").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const updated = await invoke<CustomStickerAsset[]>("delete_custom_sticker_cmd", {
        id: btn.dataset.st2DelCstk!,
      });
      ctx.setCustomStickers(updated);
      ctx.rerender();
    });
  });

  // ===== Preset Tab =====
  document.querySelectorAll<HTMLElement>("[data-st2-apply-preset]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.st2ApplyPreset!;
      const pr = [...BUILTIN_THEME_PRESETS, ...ctx.userPresets].find((p) => p.id === id);
      if (!pr) return;
      draft.frame_style = pr.frame_style;
      draft.music_reactive_frame = pr.music_reactive_frame;
      draft.font_family = pr.font_family;
      draft.accent_color = pr.accent_color;
      draft.effects = pr.effects.map((e) => ({ ...e, id: `eff_${Date.now()}_${Math.random()}` }));
      draft.texts = pr.texts.map((t) => ({ ...t, id: `txt_${Date.now()}_${Math.random()}` }));
      draft.auto_sticker = { ...DEFAULT_AUTO_STICKER, ...pr.auto_sticker };
      draft.stickers = pr.stickers.map((s) => ({ ...s, id: `stk_${Date.now()}_${Math.random()}` }));
      if (pr.sample_photo && (draft.photos.length === 0 || draft.photos[0].startsWith("/studio_samples/"))) {
        draft.photos = [pr.sample_photo];
        draft.thumbnail = pr.sample_photo;
      }
      ctx.setDraft(draft);
      await ctx.onLiveSync(draft);
      ctx.toast(`테마 프리셋 적용: ${pr.name}`);
      ctx.rerender();
    });
  });
  document.getElementById("st2-pr-name")?.addEventListener("input", (e) => {
    ps.presetNameInput = (e.target as HTMLInputElement).value;
  });
  document.getElementById("st2-pr-cat")?.addEventListener("change", (e) => {
    ps.presetCatInput = (e.target as HTMLSelectElement).value;
  });
  document.getElementById("st2-save-preset")?.addEventListener("click", async () => {
    const name = ps.presetNameInput.trim();
    if (!name) {
      ctx.toast("저장할 테마 프리셋 이름을 입력해 주세요.");
      return;
    }
    const preset: StudioThemePreset = {
      id: `preset_${Date.now()}`,
      name,
      category: ps.presetCatInput || "내 테마",
      frame_style: draft.frame_style || "none",
      music_reactive_frame: Boolean(draft.music_reactive_frame),
      font_family: draft.font_family,
      accent_color: draft.accent_color,
      effects: draft.effects || [],
      texts: draft.texts || [],
      auto_sticker: draft.auto_sticker || { ...DEFAULT_AUTO_STICKER },
      stickers: draft.stickers || [],
      created_at: new Date().toISOString(),
    };
    const list = await invoke<StudioThemePreset[]>("save_studio_preset_cmd", { preset });
    ctx.setUserPresets(list);
    ps.presetNameInput = "";
    ctx.toast(`나만의 테마 프리셋 저장: ${name}`);
    ctx.rerender();
  });
  document.querySelectorAll<HTMLElement>("[data-st2-del-preset]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const list = await invoke<StudioThemePreset[]>("delete_studio_preset_cmd", {
        presetId: btn.dataset.st2DelPreset!,
      });
      ctx.setUserPresets(list);
      ctx.toast("테마 프리셋을 삭제했습니다.");
      ctx.rerender();
    });
  });
}

export function cleanupStudioPreview() {
  stopStudioEffectsLoop(document.getElementById("studio-preview-canvas") as HTMLCanvasElement | null);
}
