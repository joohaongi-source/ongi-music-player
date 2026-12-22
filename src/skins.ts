import { FreeLayoutWidget } from "./types";
import { VINTAGE_SKINS } from "./signatureSkins";

export interface BuiltinSkinDef {
  id: string;
  code: string;
  name: string;
  subtitle: string;
  category: "color" | "hardware" | "vintage";
  bg: string;
  surface: string;
  surface2: string;
  text: string;
  muted: string;
  accent: string;
  border: string;
  hardwareMode?: string;
}

export const CLASSIC_SKINS: BuiltinSkinDef[] = [
  {
    id: "01-ongi-classic",
    code: "01",
    name: "ONGI Classic",
    subtitle: "따뜻한 아이보리 · 목록 중심 기본형",
    category: "color",
    bg: "#F6F1E7",
    surface: "#FFFDF9",
    surface2: "#EDE4D4",
    text: "#2C241E",
    muted: "#756558",
    accent: "#C85A32",
    border: "#DDD1BE",
  },
  {
    id: "02-midnight-black",
    code: "02",
    name: "Midnight Black",
    subtitle: "빛 반사 줄인 짙은 검정 · 큰 앨범 표지",
    category: "color",
    bg: "#101216",
    surface: "#181B21",
    surface2: "#22262F",
    text: "#F2F4F8",
    muted: "#95A0B2",
    accent: "#E09F5A",
    border: "#2B303B",
  },
  {
    id: "03-pure-white",
    code: "03",
    name: "Pure White",
    subtitle: "흰 바탕과 선명한 글자 · 음악 관리 최적화",
    category: "color",
    bg: "#FFFFFF",
    surface: "#F7F8FA",
    surface2: "#ECEFF3",
    text: "#14181F",
    muted: "#5A6577",
    accent: "#1F6FEB",
    border: "#DCE2EA",
  },
  {
    id: "04-ocean-blue",
    code: "04",
    name: "Ocean Blue",
    subtitle: "깊은 바다색과 선명한 현재 곡 표시",
    category: "color",
    bg: "#0D1E2E",
    surface: "#132A3E",
    surface2: "#1B3A54",
    text: "#EBF5FF",
    muted: "#8FB6D4",
    accent: "#38BDF8",
    border: "#224B6B",
  },
  {
    id: "05-forest-green",
    code: "05",
    name: "Forest Green",
    subtitle: "차분한 녹색과 모래색 · 가사 중심 화면",
    category: "color",
    bg: "#16241D",
    surface: "#1E3027",
    surface2: "#283E33",
    text: "#F1EFE8",
    muted: "#A7B8AD",
    accent: "#D4A373",
    border: "#324D3F",
  },
  {
    id: "06-rose-gold",
    code: "06",
    name: "Rose Gold",
    subtitle: "옅은 분홍과 구릿빛 금속 · 미니 플레이어 감성",
    category: "color",
    bg: "#FAF2F0",
    surface: "#FFF9F7",
    surface2: "#F2E2DD",
    text: "#3A2524",
    muted: "#8B6663",
    accent: "#B76E79",
    border: "#E5CEC7",
  },
];

export const BUILTIN_SKINS: BuiltinSkinDef[] = [
  ...CLASSIC_SKINS,
  ...VINTAGE_SKINS,
];

export interface PhotoTemplateDef {
  id: string;
  code: string;
  name: string;
  desc: string;
}

export const PHOTO_TEMPLATES: PhotoTemplateDef[] = [
  { id: "photo-01-full", code: "01", name: "전체 배경형", desc: "사진을 전체 배경으로 채우고 하단에 컨트롤을 자연스럽게 배치" },
  { id: "photo-02-frame", code: "02", name: "포토 액자형", desc: "고급 매트 액자에 사진을 크게 전시하고 하단에 곡 정보·버튼 배치" },
  { id: "photo-03-glass", code: "03", name: "투명 유리형", desc: "사진 위에 반투명 유리 질감(Glass)의 컨트롤을 띄워 가독성 유지" },
  { id: "photo-04-vinyl", code: "04", name: "LP 턴테이블형", desc: "원목 턴테이블 위 회전 LP의 중앙 라벨에 사용자 사진 적용" },
  { id: "photo-05-picturedisc", code: "05", name: "픽처 디스크형", desc: "LP판 전체에 사진이 인쇄된 디스크 (사진 회전 ON/OFF 선택)" },
  { id: "photo-06-cd", code: "06", name: "CD 플레이어형", desc: "사용자 사진을 CD 표면에 적용하여 재생 시 부드럽게 회전" },
  { id: "photo-07-album", code: "07", name: "앨범 커버형", desc: "좌측 대형 사진 쇼케이스 + 우측 곡 정보 및 재생목록 분할" },
  { id: "photo-08-mini", code: "08", name: "미니 플레이어형", desc: "작은 사진과 최소 핵심 재생 버튼만 담은 간결한 형태" },
  { id: "photo-09-slideshow", code: "09", name: "슬라이드 쇼형", desc: "여러 장의 사진을 등록해 음악에 맞춰 자연스럽게 전환" },
  { id: "photo-10-free", code: "10", name: "자유 배치형", desc: "14개 구성요소를 드래그 이동·크기 조절·잠금·자동 정렬" },
];

export function defaultFreeWidgets(): FreeLayoutWidget[] {
  return [
    { id: "album_img", label: "앨범 이미지", x: 24, y: 20, w: 148, h: 148, visible: true, locked: false, opacity: 1.0 },
    { id: "title", label: "곡 제목", x: 188, y: 28, w: 280, h: 36, visible: true, locked: false, opacity: 1.0 },
    { id: "artist", label: "가수 이름", x: 188, y: 66, w: 240, h: 28, visible: true, locked: false, opacity: 0.9 },
    { id: "time", label: "재생 시간", x: 188, y: 100, w: 150, h: 26, visible: true, locked: false, opacity: 0.9 },
    { id: "favorite", label: "즐겨찾기 버튼", x: 476, y: 28, w: 46, h: 36, visible: true, locked: false, opacity: 0.95 },
    { id: "seekbar", label: "재생 진행 막대", x: 24, y: 184, w: 500, h: 36, visible: true, locked: false, opacity: 0.95 },
    { id: "prev_next", label: "이전/다음 곡 버튼", x: 24, y: 230, w: 120, h: 44, visible: true, locked: false, opacity: 0.95 },
    { id: "play_pause", label: "재생/일시 정지 버튼", x: 156, y: 226, w: 60, h: 52, visible: true, locked: false, opacity: 1.0 },
    { id: "volume", label: "음량 조절", x: 232, y: 234, w: 170, h: 38, visible: true, locked: false, opacity: 0.95 },
    { id: "vu_meter", label: "아날로그 VU 미터", x: 414, y: 226, w: 150, h: 54, visible: true, locked: false, opacity: 0.95 },
    { id: "spectrum", label: "음악 스펙트럼", x: 24, y: 292, w: 260, h: 72, visible: true, locked: false, opacity: 0.9 },
    { id: "lyrics", label: "가사 표시 영역", x: 296, y: 292, w: 268, h: 72, visible: true, locked: false, opacity: 0.92 },
    { id: "eq_mini", label: "이퀄라이저", x: 24, y: 376, w: 260, h: 54, visible: false, locked: false, opacity: 0.9 },
    { id: "playlist_mini", label: "재생목록", x: 296, y: 376, w: 268, h: 90, visible: false, locked: false, opacity: 0.9 },
  ];
}

export const TOOLBAR_LABELS: Record<string, string> = {
  open_file: "파일 열기",
  add_folder: "폴더 등록",
  skin: "스킨 / 스튜디오",
  eq: "이퀄라이저 · 음향",
  lyrics: "가사",
  mini: "미니 모드",
  settings: "환경설정",
  ab_repeat: "구간 반복",
  speed: "재생 속도",
  detach_lyrics: "가사 창 분리",
  detach_playlist: "목록 창 분리",
  osd_lyrics: "바탕화면 가사",
  duplicates: "중복 · 누락 검사",
  batch_edit: "일괄 편집",
  formats: "형식 지원표",
  backup: "백업 · 복원",
};
