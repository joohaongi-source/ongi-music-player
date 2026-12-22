import { BuiltinSkinDef } from "./skins";
import { renderSignatureStage } from "./signatureSkins";
import { CustomPhotoSkin, PlaybackState, TrackRecord } from "./types";

export function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

export interface StageRenderContext {
  skin: BuiltinSkinDef;
  customSkin: CustomPhotoSkin | null;
  playback: PlaybackState;
  track: TrackRecord | null;
  coverUrl: string | null;
  discAngleDeg: number;
  needleDragging: boolean;
  needlePreviewSec: number | null;
  reducedMotion: boolean;
  lightweightMode: boolean;
  slideshowIndex: number;
  freeEditMode: boolean;
  currentLyricText: string;
}

export function renderStageHTML(ctx: StageRenderContext): string {
  if (ctx.customSkin) {
    return renderPhotoSkinStage(ctx, ctx.customSkin);
  }
  if (ctx.skin.hardwareMode && ctx.skin.hardwareMode.startsWith("sig:")) {
    return renderSignatureStage(ctx, ctx.skin.hardwareMode);
  }
  switch (ctx.skin.hardwareMode) {
    case "vinyl":
      return renderVinylStage(ctx, null, false, true);
    case "cassette":
      return renderCassetteStage(ctx);
    case "hifi":
      return renderHiFiStage(ctx);
    case "openreel":
      return renderOpenReelStage(ctx);
    default:
      return renderStandardStage(ctx);
  }
}

function vuAngle(level: number): number {
  const clamped = Math.max(0, Math.min(1, level * 1.4));
  return -42 + clamped * 84;
}

function renderVUPair(pb: PlaybackState): string {
  const lAng = vuAngle(pb.vu_left);
  const rAng = vuAngle(pb.vu_right);
  return `
    <div class="vu-pair" aria-label="아날로그 VU 미터">
      <div class="vu-box">
        <div class="vu-scale"><span>-20</span><span>-7</span><span>0</span><span class="red">+3</span></div>
        <div class="vu-needle" id="vu-needle-l" style="transform: rotate(${lAng.toFixed(1)}deg)"></div>
      </div>
      <div class="vu-box">
        <div class="vu-scale"><span>-20</span><span>-7</span><span>0</span><span class="red">+3</span></div>
        <div class="vu-needle" id="vu-needle-r" style="transform: rotate(${rAng.toFixed(1)}deg)"></div>
      </div>
    </div>
  `;
}

function renderSpectrum(pb: PlaybackState): string {
  const base = pb.playing ? (pb.vu_left + pb.vu_right) * 0.5 : 0.04;
  const bars = Array.from({ length: 16 }, (_, i) => {
    const wave = pb.playing
      ? Math.abs(Math.sin(pb.position_sec * 7 + i * 0.65)) * 0.7 + 0.3
      : 0.1;
    const h = Math.max(4, Math.min(36, Math.round(base * 48 * wave + 4)));
    return `<div class="spectrum-bar" style="height:${h}px"></div>`;
  }).join("");
  return `<div class="spectrum-bars" aria-label="음악 스펙트럼">${bars}</div>`;
}

function renderVinylStage(
  ctx: StageRenderContext,
  photoUrl: string | null,
  isPictureDisc: boolean,
  spinPhoto: boolean
): string {
  const pb = ctx.playback;
  const ratio = pb.duration_sec > 0 ? Math.max(0, Math.min(1, pb.position_sec / pb.duration_sec)) : 0;
  // Tonearm angle: resting = 10 deg (off disc), outer LP groove = 44 deg, inner groove = 65 deg
  let armDeg = 10;
  if (ctx.needleDragging && ctx.needlePreviewSec !== null && pb.duration_sec > 0) {
    const pr = Math.max(0, Math.min(1, ctx.needlePreviewSec / pb.duration_sec));
    armDeg = 44 + pr * 21;
  } else if (pb.playing || pb.paused) {
    armDeg = 44 + ratio * 21;
  }

  const labelImg = photoUrl || ctx.coverUrl;
  const discTransform =
    ctx.reducedMotion || ctx.lightweightMode || (isPictureDisc && !spinPhoto)
      ? "rotate(0deg)"
      : `rotate(${ctx.discAngleDeg.toFixed(1)}deg)`;
  const dialDeg = -135 + pb.volume * 270;

  return `
    <div class="vinyl-plinth" data-testid="vinyl-turntable">
      ${
        ctx.needleDragging && ctx.needlePreviewSec !== null
          ? `<div class="needle-preview-badge">예상 위치: ${formatTime(ctx.needlePreviewSec)} / ${formatTime(pb.duration_sec)} (놓으면 이동 · Esc 취소)</div>`
          : ""
      }
      <div class="vinyl-platter-wrap">
        <div class="vinyl-disc" id="vinyl-disc" style="transform:${discTransform}; ${
          isPictureDisc && photoUrl
            ? `background-image:url('${photoUrl}'); background-size:cover; background-position:center;`
            : ""
        }">
          ${
            !isPictureDisc
              ? `<div class="vinyl-label">
                  ${
                    labelImg
                      ? `<img src="${labelImg}" alt="앨범 표지" />`
                      : `<span class="vinyl-label-text">ONGI<br/>VINYL</span>`
                  }
                 </div>`
              : `<div class="vinyl-label" style="width:22%;height:22%;background:rgba(20,16,14,0.65)"><span class="vinyl-label-text">ONGI</span></div>`
          }
          <div class="vinyl-spindle"></div>
        </div>
      </div>

      <div class="tonearm-assembly" title="${pb.seekable ? "레코드 바늘을 좌우로 끌어 원하는 구간으로 이동 (Esc 취소)" : "탐색 불가 음원"}">
        <div class="tonearm-base">
          <div class="tonearm-pivot ${ctx.needleDragging ? "dragging" : ""}" id="tonearm-pivot" style="transform: rotate(${armDeg.toFixed(1)}deg)">
            <div class="tonearm-counterweight"></div>
            <div class="tonearm-rod" id="tonearm-handle" data-seekable="${pb.seekable ? "1" : "0"}">
              <div class="tonearm-headshell">
                <div class="tonearm-stylus"></div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="tonearm-zone">
        <div style="width:100%; display:flex; flex-direction:column; gap:6px; margin-top:auto;">
          ${renderVUPair(pb)}
          <div class="rotary-dial-wrap" style="justify-content:space-between;">
            <div style="display:flex; align-items:center; gap:6px;">
              <div class="rotary-dial" id="vinyl-vol-dial" tabindex="0" title="드래그·휠·방향키로 음량 조절" style="transform: rotate(${dialDeg.toFixed(0)}deg)">
                <div class="rotary-dial-mark"></div>
              </div>
              <div>
                <div style="font-size:9px; color:var(--muted);">VOL</div>
                <div style="font-size:12px; font-weight:700;" id="dial-vol-num">${Math.round(pb.volume * 100)}%</div>
              </div>
            </div>
            <span class="badge">${pb.playing ? "33⅓" : pb.paused ? "PAUSE" : "READY"}</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderCassetteStage(ctx: StageRenderContext): string {
  const pb = ctx.playback;
  const ratio = pb.duration_sec > 0 ? Math.max(0, Math.min(1, pb.position_sec / pb.duration_sec)) : 0;
  const leftSize = Math.round(104 - ratio * 46);
  const rightSize = Math.round(58 + ratio * 46);
  const rot = ctx.reducedMotion || ctx.lightweightMode ? 0 : ctx.discAngleDeg * 1.4;
  return `
    <div class="cassette-deck" data-testid="cassette-deck">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <span class="badge accent">ONGI C-90 CHROME</span>
        <span style="font-size:12px; color:var(--muted);">${ctx.track ? ctx.track.title : "테이프를 넣어주세요"}</span>
      </div>
      <div class="cassette-window">
        <div class="tape-reel-wrap">
          <div class="tape-pack" style="width:${leftSize}px; height:${leftSize}px;"></div>
          <div class="tape-hub" id="cassette-reel-l" style="transform:rotate(${rot.toFixed(1)}deg)"></div>
        </div>
        <div style="text-align:center;">
          <div style="font-size:11px; color:#b8bec8;">잔량 ${Math.round((1 - ratio) * 100)}%</div>
          <div style="font-family:Consolas,monospace; font-size:15px; margin-top:4px;">${formatTime(pb.position_sec)}</div>
        </div>
        <div class="tape-reel-wrap">
          <div class="tape-pack" style="width:${rightSize}px; height:${rightSize}px;"></div>
          <div class="tape-hub" id="cassette-reel-r" style="transform:rotate(${rot.toFixed(1)}deg)"></div>
        </div>
      </div>
      ${renderVUPair(pb)}
    </div>
  `;
}

function renderHiFiStage(ctx: StageRenderContext): string {
  const pb = ctx.playback;
  const dialDeg = -135 + pb.volume * 270;
  return `
    <div class="hifi-deck" data-testid="hifi-deck">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <strong style="letter-spacing:1.4px; font-size:13px;">ONGI REFERENCE AMPLIFIER · A-100</strong>
        <span style="font-size:11px; font-weight:700;">${pb.sample_rate / 1000} kHz · ${pb.codec_name || "PCM"}</span>
      </div>
      <div class="hifi-display">
        <div>
          <div style="font-size:14px; font-weight:700;">${ctx.track ? ctx.track.title : "NO DISC"}</div>
          <div style="font-size:11px; opacity:0.8;">${ctx.track ? ctx.track.artist : "ONGI HI-FI"}</div>
        </div>
        <div style="font-size:18px; font-weight:700;">${formatTime(pb.position_sec)} / ${formatTime(pb.duration_sec)}</div>
      </div>
      ${renderVUPair(pb)}
      <div style="display:flex; justify-content:space-between; align-items:center; gap:12px;">
        ${renderSpectrum(pb)}
        <div class="rotary-dial-wrap">
          <div class="rotary-dial" id="vinyl-vol-dial" style="transform:rotate(${dialDeg.toFixed(0)}deg)"><div class="rotary-dial-mark"></div></div>
          <strong>${Math.round(pb.volume * 100)}%</strong>
        </div>
      </div>
    </div>
  `;
}

function renderOpenReelStage(ctx: StageRenderContext): string {
  const pb = ctx.playback;
  const ratio = pb.duration_sec > 0 ? Math.max(0, Math.min(1, pb.position_sec / pb.duration_sec)) : 0;
  const leftTape = Math.round(142 - ratio * 66);
  const rightTape = Math.round(76 + ratio * 66);
  const rot = ctx.reducedMotion || ctx.lightweightMode ? 0 : ctx.discAngleDeg * 0.9;
  return `
    <div class="openreel-deck" data-testid="openreel-deck">
      <div class="openreel-reels">
        <div class="metal-reel" id="openreel-l" style="transform:rotate(${rot.toFixed(1)}deg)">
          <div class="metal-reel-tape" style="width:${leftTape}px; height:${leftTape}px;"></div>
          <div class="metal-reel-spokes"></div>
        </div>
        <div class="metal-reel" id="openreel-r" style="transform:rotate(${rot.toFixed(1)}deg)">
          <div class="metal-reel-tape" style="width:${rightTape}px; height:${rightTape}px;"></div>
          <div class="metal-reel-spokes"></div>
        </div>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center; font-size:12px; color:var(--muted);">
        <span>7.5 IPS · STEREO MASTER</span>
        <span>${formatTime(pb.position_sec)} / ${formatTime(pb.duration_sec)}</span>
      </div>
      ${renderVUPair(pb)}
    </div>
  `;
}

function renderStandardStage(ctx: StageRenderContext): string {
  const pb = ctx.playback;
  return `
    <div class="album-showcase">
      <div class="album-art-card">
        ${
          ctx.coverUrl
            ? `<img src="${ctx.coverUrl}" alt="앨범 표지" />`
            : `<div style="text-align:center; padding:16px;">
                 <div style="font-size:38px; opacity:0.8;">♫</div>
                 <div style="font-weight:700; margin-top:8px; letter-spacing:1px;">ONGI</div>
                 <div style="font-size:11px; color:var(--muted); margin-top:4px;">${ctx.skin.name}</div>
               </div>`
        }
      </div>
      ${renderSpectrum(pb)}
      ${
        ctx.currentLyricText
          ? `<div style="font-size:13.5px; color:var(--accent); font-weight:600; text-align:center; max-width:90%;">${ctx.currentLyricText}</div>`
          : ""
      }
    </div>
  `;
}

function renderPhotoSkinStage(ctx: StageRenderContext, cs: CustomPhotoSkin): string {
  const photos = cs.photos.length > 0 ? cs.photos : [];
  const activePhoto = photos.length > 0 ? photos[ctx.slideshowIndex % photos.length] : null;
  const tf = cs.transform;
  const imgFilter = `brightness(${tf.brightness}) contrast(${tf.contrast}) blur(${tf.blur_px}px)`;
  const imgTransform = `translate(${tf.offset_x}px, ${tf.offset_y}px) scale(${tf.zoom}) rotate(${tf.rotation}deg) scaleX(${tf.flip_h ? -1 : 1})`;
  const imgStyle = `object-fit:${tf.fit_mode}; filter:${imgFilter}; transform:${imgTransform}; opacity:${Math.max(0.85, tf.bg_opacity)};`;
  const gradStyle = `background: linear-gradient(180deg, rgba(0,0,0,0.04) 0%, rgba(0,0,0,${(tf.gradient_strength * 0.52).toFixed(2)}) 100%);`;

  if (cs.template_id === "photo-04-vinyl") {
    return renderVinylStage(ctx, activePhoto, false, true);
  }
  if (cs.template_id === "photo-05-picturedisc") {
    return renderVinylStage(ctx, activePhoto, true, tf.spin_picture_disc);
  }
  if (cs.template_id === "photo-06-cd") {
    const rot = ctx.reducedMotion || ctx.lightweightMode ? 0 : ctx.discAngleDeg;
    return `
      <div class="photo-stage" style="align-items:center; justify-content:center; background:${cs.dominant_color};">
        <div class="cd-jewel-case">
          <div class="cd-disc" id="vinyl-disc" style="transform:rotate(${rot.toFixed(1)}deg)">
            ${activePhoto ? `<img src="${activePhoto}" style="filter:${imgFilter}" alt="CD 표지" />` : ""}
            <div class="cd-hole"></div>
          </div>
        </div>
      </div>
    `;
  }
  if (cs.template_id === "photo-02-frame") {
    return `
      <div class="photo-stage" style="background:linear-gradient(145deg, ${cs.dominant_color}, #181614); align-items:center; justify-content:center;">
        <div class="photo-frame-card">
          ${activePhoto ? `<img src="${activePhoto}" style="filter:${imgFilter}" alt="포토 액자" />` : `<div style="width:220px;height:160px;display:flex;align-items:center;justify-content:center;color:#555;">사진 없음</div>`}
        </div>
      </div>
    `;
  }
  if (cs.template_id === "photo-03-glass") {
    return `
      <div class="photo-stage">
        ${activePhoto ? `<div class="photo-bg-layer"><img src="${activePhoto}" style="${imgStyle}" alt="배경" /></div>` : ""}
        <div class="photo-gradient-layer" style="${gradStyle}"></div>
        <div class="photo-glass-overlay" style="background:${cs.panel_bg}; color:${cs.text_color};">
          ${renderSpectrum(ctx.playback)}
        </div>
      </div>
    `;
  }
  if (cs.template_id === "photo-07-album") {
    return `
      <div class="photo-stage" style="flex-direction:row; align-items:stretch; background:${cs.dominant_color}; color:${cs.text_color};">
        <div style="flex:1.15; overflow:hidden; position:relative;">
          ${activePhoto ? `<img src="${activePhoto}" style="width:100%;height:100%;${imgStyle}" alt="앨범 커버" />` : ""}
        </div>
        <div style="flex:0.85; padding:14px; display:flex; flex-direction:column; justify-content:center; gap:10px; background:${cs.panel_bg};">
          ${ctx.track ? `<div style="font-size:15px; font-weight:700;">${ctx.track.title}</div><div style="font-size:12px; opacity:0.85;">${ctx.track.artist}</div>` : ""}
          ${renderVUPair(ctx.playback)}
        </div>
      </div>
    `;
  }
  if (cs.template_id === "photo-08-mini") {
    return `
      <div class="photo-stage" style="align-items:center; justify-content:center; background:${cs.dominant_color};">
        <div class="photo-glass-overlay" style="display:flex; align-items:center; gap:12px; background:${cs.panel_bg}; color:${cs.text_color}; max-width:400px; width:92%;">
          ${activePhoto ? `<img src="${activePhoto}" style="width:72px;height:72px;border-radius:10px;object-fit:cover;" alt="미니 사진" />` : ""}
          <div style="flex:1; min-width:0;">
            <div style="font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${ctx.track ? ctx.track.title : ""}</div>
            <div style="font-size:12px; opacity:0.8;">${ctx.track ? ctx.track.artist : ""}</div>
            <div style="font-size:11px; margin-top:4px;">${formatTime(ctx.playback.position_sec)} / ${formatTime(ctx.playback.duration_sec)}</div>
          </div>
        </div>
      </div>
    `;
  }
  if (cs.template_id === "photo-10-free") {
    const widgetsHtml = cs.free_widgets
      .filter((w) => w.visible)
      .map((w) => {
        let inner = w.label;
        if (w.id === "album_img") {
          inner = activePhoto
            ? `<img src="${activePhoto}" style="width:100%;height:100%;object-fit:cover;border-radius:6px;" />`
            : "♫";
        } else if (w.id === "title") {
          inner = `<strong style="font-size:15px;">${ctx.track ? ctx.track.title : cs.name}</strong>`;
        } else if (w.id === "artist") {
          inner = `<span>${ctx.track ? ctx.track.artist : "아티스트"}</span>`;
        } else if (w.id === "time") {
          inner = `<span>${formatTime(ctx.playback.position_sec)} / ${formatTime(ctx.playback.duration_sec)}</span>`;
        } else if (w.id === "vu_meter") {
          inner = renderVUPair(ctx.playback);
        } else if (w.id === "spectrum") {
          inner = renderSpectrum(ctx.playback);
        } else if (w.id === "lyrics") {
          inner = `<span style="font-size:12px;">${ctx.currentLyricText || "가사 표시 영역"}</span>`;
        } else if (w.id === "play_pause") {
          inner = ctx.playback.playing ? "⏸" : "▶";
        } else if (w.id === "prev_next") {
          inner = "⏮  ·  ⏭";
        } else if (w.id === "seekbar") {
          const pct = ctx.playback.duration_sec > 0 ? (ctx.playback.position_sec / ctx.playback.duration_sec) * 100 : 0;
          inner = `<div style="width:100%;height:6px;background:rgba(255,255,255,0.25);border-radius:4px;"><div style="width:${pct.toFixed(1)}%;height:100%;background:${cs.accent_color};border-radius:4px;"></div></div>`;
        } else if (w.id === "volume") {
          inner = `🔊 ${Math.round(ctx.playback.volume * 100)}%`;
        } else if (w.id === "favorite") {
          inner = ctx.track?.favorite ? "★" : "☆";
        }
        return `
          <div class="free-widget ${ctx.freeEditMode ? "edit-mode" : ""} ${w.locked ? "locked" : ""}"
               data-widget-id="${w.id}"
               style="left:${w.x}px; top:${w.y}px; width:${w.w}px; height:${w.h}px; opacity:${w.opacity}; background:${cs.panel_bg}; color:${cs.text_color};">
            ${inner}
            ${ctx.freeEditMode && !w.locked ? `<div class="free-resize-handle" data-resize-id="${w.id}"></div>` : ""}
          </div>
        `;
      })
      .join("");

    return `
      <div class="photo-stage">
        ${activePhoto ? `<div class="photo-bg-layer"><img src="${activePhoto}" style="${imgStyle}" alt="자유배치 배경" /></div>` : ""}
        <div class="photo-gradient-layer" style="${gradStyle}"></div>
        <div class="free-layout-canvas" id="free-layout-canvas">${widgetsHtml}</div>
      </div>
    `;
  }

  // Default: 01 Full Background & 09 Slideshow (clean photo without filename clutter!)
  return `
    <div class="photo-stage">
      ${activePhoto ? `<div class="photo-bg-layer"><img src="${activePhoto}" style="${imgStyle}" alt="배경 사진" /></div>` : ""}
      <div class="photo-gradient-layer" style="${gradStyle}"></div>
      <div style="position:relative; z-index:2; padding:12px 16px; color:${cs.text_color}; display:flex; justify-content:center; align-items:flex-end;">
        ${renderSpectrum(ctx.playback)}
      </div>
    </div>
  `;
}
