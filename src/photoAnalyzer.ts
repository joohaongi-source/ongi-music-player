import { CustomPhotoSkin, PhotoTransform } from "./types";
import { defaultFreeWidgets } from "./skins";

export interface PhotoAnalysisResult {
  dominantHex: string;
  secondaryHex: string;
  avgLuminance: number; // 0..1
  contrastScore: number; // 0..1
  isDark: boolean;
  subjectBox: { x: number; y: number; w: number; h: number }; // normalized 0..1
  safestControlZone: "bottom" | "top" | "right" | "left";
  recommendedText: string;
  recommendedAccent: string;
  proposals: {
    id: "A" | "B" | "C";
    name: string;
    desc: string;
    template_id: string;
    text_color: string;
    accent_color: string;
    panel_bg: string;
    transform: Partial<PhotoTransform>;
  }[];
}

function rgbToHex(r: number, g: number, b: number): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || "").replace("#", "").trim();
  if (clean.length === 6) {
    const n = parseInt(clean, 16);
    if (!Number.isNaN(n)) return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  return [34, 32, 30];
}

export interface ComputedThemePalette {
  bg: string;
  surface: string;
  surface2: string;
  text: string;
  muted: string;
  accent: string;
  border: string;
}

/**
 * Guarantees crisp high-contrast surface/text/button colors for ANY custom photo skin,
 * never mixing dark photo text with a light built-in skin surface!
 */
export function computeCustomSkinPalette(cs: CustomPhotoSkin): ComputedThemePalette {
  const [r, g, b] = hexToRgb(cs.dominant_color);
  const bgLum = luminance(r, g, b);
  const [tr, tg, tb] = hexToRgb(cs.text_color);
  const textLum = luminance(tr, tg, tb);
  // Treat as dark theme if dominant color is dark OR skin explicitly chose light text
  const isDark = bgLum < 0.52 || textLum > 0.65;

  if (isDark) {
    const s1 = rgbToHex(Math.round(r * 0.28 + 18), Math.round(g * 0.28 + 20), Math.round(b * 0.28 + 24));
    const s2 = rgbToHex(Math.round(r * 0.34 + 34), Math.round(g * 0.34 + 36), Math.round(b * 0.34 + 42));
    return {
      bg: cs.dominant_color || "#18191e",
      surface: s1,
      surface2: s2,
      text: "#F7F5F0",
      muted: "#B8B4AC",
      accent: cs.accent_color || "#7BA6F7",
      border: "rgba(255, 255, 255, 0.16)",
    };
  }
  const s1 = rgbToHex(Math.round(r * 0.15 + 216), Math.round(g * 0.15 + 214), Math.round(b * 0.15 + 210));
  const s2 = rgbToHex(Math.round(r * 0.2 + 194), Math.round(g * 0.2 + 190), Math.round(b * 0.2 + 184));
  return {
    bg: cs.dominant_color || "#EDE9E2",
    surface: s1,
    surface2: s2,
    text: "#1A1918",
    muted: "#5A554E",
    accent: cs.accent_color || "#C85A2B",
    border: "rgba(26, 25, 24, 0.16)",
  };
}

export interface PhotoStylePreset {
  id: string;
  icon: string;
  name: string;
  desc: string;
  template_id: string;
  blur_px: number;
  gradient_strength: number;
  bg_opacity: number;
  fit_mode: "cover" | "contain";
  spin_picture_disc?: boolean;
}

export const PHOTO_STYLE_PRESETS: PhotoStylePreset[] = [
  {
    id: "full-sharp",
    icon: "🖼",
    name: "감성 풀스크린형",
    desc: "흐림 없이 선명한 전체 배경 사진 + 하단 은은한 그라데이션",
    template_id: "photo-01-full",
    blur_px: 0,
    gradient_strength: 0.45,
    bg_opacity: 1.0,
    fit_mode: "cover",
  },
  {
    id: "photo-frame",
    icon: "🪞",
    name: "포토 액자 갤러리형",
    desc: "사진을 고급 액자 프레임 안에 또렷하게 담아 감상",
    template_id: "photo-02-frame",
    blur_px: 0,
    gradient_strength: 0.15,
    bg_opacity: 1.0,
    fit_mode: "cover",
  },
  {
    id: "clean-glass",
    icon: "💎",
    name: "클린 유리 카드형",
    desc: "원본 사진 흐림 없이 투명 유리 질감의 조작 카드 배치",
    template_id: "photo-03-glass",
    blur_px: 0,
    gradient_strength: 0.25,
    bg_opacity: 1.0,
    fit_mode: "cover",
  },
  {
    id: "lp-label",
    icon: "💿",
    name: "LP 턴테이블 라벨형",
    desc: "회전하는 검은 LP판 중앙 라벨에 사진을 적용한 턴테이블",
    template_id: "photo-04-vinyl",
    blur_px: 0,
    gradient_strength: 0.2,
    bg_opacity: 1.0,
    fit_mode: "cover",
  },
  {
    id: "picture-disc",
    icon: "🎵",
    name: "픽처 디스크 LP형",
    desc: "LP판 전체에 사진이 인쇄되어 회전하는 오디오 고급형",
    template_id: "photo-05-picturedisc",
    blur_px: 0,
    gradient_strength: 0.35,
    bg_opacity: 1.0,
    fit_mode: "cover",
    spin_picture_disc: true,
  },
  {
    id: "cd-disc",
    icon: "📀",
    name: "CD 플레이어 디스크형",
    desc: "회전하는 광학 CD 표면에 사진을 입힌 클래식 CD 데크",
    template_id: "photo-06-cd",
    blur_px: 0,
    gradient_strength: 0.2,
    bg_opacity: 1.0,
    fit_mode: "cover",
  },
  {
    id: "album-cover",
    icon: "📖",
    name: "앨범 커버 스튜디오형",
    desc: "한쪽에는 큰 사진, 반대쪽에는 곡 정보와 스펙트럼 배치",
    template_id: "photo-07-cover",
    blur_px: 0,
    gradient_strength: 0.2,
    bg_opacity: 1.0,
    fit_mode: "cover",
  },
  {
    id: "mini-photo",
    icon: "📱",
    name: "미니 포토 플레이어형",
    desc: "작은 사진과 핵심 재생 버튼만 간결하게 표시",
    template_id: "photo-08-mini",
    blur_px: 0,
    gradient_strength: 0.25,
    bg_opacity: 1.0,
    fit_mode: "cover",
  },
  {
    id: "slideshow",
    icon: "🎞",
    name: "슬라이드 쇼 갤러리형",
    desc: "여러 장의 사진을 등록해 음악에 맞춰 선명하게 자동 전환",
    template_id: "photo-09-slideshow",
    blur_px: 0,
    gradient_strength: 0.35,
    bg_opacity: 1.0,
    fit_mode: "cover",
  },
  {
    id: "free-layout",
    icon: "🧩",
    name: "자유 배치 스튜디오형",
    desc: "사진·재생 버튼·스펙트럼을 원하는 위치로 자유롭게 이동",
    template_id: "photo-10-free",
    blur_px: 0,
    gradient_strength: 0.25,
    bg_opacity: 1.0,
    fit_mode: "cover",
  },
];

function luminance(r: number, g: number, b: number): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function saturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

export async function optimizeAndAnalyzePhoto(fileOrDataUrl: File | string): Promise<{
  optimizedDataUrl: string;
  thumbnailDataUrl: string;
  analysis: PhotoAnalysisResult;
}> {
  const srcUrl =
    typeof fileOrDataUrl === "string"
      ? fileOrDataUrl
      : await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error("이미지 읽기 실패"));
          reader.readAsDataURL(fileOrDataUrl);
        });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("이미지 디코딩 실패"));
    el.src = srcUrl;
  });

  // 1. Auto-optimize high-res images to max 1400px for low memory & smooth animation
  const maxDim = 1400;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
  const outW = Math.max(1, Math.round(img.width * scale));
  const outH = Math.max(1, Math.round(img.height * scale));
  const optCanvas = document.createElement("canvas");
  optCanvas.width = outW;
  optCanvas.height = outH;
  const optCtx = optCanvas.getContext("2d")!;
  optCtx.drawImage(img, 0, 0, outW, outH);
  const optimizedDataUrl = optCanvas.toDataURL("image/jpeg", 0.86);

  // 2. Thumbnail (240px)
  const thumbScale = Math.min(1, 240 / Math.max(img.width, img.height, 1));
  const thumbCanvas = document.createElement("canvas");
  thumbCanvas.width = Math.max(1, Math.round(img.width * thumbScale));
  thumbCanvas.height = Math.max(1, Math.round(img.height * thumbScale));
  thumbCanvas.getContext("2d")!.drawImage(img, 0, 0, thumbCanvas.width, thumbCanvas.height);
  const thumbnailDataUrl = thumbCanvas.toDataURL("image/jpeg", 0.78);

  // 3. Local pixel analysis on 64x64 grid (no external API, no identity recognition)
  const gw = 64;
  const gh = 64;
  const aCanvas = document.createElement("canvas");
  aCanvas.width = gw;
  aCanvas.height = gh;
  const aCtx = aCanvas.getContext("2d")!;
  aCtx.drawImage(img, 0, 0, gw, gh);
  const data = aCtx.getImageData(0, 0, gw, gh).data;

  // Color quantization buckets (4x4x4)
  const buckets = new Map<string, { count: number; r: number; g: number; b: number; sat: number }>();
  let lumSum = 0;
  let lumSqSum = 0;

  // Edge / subject activity map for protecting main subject & finding quiet margin
  const zoneActivity = { top: 0, bottom: 0, left: 0, right: 0 };
  let subjWeightSum = 0;
  let subjX = 0;
  let subjY = 0;

  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const idx = (y * gw + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const lum = luminance(r, g, b);
      const sat = saturation(r, g, b);
      lumSum += lum;
      lumSqSum += lum * lum;

      const key = `${r >> 5}_${g >> 5}_${b >> 5}`;
      const cur = buckets.get(key) || { count: 0, r: 0, g: 0, b: 0, sat: 0 };
      cur.count += 1;
      cur.r += r;
      cur.g += g;
      cur.b += b;
      cur.sat += sat;
      buckets.set(key, cur);

      // Local gradient magnitude
      let edge = 0;
      if (x + 1 < gw && y + 1 < gh) {
        const idxR = (y * gw + (x + 1)) * 4;
        const idxD = ((y + 1) * gw + x) * 4;
        edge =
          (Math.abs(r - data[idxR]) +
            Math.abs(g - data[idxR + 1]) +
            Math.abs(b - data[idxR + 2]) +
            Math.abs(r - data[idxD]) +
            Math.abs(g - data[idxD + 1]) +
            Math.abs(b - data[idxD + 2])) /
          (6 * 255);
      }

      // Skin-tone/warm-foreground hint (only for avoiding covering subject area, never identity)
      const warmFocus = r > 95 && g > 45 && b > 25 && r > g && r > b && Math.abs(r - g) > 12 ? 0.35 : 0;
      const centerBias = 1.0 - Math.hypot((x / gw - 0.5) * 1.2, (y / gh - 0.42) * 1.2);
      const weight = Math.max(0, edge * 1.4 + warmFocus + Math.max(0, centerBias) * 0.25);

      subjWeightSum += weight;
      subjX += (x / gw) * weight;
      subjY += (y / gh) * weight;

      if (y < gh * 0.25) zoneActivity.top += edge;
      if (y > gh * 0.72) zoneActivity.bottom += edge;
      if (x < gw * 0.28) zoneActivity.left += edge;
      if (x > gw * 0.72) zoneActivity.right += edge;
    }
  }

  const totalPx = gw * gh;
  const avgLum = lumSum / totalPx;
  const contrastScore = Math.min(1, Math.sqrt(Math.max(0, lumSqSum / totalPx - avgLum * avgLum)) * 2.5);
  const isDark = avgLum < 0.52;

  const sorted = Array.from(buckets.values()).sort((a, b) => b.count - a.count);
  const dom = sorted[0] || { count: 1, r: 45, g: 40, b: 36, sat: 0.2 };
  const domR = dom.r / dom.count;
  const domG = dom.g / dom.count;
  const domB = dom.b / dom.count;
  const dominantHex = rgbToHex(domR, domG, domB);

  // Pick a vibrant secondary accent color
  const vibrant = sorted
    .slice(0, 14)
    .sort((a, b) => b.sat / b.count - a.sat / a.count)[0] || dom;
  const secR = vibrant.r / vibrant.count;
  const secG = vibrant.g / vibrant.count;
  const secB = vibrant.b / vibrant.count;
  const secondaryHex = rgbToHex(secR, secG, secB);

  // Ensure accessible accent color
  const accLum = luminance(secR, secG, secB);
  const recommendedAccent =
    isDark && accLum < 0.42
      ? rgbToHex(Math.min(255, secR + 85), Math.min(255, secG + 85), Math.min(255, secB + 85))
      : !isDark && accLum > 0.65
      ? rgbToHex(Math.max(0, secR - 80), Math.max(0, secG - 80), Math.max(0, secB - 80))
      : secondaryHex;

  const recommendedText = isDark ? "#F7F4EE" : "#1A1918";

  const cx = subjWeightSum > 0 ? subjX / subjWeightSum : 0.5;
  const cy = subjWeightSum > 0 ? subjY / subjWeightSum : 0.42;
  const subjectBox = {
    x: Math.max(0.08, Math.min(0.62, cx - 0.18)),
    y: Math.max(0.06, Math.min(0.55, cy - 0.2)),
    w: 0.36,
    h: 0.4,
  };

  // Quietest margin zone for controls
  const zones = Object.entries(zoneActivity).sort((a, b) => a[1] - b[1]);
  const safestControlZone = (zones[0]?.[0] as "bottom" | "top" | "right" | "left") || "bottom";

  // Generate sharp, non-blurry default design proposals (B안 blurry preset removed!)
  const proposals: PhotoAnalysisResult["proposals"] = [
    {
      id: "A",
      name: "감성 풀스크린형",
      desc: "흐림 없이 선명한 전체 사진과 하단 은은한 그라데이션 배치",
      template_id: "photo-01-full",
      text_color: "#F9F6F0",
      accent_color: recommendedAccent,
      panel_bg: `rgba(${Math.round(domR * 0.25)}, ${Math.round(domG * 0.25)}, ${Math.round(domB * 0.25)}, 0.48)`,
      transform: { fit_mode: "cover", blur_px: 0, gradient_strength: 0.45, bg_opacity: 1.0 },
    },
    {
      id: "C",
      name: "픽처 디스크 오디오형",
      desc: "사진의 주요 색상을 오디오 기기 톤에 녹여낸 회전 픽처 디스크 스타일",
      template_id: "photo-05-picturedisc",
      text_color: "#F6EFE6",
      accent_color: recommendedAccent,
      panel_bg: `rgba(${Math.round(domR * 0.35)}, ${Math.round(domG * 0.35)}, ${Math.round(domB * 0.35)}, 0.74)`,
      transform: { fit_mode: "cover", blur_px: 0, gradient_strength: 0.35, bg_opacity: 1.0, spin_picture_disc: true },
    },
  ];

  return {
    optimizedDataUrl,
    thumbnailDataUrl,
    analysis: {
      dominantHex,
      secondaryHex,
      avgLuminance: avgLum,
      contrastScore,
      isDark,
      subjectBox,
      safestControlZone,
      recommendedText,
      recommendedAccent,
      proposals,
    },
  };
}

export function createSkinFromAnalysis(
  name: string,
  photos: string[],
  thumbnail: string,
  analysis: PhotoAnalysisResult,
  proposalIdx = 0
): CustomPhotoSkin {
  const prop = analysis.proposals[proposalIdx] || analysis.proposals[0];
  const now = new Date().toISOString();
  return {
    id: `skin_${Date.now()}`,
    name,
    template_id: prop.template_id,
    proposal_id: prop.id,
    favorite: false,
    photos,
    thumbnail,
    dominant_color: analysis.dominantHex,
    secondary_color: analysis.secondaryHex,
    text_color: prop.text_color,
    accent_color: prop.accent_color,
    panel_bg: prop.panel_bg,
    font_family: "Malgun Gothic, Pretendard, Segoe UI, sans-serif",
    font_size: 14,
    icon_style: "classic",
    button_opacity: 0.94,
    transform: {
      zoom: 1.0,
      offset_x: 0,
      offset_y: 0,
      rotation: 0,
      flip_h: false,
      fit_mode: prop.transform.fit_mode || "cover",
      brightness: 1.0,
      contrast: 1.0,
      bg_opacity: prop.transform.bg_opacity ?? 0.9,
      blur_px: prop.transform.blur_px ?? 0,
      gradient_strength: prop.transform.gradient_strength ?? 0.55,
      spin_picture_disc: prop.transform.spin_picture_disc ?? true,
    },
    free_widgets: defaultFreeWidgets(),
    slideshow_interval_sec: 8,
    created_at: now,
    updated_at: now,
  };
}
