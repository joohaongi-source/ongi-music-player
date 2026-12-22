import {
  AutoInfoStickerConfig,
  CustomPhotoSkin,
  FrameStyleId,
  StudioEffectItem,
  StudioThemePreset,
} from "./types";

export interface StickerPackDef {
  id: string;
  category: string;
  name: string;
  count: number;
}

export const STICKER_CATEGORIES = [
  "음악·일상",
  "이벤트·축하",
  "크리스마스·겨울",
  "휴가·여행",
  "사랑·로맨틱",
  "새해·설날",
  "감정·표정",
  "내 이모티콘",
] as const;

export const BUILTIN_STICKER_PACKS: StickerPackDef[] = [
  { id: "music_obj", category: "음악·일상", name: "감성 소품", count: 16 },
  { id: "music_cat", category: "음악·일상", name: "크림 고양이", count: 16 },
  { id: "event_obj", category: "이벤트·축하", name: "파티 소품", count: 16 },
  { id: "event_bunny", category: "이벤트·축하", name: "축하 토끼", count: 16 },
  { id: "winter_obj", category: "크리스마스·겨울", name: "겨울 간식·소품", count: 16 },
  { id: "winter_bear", category: "크리스마스·겨울", name: "포근한 아기곰", count: 16 },
  { id: "travel_obj", category: "휴가·여행", name: "여행 스탬프", count: 16 },
  { id: "travel_corgi", category: "휴가·여행", name: "웰시코기", count: 16 },
  { id: "travel_bunny", category: "휴가·여행", name: "여행 토끼", count: 16 },
  { id: "love_otter", category: "사랑·로맨틱", name: "볼빨간 수달", count: 16 },
  { id: "love_bunny", category: "사랑·로맨틱", name: "로맨틱 토끼", count: 16 },
  { id: "newyear_obj", category: "새해·설날", name: "전통 소품", count: 16 },
  { id: "newyear_chick", category: "새해·설날", name: "한복 병아리", count: 16 },
  { id: "emotion_kid", category: "감정·표정", name: "후드티 꼬마", count: 16 },
  { id: "emotion_cloud", category: "감정·표정", name: "말랑 구름", count: 16 },
];

export function getStickerPackUrls(packId: string, count = 16): string[] {
  const out: string[] = [];
  for (let i = 1; i <= count; i++) {
    out.push(`/stickers/${packId}/${String(i).padStart(2, "0")}.png`);
  }
  return out;
}

export interface StudioSamplePhoto {
  id: string;
  name: string;
  src: string;
  mood: string;
}

export const STUDIO_SAMPLE_PHOTOS: StudioSamplePhoto[] = [
  { id: "family_sky", name: "하늘 가족", src: "/studio_samples/family_sky.jpg", mood: "가족 · 하늘" },
  { id: "family", name: "따뜻한 가족", src: "/studio_samples/family.jpg", mood: "가족 · 햇살" },
  { id: "winter", name: "겨울 눈 창가", src: "/studio_samples/winter.jpg", mood: "겨울 · 따뜻함" },
  { id: "rain", name: "비 오는 창가", src: "/studio_samples/rain.jpg", mood: "비 · 카페" },
  { id: "diary", name: "옛날 일기장", src: "/studio_samples/diary.jpg", mood: "미니멀 · 종이" },
  { id: "puppy", name: "아기 강아지", src: "/studio_samples/puppy.jpg", mood: "귀여움 · 포근" },
  { id: "sunset_boat", name: "황금 노을 바다", src: "/studio_samples/sunset_boat.jpg", mood: "노을 · 여행" },
  { id: "milkyway", name: "은하수 밤하늘", src: "/studio_samples/milkyway.jpg", mood: "별빛 · 감성" },
];

export interface FrameStyleDef {
  id: FrameStyleId;
  name: string;
  desc: string;
  badge: string;
}

export const FRAME_STYLES: FrameStyleDef[] = [
  { id: "none", name: "없음 (꽉 채우기)", desc: "사진 그대로 화면에 채움", badge: "기본" },
  { id: "feather", name: "부드러운 경계 (페더)", desc: "테두리를 연하고 흐릿하게 자연 처리", badge: "감성" },
  { id: "stamp", name: "우표 스타일", desc: "가장자리에 우표 톱니 모양 테두리", badge: "빈티지" },
  { id: "postcard", name: "엽서 스타일", desc: "옛날 우편 엽서 프레임과 소인 감성", badge: "빈티지" },
  { id: "tape", name: "스카치테이프", desc: "반투명 테이프로 벽에 붙여둔 옛날 감성", badge: "다꾸" },
  { id: "minimal_white", name: "미니멀 화이트", desc: "블로그·인스타 감성의 얇고 깔끔한 흰 여백", badge: "미니멀" },
  { id: "minimal_line", name: "미니멀 헤어라인", desc: "가느다란 테두리선으로 정돈된 느낌", badge: "미니멀" },
  { id: "minimal_glass", name: "미니멀 소프트 카드", desc: "은은한 유리 테두리와 부드러운 그림자", badge: "미니멀" },
  { id: "polaroid", name: "폴라로이드 프레임", desc: "하단 여백이 넓어 제목·메모 넣기 좋은 즉석사진", badge: "인기" },
  { id: "filmstrip", name: "필름 스트립", desc: "양옆에 아날로그 필름 구멍이 들어간 형태", badge: "레트로" },
];

export interface EffectCatalogDef {
  kind: StudioEffectItem["kind"];
  group: "배경 전체 효과" | "위치·크기 지정 효과";
  positional: boolean;
  name: string;
  icon: string;
  variants?: { id: string; label: string }[];
  defaultVariant?: string;
}

export const EFFECT_CATALOG: EffectCatalogDef[] = [
  {
    kind: "snow",
    group: "배경 전체 효과",
    positional: false,
    name: "눈 내림",
    icon: "❄",
    defaultVariant: "mixed",
    variants: [
      { id: "light", label: "가랑눈 (잔잔)" },
      { id: "heavy", label: "함박눈 (눈꽃)" },
      { id: "mixed", label: "크고 작은 눈 섞임" },
    ],
  },
  {
    kind: "rain",
    group: "배경 전체 효과",
    positional: false,
    name: "빗방울",
    icon: "🌧",
    defaultVariant: "window_drops",
    variants: [
      { id: "window_drops", label: "창가 맺힌 물방울" },
      { id: "drizzle", label: "이슬비 (잔잔)" },
      { id: "normal", label: "보통 비" },
      { id: "shower", label: "소나기 (굵게)" },
    ],
  },
  {
    kind: "bokeh",
    group: "배경 전체 효과",
    positional: false,
    name: "빛 번짐 (보케)",
    icon: "🫧",
    defaultVariant: "warm",
    variants: [
      { id: "warm", label: "따뜻한 골드" },
      { id: "pastel", label: "파스텔 무지개" },
    ],
  },
  {
    kind: "film_grain",
    group: "배경 전체 효과",
    positional: false,
    name: "옛날 필름 질감",
    icon: "🎞",
    defaultVariant: "warm_vintage",
    variants: [
      { id: "warm_vintage", label: "따뜻한 빈티지" },
      { id: "bw_classic", label: "흑백 클래식" },
    ],
  },
  {
    kind: "stars",
    group: "위치·크기 지정 효과",
    positional: true,
    name: "반짝이는 별",
    icon: "✨",
    defaultVariant: "diamond",
    variants: [
      { id: "diamond", label: "4각 다이아 반짝이" },
      { id: "gold_star", label: "황금 별" },
      { id: "shooting", label: "별똥별 (유성)" },
      { id: "cluster", label: "별무리" },
    ],
  },
  {
    kind: "fireworks",
    group: "위치·크기 지정 효과",
    positional: true,
    name: "폭죽 불꽃",
    icon: "🎆",
    defaultVariant: "burst",
    variants: [
      { id: "burst", label: "원형 불꽃놀이" },
      { id: "heart", label: "하트 폭죽" },
      { id: "willow", label: "금빛 버들불꽃" },
      { id: "pastel", label: "파스텔 불꽃" },
    ],
  },
  {
    kind: "lens_flare",
    group: "위치·크기 지정 효과",
    positional: true,
    name: "햇빛 번짐",
    icon: "☀",
    defaultVariant: "sunbeam",
    variants: [
      { id: "sunbeam", label: "따뜻한 햇살" },
      { id: "rainbow", label: "무지개 렌즈광" },
    ],
  },
];

export const STUDIO_FONTS: { label: string; value: string }[] = [
  { label: "맑은 고딕 (깔끔)", value: "'Malgun Gothic', 'Pretendard', sans-serif" },
  { label: "감성 명조 (바탕)", value: "'Batang', 'Georgia', serif" },
  { label: "전통 붓글씨 (궁서)", value: "'Gungsuh', 'Batang', serif" },
  { label: "귀여운 둥근체 (굴림)", value: "'Gulim', 'Malgun Gothic', sans-serif" },
  { label: "손글씨 편지체", value: "'HYShortSamul-Medium', 'Segoe Script', 'Malgun Gothic', cursive" },
  { label: "레트로 타자기", value: "'Consolas', 'Courier New', monospace" },
];

export const STICKER_ENTRANCES: {
  id: "none" | "sparkle_in" | "cinema_fade" | "pop_in";
  label: string;
}[] = [
  { id: "none", label: "바로 표시" },
  { id: "sparkle_in", label: "반짝반짝 등장" },
  { id: "cinema_fade", label: "영화처럼 서서히" },
  { id: "pop_in", label: "톡! 탄력 팝업" },
];

export const STICKER_ANIMATIONS: {
  id:
    | "none"
    | "wiggle"
    | "heartbeat"
    | "sparkle"
    | "cinema_breathe"
    | "bounce"
    | "dance"
    | "float"
    | "music_pulse";
  label: string;
}[] = [
  { id: "none", label: "고정" },
  { id: "wiggle", label: "살랑 갸우뚱" },
  { id: "heartbeat", label: "두근두근 맥박" },
  { id: "sparkle", label: "반짝반짝 빛남" },
  { id: "cinema_breathe", label: "영화처럼 서서히 숨쉬기" },
  { id: "bounce", label: "신나게 점프" },
  { id: "dance", label: "리듬 댄스" },
  { id: "float", label: "부드럽게 유영" },
  { id: "music_pulse", label: "🎵 음악 비트 반응" },
];

export const STICKER_BG_STYLES: {
  id: "none" | "glass" | "solid_circle" | "solid_card";
  label: string;
}[] = [
  { id: "none", label: "배경 없음" },
  { id: "glass", label: "반투명 유리" },
  { id: "solid_circle", label: "단색 원형" },
  { id: "solid_card", label: "단색 카드" },
];

export const DEFAULT_AUTO_STICKER: AutoInfoStickerConfig = {
  enabled: false,
  preset: "stamp",
  show_title: true,
  show_artist: true,
  show_date: true,
  x: 50,
  y: 86,
  scale: 1.0,
  color: "#ffffff",
};

export const BUILTIN_THEME_PRESETS: StudioThemePreset[] = [
  {
    id: "builtin_winter_snow",
    name: "겨울 눈 오는 날",
    category: "계절",
    builtin: true,
    sample_photo: "/studio_samples/winter.jpg",
    frame_style: "polaroid",
    music_reactive_frame: true,
    font_family: "'Batang', 'Georgia', serif",
    accent_color: "#e8a86b",
    effects: [
      { id: "eff_w1", kind: "snow", x: 50, y: 45, scale: 1.0, intensity: 0.8, music_reactive: true, enabled: true },
      { id: "eff_w2", kind: "bokeh", x: 55, y: 35, scale: 1.1, intensity: 0.55, music_reactive: true, enabled: true },
    ],
    texts: [],
    auto_sticker: {
      enabled: true,
      preset: "polaroid_caption",
      show_title: true,
      show_artist: true,
      show_date: true,
      x: 50,
      y: 91,
      scale: 0.95,
      color: "#3b3026",
    },
    stickers: [
      { id: "stk_w1", src: "/stickers/winter_obj/06.png", x: 82, y: 18, size: 68, rotation: -6, opacity: 0.96, animation: "float" },
    ],
    created_at: "2026-01-01T00:00:00Z",
  },
  {
    id: "builtin_rainy_window",
    name: "비 오는 창가",
    category: "계절",
    builtin: true,
    sample_photo: "/studio_samples/rain.jpg",
    frame_style: "feather",
    music_reactive_frame: false,
    font_family: "'Batang', 'Georgia', serif",
    accent_color: "#8cc2e8",
    effects: [
      { id: "eff_r1", kind: "rain", x: 50, y: 50, scale: 1.0, intensity: 0.78, music_reactive: false, enabled: true },
      { id: "eff_r2", kind: "film_grain", x: 50, y: 50, scale: 1.0, intensity: 0.45, music_reactive: false, enabled: true },
    ],
    texts: [],
    auto_sticker: {
      enabled: true,
      preset: "label",
      show_title: true,
      show_artist: true,
      show_date: false,
      x: 50,
      y: 85,
      scale: 0.95,
      color: "#f5f8ff",
    },
    stickers: [
      { id: "stk_r1", src: "/stickers/music_obj/07.png", x: 80, y: 20, size: 68, rotation: 4, opacity: 0.95, animation: "wiggle" },
    ],
    created_at: "2026-01-01T00:00:00Z",
  },
  {
    id: "builtin_old_diary",
    name: "옛날 일기장",
    category: "빈티지",
    builtin: true,
    sample_photo: "/studio_samples/diary.jpg",
    frame_style: "tape",
    music_reactive_frame: false,
    font_family: "'HYShortSamul-Medium', 'Segoe Script', 'Malgun Gothic', cursive",
    accent_color: "#c87b52",
    effects: [
      { id: "eff_d1", kind: "film_grain", x: 50, y: 50, scale: 1.0, intensity: 0.5, music_reactive: false, enabled: true },
    ],
    texts: [
      {
        id: "txt_d1",
        text: "오늘의 음악 기록",
        x: 50,
        y: 16,
        font_size: 14,
        color: "#4d3a2b",
        font_family: "'Batang', 'Georgia', serif",
        bold: true,
        shadow: false,
        bg_pill: true,
      },
    ],
    auto_sticker: {
      enabled: true,
      preset: "stamp",
      show_title: true,
      show_artist: false,
      show_date: true,
      x: 50,
      y: 86,
      scale: 0.95,
      color: "#5b4031",
    },
    stickers: [
      { id: "stk_d1", src: "/stickers/music_obj/06.png", x: 82, y: 74, size: 64, rotation: -8, opacity: 0.95, animation: "none" },
    ],
    created_at: "2026-01-01T00:00:00Z",
  },
  {
    id: "builtin_sunset_postcard",
    name: "노을 엽서 여행",
    category: "감성",
    builtin: true,
    sample_photo: "/studio_samples/sunset_boat.jpg",
    frame_style: "postcard",
    music_reactive_frame: false,
    font_family: "'Malgun Gothic', 'Pretendard', sans-serif",
    accent_color: "#f0a05a",
    effects: [
      { id: "eff_s1", kind: "lens_flare", x: 64, y: 48, scale: 1.1, intensity: 0.65, music_reactive: true, enabled: true },
    ],
    texts: [],
    auto_sticker: {
      enabled: true,
      preset: "tape_note",
      show_title: true,
      show_artist: true,
      show_date: true,
      x: 50,
      y: 86,
      scale: 0.92,
      color: "#3b2c20",
    },
    stickers: [
      { id: "stk_s1", src: "/stickers/travel_obj/11.png", x: 82, y: 20, size: 66, rotation: 5, opacity: 0.96, animation: "float" },
    ],
    created_at: "2026-01-01T00:00:00Z",
  },
  {
    id: "builtin_starry_vinyl",
    name: "은하수 밤하늘 감성",
    category: "감성",
    builtin: true,
    sample_photo: "/studio_samples/milkyway.jpg",
    frame_style: "minimal_glass",
    music_reactive_frame: true,
    font_family: "'Consolas', 'Courier New', monospace",
    accent_color: "#7cc8ff",
    effects: [
      { id: "eff_v1", kind: "stars", x: 50, y: 42, scale: 1.0, intensity: 0.85, music_reactive: true, enabled: true },
    ],
    texts: [],
    auto_sticker: {
      enabled: true,
      preset: "label",
      show_title: true,
      show_artist: true,
      show_date: false,
      x: 50,
      y: 86,
      scale: 0.92,
      color: "#eef6ff",
    },
    stickers: [
      { id: "stk_v1", src: "/stickers/music_obj/02.png", x: 82, y: 20, size: 64, rotation: 0, opacity: 0.95, animation: "music_pulse" },
    ],
    created_at: "2026-01-01T00:00:00Z",
  },
];

export function ensureStudioSkinDefaults(skin: CustomPhotoSkin): CustomPhotoSkin {
  return {
    ...skin,
    frame_style: skin.frame_style || "none",
    music_reactive_frame: Boolean(skin.music_reactive_frame),
    effects: Array.isArray(skin.effects) ? skin.effects : [],
    texts: Array.isArray(skin.texts) ? skin.texts : [],
    auto_sticker: skin.auto_sticker ? { ...DEFAULT_AUTO_STICKER, ...skin.auto_sticker } : { ...DEFAULT_AUTO_STICKER },
    stickers: Array.isArray(skin.stickers) ? skin.stickers : [],
  };
}
