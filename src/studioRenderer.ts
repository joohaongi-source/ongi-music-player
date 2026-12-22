import { CustomPhotoSkin, StudioEffectItem } from "./types";
import { EFFECT_CATALOG, ensureStudioSkinDefaults } from "./stickerCatalog";

export interface StudioRenderOptions {
  photoSrc: string;
  trackTitle?: string;
  trackArtist?: string;
  interactive?: boolean;
  isPlaying?: boolean;
  selectedLayer?: { kind: "sticker" | "text" | "effect" | "auto"; id: string } | null;
  canvasId?: string;
}

function esc(s: string): string {
  return (s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatToday(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}.${m}.${day}`;
}

function buildStickerOutlineFilter(bw: number, color: string): string {
  const baseShadow = "drop-shadow(0 2px 5px rgba(0,0,0,0.38))";
  if (!bw || bw <= 0) return baseShadow;
  const c = color || "#ffffff";
  const d = Math.max(1, Math.min(6, bw));
  const diag = +(d * 0.72).toFixed(1);
  return [
    `drop-shadow(${d}px 0 0 ${c})`,
    `drop-shadow(${-d}px 0 0 ${c})`,
    `drop-shadow(0 ${d}px 0 ${c})`,
    `drop-shadow(0 ${-d}px 0 ${c})`,
    `drop-shadow(${diag}px ${diag}px 0 ${c})`,
    `drop-shadow(${-diag}px ${diag}px 0 ${c})`,
    `drop-shadow(${diag}px ${-diag}px 0 ${c})`,
    `drop-shadow(${-diag}px ${-diag}px 0 ${c})`,
    baseShadow,
  ].join(" ");
}

export function renderStudioDecoratedStageHTML(
  rawSkin: CustomPhotoSkin,
  opts: StudioRenderOptions
): string {
  const skin = ensureStudioSkinDefaults(rawSkin);
  const frame = skin.frame_style || "none";
  const t = skin.transform;
  const imgFilter = `brightness(${t.brightness}) contrast(${t.contrast}) blur(${t.blur_px}px)`;
  const imgTransform = `translate(${t.offset_x}%, ${t.offset_y}%) scale(${t.zoom}) rotate(${t.rotation}deg) ${
    t.flip_h ? "scaleX(-1)" : ""
  }`;
  const fit = t.fit_mode === "contain" ? "contain" : "cover";
  const canvasId = opts.canvasId || "studio-fx-canvas";
  const photoHtml = opts.photoSrc
    ? `<img class="st-photo-img ${opts.interactive ? "is-photo-pan" : ""}" src="${opts.photoSrc}" alt="" draggable="false" style="object-fit:${fit};opacity:${t.bg_opacity};filter:${imgFilter};transform:${imgTransform}" />`
    : `<div class="st-photo-empty">사진을 불러오거나 샘플 배경을 선택하세요</div>`;
  const photoBoxInner = `
    ${photoHtml}
    <div class="st-photo-grad" style="opacity:${Math.max(0, Math.min(0.85, t.gradient_strength))}"></div>
    <canvas id="${esc(canvasId)}" class="st-fx-canvas"></canvas>`;

  // Frame-specific extra overlays
  let frameDecorHtml = "";
  if (frame === "tape") {
    frameDecorHtml = `
      <div class="st-tape st-tape-tl"></div>
      <div class="st-tape st-tape-tr"></div>
      <div class="st-tape st-tape-bl"></div>
      <div class="st-tape st-tape-br"></div>`;
  } else if (frame === "postcard") {
    frameDecorHtml = `
      <div class="st-postcard-mark">POST CARD · ONGI</div>
      <div class="st-postcard-stamp">♫</div>`;
  } else if (frame === "filmstrip") {
    frameDecorHtml = `
      <div class="st-film-rail st-film-left"></div>
      <div class="st-film-rail st-film-right"></div>`;
  }

  // Texts
  const textsHtml = (skin.texts || [])
    .map((item) => {
      const sel =
        opts.interactive &&
        opts.selectedLayer?.kind === "text" &&
        opts.selectedLayer.id === item.id;
      const cls = [
        "st-layer-item",
        "st-text-item",
        item.bg_pill ? "is-pill" : "",
        opts.interactive ? "is-draggable" : "",
        sel ? "is-selected" : "",
      ]
        .filter(Boolean)
        .join(" ");
      const shadow = item.shadow ? "0 1px 6px rgba(0,0,0,0.72)" : "none";
      return `<div class="${cls}" data-layer-kind="text" data-layer-id="${esc(item.id)}"
        style="left:${item.x}%;top:${item.y}%;font-size:${item.font_size}px;color:${esc(item.color)};font-family:${esc(item.font_family)};font-weight:${item.bold ? 700 : 400};text-shadow:${shadow}">
        ${esc(item.text)}
        ${sel && opts.interactive ? `<div class="st-del-handle" data-del-layer-kind="text" data-del-layer-id="${esc(item.id)}" title="삭제 (Del 또는 우클릭)">×</div>` : ""}
      </div>`;
    })
    .join("");

  // Auto info sticker
  let autoStickerHtml = "";
  const auto = skin.auto_sticker;
  if (auto && auto.enabled && auto.preset !== "none") {
    const sel = opts.interactive && opts.selectedLayer?.kind === "auto";
    const title = opts.trackTitle || "현재 재생 곡 제목";
    const artist = opts.trackArtist || "아티스트";
    const date = formatToday();
    const parts: string[] = [];
    if (auto.show_title) parts.push(`<div class="st-auto-title">${esc(title)}</div>`);
    if (auto.show_artist) parts.push(`<div class="st-auto-artist">${esc(artist)}</div>`);
    if (auto.show_date) parts.push(`<div class="st-auto-date">${date}</div>`);
    autoStickerHtml = `<div class="st-layer-item st-auto-sticker preset-${esc(auto.preset)} ${
      opts.interactive ? "is-draggable" : ""
    } ${sel ? "is-selected" : ""}" data-layer-kind="auto" data-layer-id="auto"
      style="left:${auto.x}%;top:${auto.y}%;transform:translate(-50%,-50%) scale(${auto.scale});color:${esc(
      auto.color
    )};font-family:${esc(skin.font_family)}">
      ${parts.join("")}
    </div>`;
  }

  // Stickers (with outline, bg_style, entrance, 9 animations, and interactive resize handle)
  const stickersHtml = (skin.stickers || [])
    .map((st) => {
      const sel =
        opts.interactive &&
        opts.selectedLayer?.kind === "sticker" &&
        opts.selectedLayer.id === st.id;
      const animCls = st.animation && st.animation !== "none" ? `st-anim-${st.animation}` : "";
      const entCls = st.entrance && st.entrance !== "none" ? `st-ent-${st.entrance}` : "";
      const bgCls = st.bg_style && st.bg_style !== "none" ? `st-stk-bg-${st.bg_style}` : "";
      const outlineFilter = buildStickerOutlineFilter(st.border_width || 0, st.border_color || "#ffffff");
      return `<div class="st-layer-item st-sticker-item ${bgCls} ${opts.interactive ? "is-draggable" : ""} ${
        sel ? "is-selected" : ""
      }" data-layer-kind="sticker" data-layer-id="${esc(st.id)}"
        style="left:${st.x}%;top:${st.y}%;width:${st.size}px;opacity:${st.opacity};transform:translate(-50%,-50%) rotate(${st.rotation}deg)">
        <div class="st-stk-ent-wrap ${entCls}">
          <img class="st-sticker-img ${animCls}" src="${esc(st.src)}" alt="" draggable="false" style="filter:${outlineFilter}" />
        </div>
        ${sel && opts.interactive ? `<div class="st-del-handle" data-del-layer-kind="sticker" data-del-layer-id="${esc(st.id)}" title="삭제 (Del 또는 우클릭)">×</div>` : ""}
        ${sel && opts.interactive ? `<div class="st-resize-handle" data-resize-stk="${esc(st.id)}" title="끌어서 크기 조절">↘</div>` : ""}
      </div>`;
    })
    .join("");

  // Only show position handle for positional effects (stars, fireworks, lens_flare)!
  const positionalKinds = new Set(EFFECT_CATALOG.filter((c) => c.positional).map((c) => c.kind));
  const effectHandlesHtml = opts.interactive
    ? (skin.effects || [])
        .filter((e) => e.enabled && positionalKinds.has(e.kind))
        .map((e) => {
          const sel = opts.selectedLayer?.kind === "effect" && opts.selectedLayer.id === e.id;
          const icon = EFFECT_CATALOG.find((c) => c.kind === e.kind)?.icon || "✦";
          return `<div class="st-layer-item st-effect-handle is-draggable ${sel ? "is-selected" : ""}"
            data-layer-kind="effect" data-layer-id="${esc(e.id)}"
            style="left:${e.x}%;top:${e.y}%" title="드래그해 이동 · 우클릭/Del로 삭제">${icon}${
            sel ? `<div class="st-del-handle" data-del-layer-kind="effect" data-del-layer-id="${esc(e.id)}" title="삭제 (Del)">×</div>` : ""
          }</div>`;
        })
        .join("")
    : "";

  return `
    <div class="st-stage st-frame-${esc(frame)} ${skin.music_reactive_frame ? "st-music-frame" : ""}" style="--st-accent:${esc(
    skin.accent_color || "#e68a5c"
  )};font-family:${esc(skin.font_family)}">
      <div class="st-frame-outer">
        <div class="st-photo-box">
          ${photoBoxInner}
        </div>
        ${frameDecorHtml}
        <div class="st-layers-root">
          ${textsHtml}
          ${autoStickerHtml}
          ${stickersHtml}
          ${effectHandlesHtml}
        </div>
      </div>
    </div>
  `;
}

// ===== Upgraded High-Quality Canvas Effect Engine =====
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  a: number;
  phase: number;
  rot: number;
  rotSpeed: number;
  depth: number; // 0.3..1.0 for parallax perspective
  hue: number;
  isCrystal: boolean;
}

const activeLoops = new WeakMap<HTMLCanvasElement, number>();

export function stopStudioEffectsLoop(canvas: HTMLCanvasElement | null) {
  if (!canvas) return;
  const raf = activeLoops.get(canvas);
  if (raf) {
    cancelAnimationFrame(raf);
    activeLoops.delete(canvas);
  }
}

function drawSixPointSnowflake(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rot: number,
  alpha: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.strokeStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
  ctx.lineWidth = Math.max(0.8, r * 0.16);
  ctx.lineCap = "round";
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -r);
    // Tiny side crystal branches
    ctx.moveTo(0, -r * 0.55);
    ctx.lineTo(-r * 0.28, -r * 0.78);
    ctx.moveTo(0, -r * 0.55);
    ctx.lineTo(r * 0.28, -r * 0.78);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSoftFlake(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, alpha: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(255,255,255,${alpha.toFixed(2)})`);
  g.addColorStop(0.55, `rgba(240,248,255,${(alpha * 0.55).toFixed(2)})`);
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function drawDiamondSparkle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  alpha: number,
  tint: string
) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  // Soft outer glow
  const g = ctx.createRadialGradient(x, y, 0, x, y, size * 1.4);
  g.addColorStop(0, `rgba(255,255,245,${(alpha * 0.85).toFixed(2)})`);
  g.addColorStop(0.4, tint.replace("ALPHA", (alpha * 0.35).toFixed(2)));
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, size * 1.4, 0, Math.PI * 2);
  ctx.fill();

  // Sharp 4-point star flare
  ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
  ctx.beginPath();
  ctx.moveTo(x, y - size * 1.6);
  ctx.quadraticCurveTo(x + size * 0.14, y - size * 0.14, x + size * 1.6, y);
  ctx.quadraticCurveTo(x + size * 0.14, y + size * 0.14, x, y + size * 1.6);
  ctx.quadraticCurveTo(x - size * 0.14, y + size * 0.14, x - size * 1.6, y);
  ctx.quadraticCurveTo(x - size * 0.14, y - size * 0.14, x, y - size * 1.6);
  ctx.fill();
  ctx.restore();
}

function drawFivePointStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  outerR: number,
  rot: number,
  alpha: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalCompositeOperation = "lighter";
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, outerR * 1.6);
  g.addColorStop(0, `rgba(255,240,170,${(alpha * 0.9).toFixed(2)})`);
  g.addColorStop(1, "rgba(255,210,90,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, outerR * 1.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = `rgba(255,245,195,${alpha.toFixed(2)})`;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : outerR * 0.44;
    const ang = (i * Math.PI) / 5 - Math.PI / 2;
    if (i === 0) ctx.moveTo(Math.cos(ang) * r, Math.sin(ang) * r);
    else ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function startStudioEffectsLoop(
  canvas: HTMLCanvasElement | null,
  rawSkin: CustomPhotoSkin,
  getAudioLevel: () => { bass: number; level: number; playing: boolean }
) {
  if (!canvas) return;
  stopStudioEffectsLoop(canvas);
  const skin = ensureStudioSkinDefaults(rawSkin);
  const effects = (skin.effects || []).filter((e) => e.enabled);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const hasMusicSticker = (skin.stickers || []).some((s) => s.animation === "music_pulse");
  if (effects.length === 0 && !skin.music_reactive_frame && !hasMusicSticker) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    return;
  }

  const pools = new Map<string, Particle[]>();
  const ensurePool = (eff: StudioEffectItem, count: number): Particle[] => {
    let arr = pools.get(eff.id);
    if (!arr || arr.length !== count) {
      arr = [];
      for (let i = 0; i < count; i++) {
        const depth = 0.35 + Math.random() * 0.65;
        arr.push({
          x: Math.random(),
          y: Math.random(),
          vx: (Math.random() - 0.5) * 0.35,
          vy: 0.3 + Math.random() * 0.75,
          r: 2.0 + Math.random() * 4.5,
          a: 0.35 + Math.random() * 0.65,
          phase: Math.random() * Math.PI * 2,
          rot: Math.random() * Math.PI * 2,
          rotSpeed: (Math.random() - 0.5) * 1.4,
          depth,
          hue: Math.floor(Math.random() * 360),
          isCrystal: Math.random() > 0.42,
        });
      }
      pools.set(eff.id, arr);
    }
    return arr;
  };

  let lastTs = 0;
  const frameStep = (ts: number) => {
    if (!canvas.isConnected) {
      activeLoops.delete(canvas);
      return;
    }
    // 최소화·숨김 상태일 때는 그리기 중지(CPU/GPU 절전)
    if (document.hidden) {
      window.setTimeout(() => {
        if (canvas.isConnected) {
          activeLoops.set(canvas, requestAnimationFrame(frameStep));
        }
      }, 500);
      return;
    }
    if (ts - lastTs < 33) {
      activeLoops.set(canvas, requestAnimationFrame(frameStep));
      return;
    }
    const dt = Math.min(0.06, (ts - lastTs) / 1000 || 0.033);
    lastTs = ts;

    const rect = canvas.getBoundingClientRect();
    const cw = Math.max(120, Math.round(rect.width));
    const ch = Math.max(80, Math.round(rect.height));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }

    const audio = getAudioLevel();
    const pulse = audio.playing ? Math.min(1, audio.bass * 1.15 + audio.level * 0.45) : 0;

    const stage = canvas.closest(".st-stage") as HTMLElement | null;
    if (stage) {
      stage.style.setProperty("--st-pulse", pulse.toFixed(3));
    }

    ctx.clearRect(0, 0, cw, ch);

    for (const eff of effects) {
      const react = eff.music_reactive ? 1 + pulse * 0.75 : 1;
      const alphaBase = Math.max(0.12, Math.min(1, eff.intensity * (eff.music_reactive ? 0.78 + pulse * 0.5 : 1)));
      const cx = (eff.x / 100) * cw;
      const cy = (eff.y / 100) * ch;
      const variant = eff.style_variant || "";

      if (eff.kind === "snow") {
        // Full-frame realistic snowflakes (6-point crystals + soft fluffy flakes with depth)
        const count =
          variant === "light"
            ? Math.round(24 * eff.intensity + 10)
            : variant === "heavy"
            ? Math.round(32 * eff.intensity + 16)
            : Math.round(34 * eff.intensity + 14);
        const pts = ensurePool(eff, count);
        for (const p of pts) {
          const speedMul = variant === "heavy" ? 0.16 : variant === "light" ? 0.11 : 0.14;
          p.y += p.vy * p.depth * dt * speedMul * react;
          p.x += Math.sin(ts * 0.0012 * p.depth + p.phase) * dt * 0.045;
          p.rot += p.rotSpeed * dt;
          if (p.y > 1.08) { p.y = -0.08; p.x = Math.random(); }
          if (p.x < -0.05) p.x = 1.05;
          if (p.x > 1.05) p.x = -0.05;

          const px = p.x * cw;
          const py = p.y * ch;
          const sizeMul =
            variant === "light"
              ? 0.55
              : variant === "heavy"
              ? 1.35
              : p.depth > 0.68
              ? 1.15
              : 0.6;
          const rad = (2.4 + p.r * 0.9) * sizeMul * eff.scale;
          const al = alphaBase * (0.45 + p.depth * 0.55);

          if ((variant === "heavy" || p.isCrystal) && rad >= 4.2) {
            drawSixPointSnowflake(ctx, px, py, rad, p.rot, al * 0.9);
          } else {
            drawSoftFlake(ctx, px, py, rad, al * 0.85);
          }
        }
      } else if (eff.kind === "rain") {
        // Full-frame rain: window drops / drizzle / normal / shower
        if (variant === "window_drops") {
          const count = Math.round(28 * eff.intensity + 14);
          const pts = ensurePool(eff, count);
          for (const p of pts) {
            // Some drops slowly slide down the glass, leaving subtle trails
            if (p.depth > 0.65) {
              p.y += (0.04 + p.vy * 0.09) * dt * react;
              p.x += Math.sin(ts * 0.004 + p.phase) * dt * 0.004;
            } else {
              p.y += 0.008 * dt;
            }
            if (p.y > 1.05) { p.y = -0.05; p.x = Math.random(); }
            const px = p.x * cw;
            const py = p.y * ch;
            const rx = (2.2 + p.r * 0.65) * eff.scale;
            const ry = rx * 1.28;
            // Subtle water trail above sliding drops
            if (p.depth > 0.65) {
              const tg = ctx.createLinearGradient(px, py - ry * 4, px, py);
              tg.addColorStop(0, "rgba(215,235,255,0)");
              tg.addColorStop(1, `rgba(215,235,255,${(alphaBase * 0.24).toFixed(2)})`);
              ctx.strokeStyle = tg;
              ctx.lineWidth = rx * 0.85;
              ctx.beginPath();
              ctx.moveTo(px, py - ry * 4);
              ctx.lineTo(px, py);
              ctx.stroke();
            }
            // Glassy raindrop body
            const dg = ctx.createRadialGradient(px - rx * 0.28, py - ry * 0.28, 0, px, py, ry);
            dg.addColorStop(0, `rgba(255,255,255,${(alphaBase * 0.78).toFixed(2)})`);
            dg.addColorStop(0.5, `rgba(200,228,255,${(alphaBase * 0.28).toFixed(2)})`);
            dg.addColorStop(0.85, `rgba(120,165,215,${(alphaBase * 0.36).toFixed(2)})`);
            dg.addColorStop(1, "rgba(255,255,255,0)");
            ctx.fillStyle = dg;
            ctx.beginPath();
            ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          const isDrizzle = variant === "drizzle";
          const isShower = variant === "shower";
          const count = isShower
            ? Math.round(58 * eff.intensity + 24)
            : isDrizzle
            ? Math.round(28 * eff.intensity + 12)
            : Math.round(42 * eff.intensity + 16);
          const pts = ensurePool(eff, count);
          ctx.lineCap = "round";
          for (const p of pts) {
            const speed = isShower ? 1.55 : isDrizzle ? 0.65 : 1.05;
            p.y += (0.85 + p.vy * 0.6) * dt * speed * react;
            p.x -= dt * (isShower ? 0.24 : 0.11);
            if (p.y > 1.08) { p.y = -0.08; p.x = Math.random(); }
            if (p.x < -0.05) p.x = 1.05;
            const px = p.x * cw;
            const py = p.y * ch;
            const len = (isShower ? 18 : isDrizzle ? 8 : 13) * p.depth * eff.scale;
            const slant = isShower ? 0.26 : 0.16;
            const lg = ctx.createLinearGradient(px, py, px - len * slant, py + len);
            lg.addColorStop(0, "rgba(220,238,255,0)");
            lg.addColorStop(1, `rgba(225,242,255,${(alphaBase * (0.35 + p.depth * 0.45)).toFixed(2)})`);
            ctx.strokeStyle = lg;
            ctx.lineWidth = isShower ? 1.5 : isDrizzle ? 0.85 : 1.1;
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(px - len * slant, py + len);
            ctx.stroke();
          }
        }
      } else if (eff.kind === "stars") {
        // Positional stamp-like sparkle/star effect
        const tw = 0.45 + 0.55 * Math.abs(Math.sin(ts * 0.0026 + eff.x));
        const al = alphaBase * tw;
        const baseSz = 16 * eff.scale * (eff.music_reactive ? 0.9 + pulse * 0.55 : 1);
        if (variant === "gold_star") {
          drawFivePointStar(ctx, cx, cy, baseSz, Math.sin(ts * 0.0012) * 0.25, al);
          drawDiamondSparkle(ctx, cx + baseSz * 1.1, cy - baseSz * 0.7, baseSz * 0.35, al * 0.85, "rgba(255,230,140,ALPHA)");
        } else if (variant === "shooting") {
          const cyc = ((ts * 0.00055 * react + eff.x * 0.01) % 1);
          const sx = cx - 45 * eff.scale + cyc * 95 * eff.scale;
          const sy = cy - 28 * eff.scale + cyc * 55 * eff.scale;
          const fade = Math.sin(cyc * Math.PI);
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          const tg = ctx.createLinearGradient(sx, sy, sx - 42 * eff.scale, sy - 24 * eff.scale);
          tg.addColorStop(0, `rgba(255,252,230,${(fade * alphaBase).toFixed(2)})`);
          tg.addColorStop(1, "rgba(255,252,230,0)");
          ctx.strokeStyle = tg;
          ctx.lineWidth = 2.4 * eff.scale;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx - 42 * eff.scale, sy - 24 * eff.scale);
          ctx.stroke();
          ctx.restore();
          drawDiamondSparkle(ctx, sx, sy, baseSz * 0.55, fade * alphaBase, "rgba(210,235,255,ALPHA)");
        } else if (variant === "cluster") {
          const offsets = [
            [0, 0, 0.85, 0],
            [-22, -12, 0.48, 1.2],
            [24, -14, 0.55, 2.1],
            [14, 18, 0.42, 3.3],
            [-18, 16, 0.38, 4.4],
          ];
          for (const [ox, oy, sm, ph] of offsets) {
            const locTw = 0.35 + 0.65 * Math.abs(Math.sin(ts * 0.0028 + ph));
            drawDiamondSparkle(
              ctx,
              cx + ox * eff.scale,
              cy + oy * eff.scale,
              baseSz * sm,
              alphaBase * locTw,
              "rgba(255,235,185,ALPHA)"
            );
          }
        } else {
          // diamond sparkle
          drawDiamondSparkle(ctx, cx, cy, baseSz, al, "rgba(255,245,210,ALPHA)");
          drawDiamondSparkle(ctx, cx - baseSz * 0.9, cy + baseSz * 0.8, baseSz * 0.4, al * 0.7, "rgba(220,240,255,ALPHA)");
        }
      } else if (eff.kind === "fireworks") {
        // Upgraded realistic fireworks with glowing trails, gravity, and 4 shapes
        const cycle = (ts * 0.00055 * react + (eff.x * 0.013)) % 1;
        const easeOut = 1 - Math.pow(1 - cycle, 2.4);
        const fade = cycle < 0.15 ? cycle / 0.15 : Math.max(0, 1 - (cycle - 0.15) / 0.85);
        const maxR = 62 * eff.scale;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";

        // Center flash glow
        if (cycle < 0.35) {
          const fl = (1 - cycle / 0.35) * alphaBase;
          const cg = ctx.createRadialGradient(cx, cy, 0, cx, cy, 28 * eff.scale);
          cg.addColorStop(0, `rgba(255,250,230,${fl.toFixed(2)})`);
          cg.addColorStop(1, "rgba(255,200,120,0)");
          ctx.fillStyle = cg;
          ctx.beginPath();
          ctx.arc(cx, cy, 28 * eff.scale, 0, Math.PI * 2);
          ctx.fill();
        }

        const rays = variant === "heart" ? 28 : 24;
        for (let i = 0; i < rays; i++) {
          let tx = 0;
          let ty = 0;
          let txPrev = 0;
          let tyPrev = 0;
          const prevEase = Math.max(0, easeOut - 0.14);
          if (variant === "heart") {
            const t = (i / rays) * Math.PI * 2;
            const hx = 16 * Math.pow(Math.sin(t), 3);
            const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
            tx = cx + (hx / 18) * maxR * easeOut;
            ty = cy + (hy / 18) * maxR * easeOut + cycle * cycle * 12;
            txPrev = cx + (hx / 18) * maxR * prevEase;
            tyPrev = cy + (hy / 18) * maxR * prevEase + cycle * cycle * 8;
          } else {
            const ang = (i / rays) * Math.PI * 2 + (i % 2) * 0.08;
            const rMod = i % 2 === 0 ? 1.0 : 0.72;
            const grav = variant === "willow" ? 32 : 16;
            tx = cx + Math.cos(ang) * maxR * rMod * easeOut;
            ty = cy + Math.sin(ang) * maxR * rMod * easeOut + cycle * cycle * grav;
            txPrev = cx + Math.cos(ang) * maxR * rMod * prevEase;
            tyPrev = cy + Math.sin(ang) * maxR * rMod * prevEase + cycle * cycle * (grav * 0.55);
          }

          const color =
            variant === "willow"
              ? `rgba(255, 218, 128, ${(fade * alphaBase).toFixed(2)})`
              : variant === "heart"
              ? `rgba(255, 130, 175, ${(fade * alphaBase).toFixed(2)})`
              : variant === "pastel"
              ? `hsla(${(i * 28 + 180) % 360}, 95%, 80%, ${(fade * alphaBase).toFixed(2)})`
              : `hsla(${(i * 18 + Math.floor(ts * 0.03)) % 360}, 95%, 70%, ${(fade * alphaBase).toFixed(2)})`;

          ctx.strokeStyle = color;
          ctx.lineWidth = (variant === "willow" ? 1.8 : 2.2) * eff.scale * (1 - cycle * 0.45);
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(txPrev, tyPrev);
          ctx.lineTo(tx, ty);
          ctx.stroke();

          // Bright spark tip
          ctx.fillStyle = `rgba(255,255,255,${(fade * alphaBase * 0.9).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(tx, ty, 1.5 * eff.scale, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (eff.kind === "bokeh") {
        // Full-frame camera out-of-focus luminous bokeh orbs
        const count = Math.round(14 * eff.intensity + 8);
        const pts = ensurePool(eff, count);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        for (const p of pts) {
          p.y -= dt * 0.028 * p.depth;
          p.x += Math.sin(ts * 0.0007 + p.phase) * dt * 0.015;
          if (p.y < -0.15) p.y = 1.15;
          const px = p.x * cw;
          const py = p.y * ch;
          const br = (14 + p.r * 6.5) * eff.scale * (eff.music_reactive ? 0.9 + pulse * 0.4 : 1);
          const al = alphaBase * (0.18 + 0.14 * Math.sin(ts * 0.0015 + p.phase));
          const hue = variant === "pastel" ? p.hue : 36 + (p.hue % 24);
          const g = ctx.createRadialGradient(px, py, br * 0.1, px, py, br);
          g.addColorStop(0, `hsla(${hue}, 90%, 84%, ${(al * 0.9).toFixed(2)})`);
          g.addColorStop(0.72, `hsla(${hue}, 85%, 75%, ${(al * 0.45).toFixed(2)})`);
          g.addColorStop(0.92, `hsla(${hue}, 95%, 88%, ${(al * 0.65).toFixed(2)})`);
          g.addColorStop(1, `hsla(${hue}, 90%, 80%, 0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(px, py, br, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (eff.kind === "lens_flare") {
        // Clearly visible warm sunbeam + anamorphic streak + lens flare rings
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const fr = 105 * eff.scale * react;
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, fr);
        g.addColorStop(0, `rgba(255, 253, 240, ${(alphaBase * 0.92).toFixed(2)})`);
        g.addColorStop(0.22, `rgba(255, 224, 165, ${(alphaBase * 0.58).toFixed(2)})`);
        g.addColorStop(0.55, `rgba(255, 185, 110, ${(alphaBase * 0.22).toFixed(2)})`);
        g.addColorStop(1, "rgba(255, 180, 100, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, fr, 0, Math.PI * 2);
        ctx.fill();

        // Horizontal anamorphic light streak
        const sg = ctx.createLinearGradient(cx - fr * 1.4, cy, cx + fr * 1.4, cy);
        sg.addColorStop(0, "rgba(255,235,190,0)");
        sg.addColorStop(0.5, `rgba(255,245,215,${(alphaBase * 0.55).toFixed(2)})`);
        sg.addColorStop(1, "rgba(255,235,190,0)");
        ctx.fillStyle = sg;
        ctx.fillRect(cx - fr * 1.4, cy - 3 * eff.scale, fr * 2.8, 6 * eff.scale);

        // Diagonal lens reflection rings across center
        const dx = cw * 0.5 - cx;
        const dy = ch * 0.5 - cy;
        const rings = [
          { t: 0.45, r: 16, col: "rgba(255,210,150," },
          { t: 0.85, r: 28, col: variant === "rainbow" ? "rgba(150,220,255," : "rgba(255,195,140," },
          { t: 1.25, r: 12, col: variant === "rainbow" ? "rgba(255,165,220," : "rgba(255,230,175," },
        ];
        for (const rg of rings) {
          const rx = cx + dx * rg.t;
          const ry = cy + dy * rg.t;
          ctx.strokeStyle = `${rg.col}${(alphaBase * 0.42).toFixed(2)})`;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(rx, ry, rg.r * eff.scale, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      } else if (eff.kind === "film_grain") {
        // Clearly visible analog film look: warm/classic tone + soft vignette + light leak + organic grain
        if (variant === "bw_classic") {
          ctx.fillStyle = `rgba(30, 32, 36, ${(alphaBase * 0.22).toFixed(2)})`;
          ctx.fillRect(0, 0, cw, ch);
        } else {
          // Warm Kodak-like film tint
          ctx.fillStyle = `rgba(235, 180, 110, ${(alphaBase * 0.14).toFixed(2)})`;
          ctx.fillRect(0, 0, cw, ch);
          // Subtle warm orange light leak on left edge
          const lk = ctx.createLinearGradient(0, 0, cw * 0.35, 0);
          lk.addColorStop(0, `rgba(255, 130, 65, ${(alphaBase * 0.24).toFixed(2)})`);
          lk.addColorStop(1, "rgba(255, 130, 65, 0)");
          ctx.fillStyle = lk;
          ctx.fillRect(0, 0, cw * 0.35, ch);
        }
        // Soft analog vignette around edges
        const vg = ctx.createRadialGradient(cw * 0.5, ch * 0.5, Math.min(cw, ch) * 0.32, cw * 0.5, ch * 0.5, Math.max(cw, ch) * 0.72);
        vg.addColorStop(0, "rgba(0,0,0,0)");
        vg.addColorStop(1, `rgba(18, 12, 8, ${(alphaBase * 0.52).toFixed(2)})`);
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, cw, ch);

        // Organic film grain & subtle dust scratches
        const specks = Math.round(220 * eff.intensity + 80);
        for (let i = 0; i < specks; i++) {
          const gx = Math.random() * cw;
          const gy = Math.random() * ch;
          const bright = Math.random() > 0.5 ? 250 : 18;
          ctx.fillStyle = `rgba(${bright},${bright},${bright},${(alphaBase * 0.24).toFixed(2)})`;
          ctx.fillRect(gx, gy, 1.6, 1.6);
        }
      }
    }

    activeLoops.set(canvas, requestAnimationFrame(frameStep));
  };

  activeLoops.set(canvas, requestAnimationFrame(frameStep));
}
