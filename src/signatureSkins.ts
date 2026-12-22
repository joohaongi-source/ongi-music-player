import { BuiltinSkinDef } from "./skins";
import { StageRenderContext, formatTime } from "./hardwareRenderer";

/**
 * [스킨 아키텍처 안내]
 * - 각 스킨은 '고정 배경 이미지(public/skins/v01.jpg ~ v11.jpg)'와
 *   '움직이는 파츠(제목 마퀴, VU 바늘, 회전 릴/LP, 진공관 불빛, 실시간 EQ, 물리 버튼)'를 분리해 관리합니다.
 * - 나중에 클린 최종 이미지로 교체하더라도 아래 SKIN_PART_MAP의 퍼센트(%) 좌표만 조정하면
 *   모든 오디오 연동 애니메이션과 물리 조작이 그대로 동작합니다.
 */

export const VINTAGE_SKINS: BuiltinSkinDef[] = [
  {
    id: "v01-antique-tube-radio",
    code: "01",
    name: "Antique Tube Radio",
    subtitle: "월넛 원목 · 중앙 진공관 발광 · 듀얼 VU · 토글 조작",
    category: "vintage",
    bg: "#2B1E14",
    surface: "#3B291B",
    surface2: "#4E3724",
    text: "#F5E8D3",
    muted: "#C4AC8E",
    accent: "#E39B43",
    border: "#6B4E34",
    hardwareMode: "sig:v01",
  },
  {
    id: "v02-vintage-turntable",
    code: "02",
    name: "Vintage Turntable",
    subtitle: "LP 회전(33/45 RPM) · 정지 시 톤암 복귀 · 듀얼 VU",
    category: "vintage",
    bg: "#311E13",
    surface: "#42291A",
    surface2: "#563724",
    text: "#F8ECDC",
    muted: "#C9B097",
    accent: "#D96636",
    border: "#6E4931",
    hardwareMode: "sig:v02",
  },
  {
    id: "v03-retro-cassette-deck",
    code: "03",
    name: "Retro Cassette Deck",
    subtitle: "카세트 릴 회전 · 테이프 카운터 · 가로형 PEAK LEVEL EQ",
    category: "vintage",
    bg: "#181B20",
    surface: "#23272E",
    surface2: "#2F343D",
    text: "#EEF1F6",
    muted: "#99A2B0",
    accent: "#E88B3A",
    border: "#3D4450",
    hardwareMode: "sig:v03",
  },
  {
    id: "v04-classic-red-boombox",
    code: "04",
    name: "Classic Red Boombox",
    subtitle: "카세트 릴 · 스피커 저음 진동 · 좌하단 오렌지 EQ",
    category: "vintage",
    bg: "#1D1415",
    surface: "#2C181A",
    surface2: "#4A1C20",
    text: "#F8F2F0",
    muted: "#C4A3A6",
    accent: "#D93838",
    border: "#6A262B",
    hardwareMode: "sig:v04",
  },
  {
    id: "v05-studio-open-reel",
    code: "05",
    name: "Studio Open Reel",
    subtitle: "좌우 대형 오픈릴 회전 · 테이프 카운터 · 듀얼 VU",
    category: "vintage",
    bg: "#1C1A18",
    surface: "#292420",
    surface2: "#3A312A",
    text: "#F5EAD8",
    muted: "#B8A68E",
    accent: "#E59A46",
    border: "#544234",
    hardwareMode: "sig:v05",
  },
  {
    id: "v06-hifi-silver-rack",
    code: "06",
    name: "Hi-Fi Silver Rack",
    subtitle: "OLED 이벤트 파형/앨범아트 · 중앙 VU · 하단 10밴드 EQ",
    category: "vintage",
    bg: "#D4D7DC",
    surface: "#E5E7EB",
    surface2: "#C9CDD4",
    text: "#181C22",
    muted: "#535B68",
    accent: "#D96A27",
    border: "#AEB4BE",
    hardwareMode: "sig:v06",
  },
  {
    id: "v07-midcentury-wood-radio",
    code: "07",
    name: "Mid-Century Wood Radio",
    subtitle: "미드센추리 원목 · 원형 진행 링 디스플레이 · 듀얼 VU",
    category: "vintage",
    bg: "#3B281B",
    surface: "#4D3525",
    surface2: "#634632",
    text: "#F7EFE3",
    muted: "#CCB8A2",
    accent: "#E39B43",
    border: "#785841",
    hardwareMode: "sig:v07",
  },
  {
    id: "v08-glowing-valve-amp",
    code: "08",
    name: "Glowing Valve Amp",
    subtitle: "VFD 곡 정보 · 4구 진공관 저음 발광 · 원형 듀얼 VU",
    category: "vintage",
    bg: "#161513",
    surface: "#211F1C",
    surface2: "#2E2A25",
    text: "#F6ECDC",
    muted: "#B3A694",
    accent: "#E8A24A",
    border: "#4B4236",
    hardwareMode: "sig:v08",
  },
  {
    id: "v09-retro-walkman-blue",
    code: "09",
    name: "Retro Walkman Blue",
    subtitle: "블루 카세트 릴 회전 · 듀얼 VU · 배터리 상태 연동",
    category: "vintage",
    bg: "#264059",
    surface: "#315170",
    surface2: "#3F658A",
    text: "#F2F7FC",
    muted: "#B2C9E0",
    accent: "#E88235",
    border: "#527DA6",
    hardwareMode: "sig:v09",
  },
  {
    id: "v10-retro-car-radio",
    code: "10",
    name: "Retro Car Radio",
    subtitle: "카세트 릴 · 라디오 주파수 바늘 Seek Bar 연동 · 듀얼 VU",
    category: "vintage",
    bg: "#17191C",
    surface: "#24272C",
    surface2: "#32373E",
    text: "#EEF2F5",
    muted: "#9BA3AE",
    accent: "#E89238",
    border: "#575F6B",
    hardwareMode: "sig:v10",
  },
];

export const SCENIC_SKINS: BuiltinSkinDef[] = [];

// ===== 좌표 기반 파츠 분리 타입 정의 =====
interface RectPct {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface ButtonZone extends RectPct {
  action: "play" | "pause" | "toggle" | "stop" | "prev" | "next" | "mute" | "rpm33" | "rpm45" | "eject";
  title: string;
  led?: boolean;
}

interface SkinPartsConfig {
  img: string;
  aspect: string; // 원본 크롭 비율 (width / height) -> 창 크기와 무관하게 좌표 100% 고정!
  // 레이아웃 맞춤 모드: compact(위아래 공간 삭제), tall(세로형 8·9번 잘림 없이 전체 표시)
  fitMode?: "compact" | "tall";
  // 곡 제목·가수 마퀴 표시 영역 (지정 스킨은 생략하여 깔끔하게 유지)
  marqueeBox?: RectPct & { color: string; bg?: string; fontSize?: number; align?: "left" | "center" | "right"; mono?: boolean };
  // 실시간 VU 미터 바늘 2개 (좌/우 피벗 좌표 %)
  vuLeft?: RectPct & { round?: boolean };
  vuRight?: RectPct & { round?: boolean };
  // 회전 파츠 (LP, 카세트 릴, 오픈 릴)
  lpDisc?: RectPct;
  tonearm?: { pivotLeft: number; pivotTop: number; lengthPct: number };
  reelLeft?: RectPct;
  reelRight?: RectPct;
  // 진공관 불빛 영역 (저음/볼륨 반응)
  tubeGlows?: RectPct[];
  // 스피커 저음 진동 영역
  woofer?: RectPct;
  // 기계식 테이프 카운터 영역
  tapeCounter?: RectPct;
  // 실시간 EQ 영역 (피크 홀드 지원)
  eqZone?: RectPct & { kind: "horiz-peak" | "orange-12" | "orange-10" | "mint-wave" | "vfd-mini" };
  // 06번 상단 디스플레이 좌측 이벤트 영역 (앨범아트/미니 파형)
  eventDisplay?: RectPct;
  // 09번 배터리 연동 영역
  batteryZone?: RectPct;
  // 10번 라디오 주파수 Seek Bar 영역
  radioSeekZone?: RectPct;
  // 11번 거북선 분위기 전환 & 파도/물보라 효과
  turtleEffects?: boolean;
  // 볼륨 퍼센트 덮어쓰기 & 노브 영역
  volPctZone?: RectPct & { color: string; bg?: string };
  // 클릭 가능한 물리 버튼 영역
  buttons?: ButtonZone[];
}

/**
 * 11종 핵심 스킨(01~11) 파츠 좌표 맵
 * - 이미지 교체 시 이 좌표 객체만 수정하면 모든 오디오 연동 기능이 그대로 유지됩니다.
 */
const SKIN_PART_MAP: Record<string, SkinPartsConfig> = {
  // 01 Antique Tube Radio (2.png -> 820x636): 진공관 불빛 강화 + 노래제목/시간 삭제
  "sig:v01": {
    img: "/skins/v01.jpg",
    aspect: "820 / 636",
    fitMode: "tall",
    vuLeft: { left: 9, top: 57, width: 27, height: 17 },
    vuRight: { left: 64, top: 57, width: 27, height: 17 },
    tubeGlows: [
      { left: 41.5, top: 56, width: 17, height: 32 },
      { left: 45, top: 64, width: 10, height: 16 },
    ],
    buttons: [
      { left: 62, top: 80, width: 9, height: 13, action: "play", title: "재생", led: true },
      { left: 72, top: 80, width: 9, height: 13, action: "stop", title: "정지" },
      { left: 82, top: 80, width: 9, height: 13, action: "pause", title: "일시정지" },
    ],
  },

  // 02 Vintage Turntable (1.png -> 820x533): 위아래 공간 삭제 + 노래제목/시간 삭제
  "sig:v02": {
    img: "/skins/v02.jpg",
    aspect: "820 / 533",
    fitMode: "compact",
    lpDisc: { left: 4.5, top: 8, width: 55, height: 84 },
    tonearm: { pivotLeft: 82, pivotTop: 15, lengthPct: 42 },
    vuLeft: { left: 61, top: 61, width: 15.5, height: 15 },
    vuRight: { left: 78.5, top: 61, width: 15.5, height: 15 },
    volPctZone: { left: 69, top: 83, width: 10, height: 7, color: "#1d1916", bg: "#d9dad8" },
    buttons: [
      { left: 5, top: 80, width: 7, height: 11, action: "toggle", title: "전원 / 재생 전환", led: true },
      { left: 81.5, top: 81, width: 6, height: 10, action: "rpm33", title: "33 RPM 속도", led: true },
      { left: 88, top: 81, width: 6, height: 10, action: "rpm45", title: "45 RPM 고속 회전", led: true },
    ],
  },

  // 03 Retro Cassette Deck (10.png -> 820x523): 위아래 공간 삭제
  "sig:v03": {
    img: "/skins/v03.jpg",
    aspect: "820 / 523",
    fitMode: "compact",
    marqueeBox: { left: 61, top: 8, width: 33, height: 14, color: "#eaf2fa", bg: "rgba(14,17,21,0.88)", fontSize: 10, align: "left" },
    reelLeft: { left: 15, top: 21, width: 13.5, height: 21 },
    reelRight: { left: 33.5, top: 21, width: 13.5, height: 21 },
    tapeCounter: { left: 60.5, top: 47.5, width: 13, height: 7 },
    vuLeft: { left: 4.5, top: 63, width: 24, height: 16 },
    vuRight: { left: 32, top: 63, width: 24, height: 16 },
    eqZone: { left: 71.5, top: 88.5, width: 23, height: 7.5, kind: "horiz-peak" },
    volPctZone: { left: 88, top: 81.5, width: 7, height: 5, color: "#dce2eb", bg: "#1c2026" },
    buttons: [
      { left: 4, top: 87, width: 8, height: 10, action: "eject", title: "파일 열기" },
      { left: 14, top: 87, width: 8, height: 10, action: "prev", title: "이전 곡" },
      { left: 22.5, top: 87, width: 8.5, height: 10, action: "play", title: "재생", led: true },
      { left: 31.5, top: 87, width: 8, height: 10, action: "next", title: "다음 곡" },
      { left: 40, top: 87, width: 8, height: 10, action: "stop", title: "정지" },
      { left: 48.5, top: 87, width: 8, height: 10, action: "pause", title: "일시정지" },
    ],
  },

  // 04 Classic Red Boombox (9.png -> 820x536): 위아래 공간 삭제
  "sig:v04": {
    img: "/skins/v04.jpg",
    aspect: "820 / 536",
    fitMode: "compact",
    marqueeBox: { left: 43, top: 25.5, width: 44, height: 8.5, color: "#191c18", bg: "#b8bca9", fontSize: 10, align: "left" },
    woofer: { left: 4.5, top: 26, width: 34, height: 52 },
    reelLeft: { left: 54.5, top: 46, width: 7.5, height: 11.5 },
    reelRight: { left: 68, top: 46, width: 7.5, height: 11.5 },
    vuLeft: { left: 42.5, top: 64.5, width: 25.5, height: 14 },
    vuRight: { left: 69.5, top: 64.5, width: 25.5, height: 14 },
    eqZone: { left: 5, top: 83.5, width: 44, height: 13.5, kind: "orange-12" },
    volPctZone: { left: 86, top: 93, width: 8, height: 5.5, color: "#d5d8de", bg: "#1a1b1d" },
    buttons: [
      { left: 89, top: 25, width: 6, height: 9, action: "eject", title: "파일 열기" },
      { left: 52, top: 86, width: 7.5, height: 10, action: "play", title: "재생", led: true },
      { left: 59.5, top: 86, width: 7.5, height: 10, action: "stop", title: "정지" },
      { left: 67, top: 86, width: 7.5, height: 10, action: "prev", title: "이전 곡" },
      { left: 74.5, top: 86, width: 7.5, height: 10, action: "next", title: "다음 곡" },
    ],
  },

  // 05 Studio Open Reel (8.png -> 820x528): 위아래 공간 삭제
  "sig:v05": {
    img: "/skins/v05.jpg",
    aspect: "820 / 528",
    fitMode: "compact",
    marqueeBox: { left: 52, top: 75, width: 26, height: 6.5, color: "#f4b868", bg: "rgba(24,22,20,0.9)", fontSize: 9, align: "center" },
    reelLeft: { left: 12, top: 6, width: 31, height: 48 },
    reelRight: { left: 57, top: 6, width: 31, height: 48 },
    tapeCounter: { left: 79.5, top: 79, width: 10.5, height: 5.5 },
    vuLeft: { left: 6, top: 79, width: 20, height: 16 },
    vuRight: { left: 29, top: 79, width: 20, height: 16 },
    buttons: [
      { left: 57, top: 87, width: 4.5, height: 8, action: "prev", title: "이전 곡" },
      { left: 62.5, top: 87, width: 4.5, height: 8, action: "play", title: "재생", led: true },
      { left: 68, top: 87, width: 4.5, height: 8, action: "stop", title: "정지" },
      { left: 73.5, top: 87, width: 4.5, height: 8, action: "pause", title: "일시정지" },
    ],
  },

  // 06 Hi-Fi Silver Rack (7.png -> 820x537): 위아래 공간 삭제
  "sig:v06": {
    img: "/skins/v06.jpg",
    aspect: "820 / 537",
    fitMode: "compact",
    eventDisplay: { left: 7, top: 10.5, width: 38, height: 22 },
    marqueeBox: { left: 47, top: 12, width: 45, height: 18, color: "#f0f6fc", bg: "rgba(10,12,16,0.72)", fontSize: 11, align: "right" },
    vuLeft: { left: 28.5, top: 47.5, width: 20, height: 18 },
    vuRight: { left: 51, top: 47.5, width: 20, height: 18 },
    eqZone: { left: 27, top: 80, width: 46, height: 14, kind: "orange-10" },
    volPctZone: { left: 80.5, top: 84, width: 13, height: 7.5, color: "#15191f", bg: "#cfd3da" },
    buttons: [
      { left: 6, top: 44, width: 6, height: 14, action: "toggle", title: "재생/일시정지 토글", led: true },
      { left: 16.5, top: 44, width: 6, height: 14, action: "mute", title: "음소거 토글", led: true },
      { left: 6, top: 83, width: 6.5, height: 10, action: "stop", title: "정지" },
      { left: 16, top: 83, width: 6.5, height: 10, action: "toggle", title: "재생/일시정지", led: true },
    ],
  },

  // 07 Mid-Century Wood Radio (6.png -> 820x540): 위아래 공간 삭제 + 노래제목/시간 삭제
  "sig:v07": {
    img: "/skins/v07.jpg",
    aspect: "820 / 540",
    fitMode: "compact",
    vuLeft: { left: 53.5, top: 61, width: 18, height: 14 },
    vuRight: { left: 74, top: 61, width: 18, height: 14 },
    volPctZone: { left: 53, top: 88, width: 8, height: 5.5, color: "#f2dec0", bg: "#4a301e" },
    buttons: [
      { left: 62.5, top: 81, width: 9, height: 9, action: "toggle", title: "재생/일시정지", led: true },
      { left: 73, top: 81, width: 5, height: 9, action: "next", title: "다음 곡" },
      { left: 78, top: 81, width: 5, height: 9, action: "prev", title: "이전 곡" },
    ],
  },

  // 08 Glowing Valve Amp (신규 와이드 6구 진공관 이미지 -> 820x615): 위아래 공백 없이 전체 표시
  "sig:v08": {
    img: "/skins/v08.jpg",
    aspect: "820 / 615",
    fitMode: "compact",
    marqueeBox: { left: 3, top: 10.5, width: 45, height: 9.5, color: "#7cf2a8", bg: "rgba(11,22,15,0.92)", fontSize: 10, align: "left", mono: true },
    eqZone: { left: 48.5, top: 11, width: 15.5, height: 8.5, kind: "vfd-mini" },
    tubeGlows: [
      { left: 12, top: 24, width: 10, height: 24 },
      { left: 26, top: 24, width: 10, height: 24 },
      { left: 40, top: 29, width: 9, height: 19 },
      { left: 50.5, top: 29, width: 9, height: 19 },
      { left: 63, top: 24, width: 10, height: 24 },
      { left: 77, top: 24, width: 10, height: 24 },
    ],
    vuLeft: { left: 25.5, top: 52, width: 22.5, height: 29.5, round: true },
    vuRight: { left: 52, top: 52, width: 22.5, height: 29.5, round: true },
    volPctZone: { left: 16.5, top: 77, width: 10.5, height: 5.5, color: "#e5d5b7", bg: "#1c1a18" },
  },

  // 09 Retro Walkman Blue (4.png -> 820x654): 가려진 스킨 전부 보이게(tall fit) + 노래제목/시간 삭제
  "sig:v09": {
    img: "/skins/v09.jpg",
    aspect: "820 / 654",
    fitMode: "tall",
    reelLeft: { left: 22, top: 29, width: 17, height: 21 },
    reelRight: { left: 57, top: 29, width: 17, height: 21 },
    vuLeft: { left: 6.5, top: 78, width: 20.5, height: 14.5 },
    vuRight: { left: 29, top: 78, width: 20.5, height: 14.5 },
    batteryZone: { left: 82, top: 79, width: 9, height: 5.5 },
    volPctZone: { left: 65, top: 79, width: 9, height: 5.5, color: "#152536", bg: "#799dbb" },
    buttons: [
      { left: 54, top: 86, width: 9.5, height: 12, action: "play", title: "재생", led: true },
      { left: 64, top: 86, width: 9.5, height: 12, action: "stop", title: "정지" },
      { left: 74, top: 86, width: 9.5, height: 12, action: "prev", title: "이전 곡" },
      { left: 84, top: 86, width: 9.5, height: 12, action: "next", title: "다음 곡" },
    ],
  },

  // 10 Retro Car Radio (3.png -> 820x457): 위아래 공간 삭제 + 노래제목/시간 삭제
  "sig:v10": {
    img: "/skins/v10.jpg",
    aspect: "820 / 457",
    fitMode: "compact",
    reelLeft: { left: 14.5, top: 32.5, width: 11, height: 20 },
    reelRight: { left: 31, top: 32.5, width: 11, height: 20 },
    vuLeft: { left: 6.5, top: 71, width: 20, height: 18 },
    vuRight: { left: 28.5, top: 71, width: 20, height: 18 },
    radioSeekZone: { left: 53, top: 20, width: 37, height: 13 },
    buttons: [
      { left: 68, top: 75, width: 12.5, height: 12, action: "toggle", title: "재생/일시정지", led: true },
      { left: 83, top: 75, width: 11, height: 12, action: "next", title: "다음 곡" },
    ],
  },

  // 11 거북선 배경 테마 (11.png -> 820x461): 위아래 공간 삭제 + 노래제목/시간 삭제 + 노을 + 용머리 입 연기
  "sig:v11": {
    img: "/skins/v11.jpg",
    aspect: "820 / 461",
    fitMode: "compact",
    eqZone: { left: 5, top: 77, width: 90, height: 18, kind: "mint-wave" },
    turtleEffects: true,
  },
};

// 기존 S01~S10 풍경 테마도 동일 아키텍처로 유지
const SCENIC_IMG_MAP: Record<string, { img: string; aspect: string; marquee: RectPct & { color: string; bg: string } }> = {
  "sig:s01": { img: "/skins/s01.jpg", aspect: "780 / 499", marquee: { left: 41, top: 18, width: 53, height: 14, color: "#ffffff", bg: "rgba(14,28,54,0.68)" } },
  "sig:s02": { img: "/skins/s02.jpg", aspect: "780 / 501", marquee: { left: 34, top: 20, width: 32, height: 12, color: "#2b2014", bg: "rgba(232,222,195,0.88)" } },
  "sig:s03": { img: "/skins/s03.jpg", aspect: "528 / 616", marquee: { left: 52, top: 20, width: 35, height: 14, color: "#ffffff", bg: "rgba(28,68,120,0.86)" } },
  "sig:s04": { img: "/skins/s04.jpg", aspect: "780 / 532", marquee: { left: 52, top: 24, width: 44, height: 14, color: "#fff4e6", bg: "rgba(38,24,18,0.62)" } },
  "sig:s05": { img: "/skins/s05.jpg", aspect: "780 / 506", marquee: { left: 11, top: 20, width: 24, height: 16, color: "#eaf7ff", bg: "rgba(14,28,44,0.84)" } },
  "sig:s06": { img: "/skins/s06.jpg", aspect: "780 / 523", marquee: { left: 52, top: 14, width: 42, height: 14, color: "#fff4e8", bg: "rgba(32,20,16,0.65)" } },
  "sig:s07": { img: "/skins/s07.jpg", aspect: "780 / 523", marquee: { left: 32, top: 4, width: 36, height: 9, color: "#f5e2ba", bg: "rgba(38,28,18,0.88)" } },
  "sig:s08": { img: "/skins/s08.jpg", aspect: "780 / 530", marquee: { left: 48, top: 34, width: 40, height: 14, color: "#ffffff", bg: "rgba(18,26,38,0.72)" } },
  "sig:s09": { img: "/skins/s09.jpg", aspect: "780 / 494", marquee: { left: 48, top: 12, width: 44, height: 14, color: "#ffffff", bg: "rgba(18,46,48,0.68)" } },
  "sig:s10": { img: "/skins/s10.jpg", aspect: "780 / 533", marquee: { left: 46, top: 21, width: 48, height: 14, color: "#ffffff", bg: "rgba(14,52,82,0.64)" } },
};

function vuAngle(level: number): number {
  const clamped = Math.max(0, Math.min(1, level * 1.45));
  return -40 + clamped * 80;
}

/**
 * 긴 노래 제목/가수는 자동으로 부드러운 마퀴(흐르는 글자) 스크롤 적용
 */
function renderMarqueeHTML(text: string): string {
  const isLong = text.length > 16;
  if (!isLong) {
    return `<span style="white-space:nowrap;">${text}</span>`;
  }
  return `<span class="ongi-marquee-track"><span>${text}&nbsp;&nbsp;&nbsp;•&nbsp;&nbsp;&nbsp;${text}</span></span>`;
}

/**
 * 실시간 오디오 연동 VU 바늘 오버레이 (정확한 하단 중앙 피벗 회전)
 */
function renderLiveVuOverlay(id: string, rect: RectPct & { round?: boolean }, angleDeg: number): string {
  return `
    <div style="position:absolute; left:${rect.left}%; top:${rect.top}%; width:${rect.width}%; height:${rect.height}%; pointer-events:none; overflow:hidden; ${rect.round ? "border-radius:50%;" : "border-radius:3px;"}">
      <div style="position:absolute; inset:0; background:radial-gradient(circle at 50% 92%, rgba(246,228,184,0.88) 0%, rgba(246,228,184,0.52) 45%, transparent 72%);"></div>
      <div id="${id}" style="position:absolute; left:50%; bottom:${rect.round ? "16%" : "8%"}; width:2px; height:${rect.round ? "66%" : "78%"}; margin-left:-1px; background:linear-gradient(180deg,#d93829 0%,#1f1812 35%); border-radius:2px; transform-origin:50% 100%; transform:rotate(${angleDeg.toFixed(1)}deg); box-shadow:0 0 3px rgba(0,0,0,0.45); transition:transform 65ms linear;"></div>
      <div style="position:absolute; left:50%; bottom:${rect.round ? "11%" : "2%"}; width:7px; height:7px; margin-left:-3.5px; border-radius:50%; background:#2a221c;"></div>
    </div>`;
}

/**
 * 실시간 회전 릴 / LP 오버레이 (정확한 중심축 회전)
 */
function renderSpinningReel(id: string, rect: RectPct, angleDeg: number, isLp = false): string {
  return `
    <div id="${id}" style="position:absolute; left:${rect.left}%; top:${rect.top}%; width:${rect.width}%; height:${rect.height}%; border-radius:50%; pointer-events:none; transform-origin:50% 50%; transform:rotate(${angleDeg.toFixed(1)}deg);">
      ${
        isLp
          ? `<div style="position:absolute; inset:3%; border-radius:50%; background:conic-gradient(from 0deg, transparent 0 38deg, rgba(255,255,255,0.14) 55deg, transparent 78deg, transparent 180deg, rgba(255,255,255,0.11) 205deg, transparent 235deg); border:1px solid rgba(255,255,255,0.08);"></div>`
          : `<svg viewBox="0 0 100 100" style="width:100%; height:100%; opacity:0.78;">
               <circle cx="50" cy="50" r="42" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="2" stroke-dasharray="14 14"/>
               <line x1="50" y1="14" x2="50" y2="34" stroke="rgba(255,255,255,0.55)" stroke-width="4" stroke-linecap="round"/>
               <line x1="19" y1="68" x2="36" y2="58" stroke="rgba(255,255,255,0.55)" stroke-width="4" stroke-linecap="round"/>
               <line x1="81" y1="68" x2="64" y2="58" stroke="rgba(255,255,255,0.55)" stroke-width="4" stroke-linecap="round"/>
             </svg>`
      }
    </div>`;
}

/**
 * 실시간 EQ + 피크 홀드 영역 렌더러
 */
function renderEqOverlay(zone: NonNullable<SkinPartsConfig["eqZone"]>): string {
  if (zone.kind === "horiz-peak") {
    // 03 Retro Cassette Deck: 좌/우 2줄 가로형 PEAK LEVEL 바 + 피크 홀드
    return `
      <div id="skin-eq-zone" data-eq-kind="horiz-peak" style="position:absolute; left:${zone.left}%; top:${zone.top}%; width:${zone.width}%; height:${zone.height}%; background:rgba(12,14,17,0.88); border-radius:2px; padding:2px 3px; display:flex; flex-direction:column; justify-content:space-between; pointer-events:none;">
        <div style="position:relative; height:42%; background:#1f2329; border-radius:1px; overflow:hidden;">
          <div id="eq-horiz-l" style="height:100%; width:8%; background:linear-gradient(90deg,#f59e0b 0%,#fb923c 72%,#ef4444 100%); transition:width 65ms linear;"></div>
          <div id="eq-horiz-peak-l" style="position:absolute; top:0; bottom:0; left:8%; width:2px; background:#fff4d4;"></div>
        </div>
        <div style="position:relative; height:42%; background:#1f2329; border-radius:1px; overflow:hidden;">
          <div id="eq-horiz-r" style="height:100%; width:8%; background:linear-gradient(90deg,#f59e0b 0%,#fb923c 72%,#ef4444 100%); transition:width 65ms linear;"></div>
          <div id="eq-horiz-peak-r" style="position:absolute; top:0; bottom:0; left:8%; width:2px; background:#fff4d4;"></div>
        </div>
      </div>`;
  }

  const count = zone.kind === "orange-10" ? 10 : zone.kind === "orange-12" ? 12 : zone.kind === "vfd-mini" ? 10 : 28;
  const barColor =
    zone.kind === "mint-wave"
      ? "linear-gradient(180deg,#a7fff0 0%,#4be3c8 55%,#149e96 100%)"
      : zone.kind === "vfd-mini"
      ? "#7cf2a8"
      : "linear-gradient(180deg,#ffcf6e 0%,#f97316 55%,#c2410c 100%)";
  const bg =
    zone.kind === "mint-wave"
      ? "linear-gradient(180deg,transparent 0%,rgba(8,26,34,0.45) 100%)"
      : zone.kind === "vfd-mini"
      ? "rgba(10,20,14,0.9)"
      : "rgba(14,13,12,0.88)";

  const cols = Array.from(
    { length: count },
    (_, i) => `
      <div style="flex:1; height:100%; position:relative; display:flex; align-items:flex-end;">
        <div class="skin-eq-bar" data-band="${i}" style="width:100%; height:6%; background:${barColor}; border-radius:1.5px 1.5px 0 0; transition:height 55ms linear;"></div>
        <div class="skin-eq-peak" data-peak="${i}" style="position:absolute; left:0; right:0; bottom:6%; height:2px; background:${zone.kind === "mint-wave" ? "#e2fff9" : "#fff1c2"}; border-radius:1px;"></div>
      </div>`
  ).join("");

  return `
    <div id="skin-eq-zone" data-eq-kind="${zone.kind}" style="position:absolute; left:${zone.left}%; top:${zone.top}%; width:${zone.width}%; height:${zone.height}%; background:${bg}; border-radius:3px; padding:2px 3px; display:flex; align-items:flex-end; gap:${zone.kind === "mint-wave" ? "2px" : "2.5px"}; pointer-events:none;">
      ${cols}
    </div>`;
}

export function renderSignatureStage(ctx: StageRenderContext, mode: string): string {
  const pb = ctx.playback;
  const title = ctx.track?.title || "ONGI Music Player";
  const artist = ctx.track?.artist && ctx.track.artist !== "알 수 없는 아티스트" ? ctx.track.artist : "";
  const fullLabel = artist ? `${title} - ${artist}` : title;
  const posStr = formatTime(pb.position_sec);
  const durStr = formatTime(pb.duration_sec);
  const ratio = pb.duration_sec > 0 ? Math.max(0, Math.min(1, pb.position_sec / pb.duration_sec)) : 0;
  const volPct = Math.round((pb.muted ? 0 : pb.volume) * 100);
  const lAng = vuAngle(pb.vu_left);
  const rAng = vuAngle(pb.vu_right);
  const bass = pb.bass_level ?? 0;

  // 01~11 핵심 오디오 연동 스킨 처리
  const cfg = SKIN_PART_MAP[mode];
  if (cfg) {
    const parts: string[] = [];

    // 11번 거북선: 배경 노을(석양) 분위기 전환 + 용머리 입 연기 애니메이션 + 하단 파도·물보라
    if (cfg.turtleEffects) {
      parts.push(`
        <div id="turtle-sky-mood" class="turtle-sunset-overlay" style="position:absolute; inset:0; pointer-events:none; background:linear-gradient(180deg, rgba(255,94,38,0.36) 0%, rgba(255,152,62,0.30) 36%, rgba(196,64,88,0.16) 60%, transparent 82%); mix-blend-mode:screen;"></div>
        <div style="position:absolute; left:9%; top:14%; width:22%; height:22%; pointer-events:none; overflow:visible;">
          <div class="dragon-smoke-particle" style="left:28%; top:34%; width:16px; height:16px; animation-delay:0s;"></div>
          <div class="dragon-smoke-particle" style="left:25%; top:32%; width:20px; height:20px; animation-delay:0.85s;"></div>
          <div class="dragon-smoke-particle" style="left:27%; top:36%; width:14px; height:14px; animation-delay:1.7s;"></div>
          <div class="dragon-smoke-particle" style="left:24%; top:30%; width:22px; height:22px; animation-delay:2.55s;"></div>
        </div>
        <div class="turtle-wave-shimmer" style="position:absolute; left:0; right:0; bottom:0; height:28%; pointer-events:none; background:linear-gradient(90deg, transparent, rgba(167,255,240,0.25), transparent); opacity:${pb.playing ? "0.78" : "0.24"};"></div>
      `);
    }

    // 04번 레드 붐박스: 스피커 저음 진동
    if (cfg.woofer) {
      const wScale = (1 + bass * 0.055).toFixed(3);
      parts.push(`
        <div id="boombox-woofer" style="position:absolute; left:${cfg.woofer.left}%; top:${cfg.woofer.top}%; width:${cfg.woofer.width}%; height:${cfg.woofer.height}%; border-radius:50%; pointer-events:none; border:2px solid rgba(255,150,90,${(bass * 0.65).toFixed(2)}); box-shadow:inset 0 0 ${Math.round(bass * 22)}px rgba(255,120,60,${(bass * 0.55).toFixed(2)}); transform:scale(${wScale}); transition:transform 60ms linear;"></div>
      `);
    }

    // 01/08번 진공관 발광 (저음·볼륨 반응 + 필라멘트 중심 고휘도 발광)
    if (cfg.tubeGlows) {
      const tubeOp = pb.playing ? Math.min(1, 0.45 + bass * 0.55 + pb.volume * 0.25) : 0.24;
      cfg.tubeGlows.forEach((tg, i) => {
        parts.push(`
          <div class="tube-glow-part" data-tube="${i}" style="position:absolute; left:${tg.left}%; top:${tg.top}%; width:${tg.width}%; height:${tg.height}%; border-radius:42%; pointer-events:none; background:radial-gradient(circle, rgba(255,224,130,${tubeOp.toFixed(2)}) 0%, rgba(255,138,38,${(tubeOp * 0.78).toFixed(2)}) 44%, rgba(255,82,16,${(tubeOp * 0.35).toFixed(2)}) 70%, transparent 86%); mix-blend-mode:screen; box-shadow:0 0 18px rgba(255,140,40,${(tubeOp * 0.65).toFixed(2)}); transition:opacity 70ms linear;"></div>
        `);
      });
    }

    // 02번 턴테이블 LP 회전 & 톤암 (정지 시 자동 복귀!)
    if (cfg.lpDisc) {
      parts.push(renderSpinningReel("vinyl-disc", cfg.lpDisc, ctx.discAngleDeg, true));
    }
    if (cfg.tonearm) {
      const armDeg = pb.playing || pb.paused ? 26 + ratio * 20 : 2;
      parts.push(`
        <div id="tonearm-pivot" style="position:absolute; left:${cfg.tonearm.pivotLeft}%; top:${cfg.tonearm.pivotTop}%; width:4px; height:4px; pointer-events:none; transform-origin:50% 50%; transform:rotate(${armDeg.toFixed(1)}deg); transition:transform 280ms ease;">
          <div style="position:absolute; left:-1.5px; top:0; width:3px; height:92px; background:linear-gradient(90deg,rgba(240,244,250,0.85),rgba(130,136,146,0.7)); border-radius:2px; box-shadow:0 2px 5px rgba(0,0,0,0.5);"></div>
        </div>
      `);
    }

    // 카세트 릴 / 오픈 릴 회전
    if (cfg.reelLeft) {
      const id = mode === "sig:v05" ? "openreel-l" : "cassette-reel-l";
      parts.push(renderSpinningReel(id, cfg.reelLeft, ctx.discAngleDeg * 1.3));
    }
    if (cfg.reelRight) {
      const id = mode === "sig:v05" ? "openreel-r" : "cassette-reel-r";
      parts.push(renderSpinningReel(id, cfg.reelRight, ctx.discAngleDeg * 1.3));
    }

    // 기계식 테이프 카운터 (재생 시간 연동)
    if (cfg.tapeCounter) {
      const cnt = Math.floor(pb.position_sec).toString().padStart(4, "0");
      parts.push(`
        <div id="tape-counter" style="position:absolute; left:${cfg.tapeCounter.left}%; top:${cfg.tapeCounter.top}%; width:${cfg.tapeCounter.width}%; height:${cfg.tapeCounter.height}%; background:#0f1114; color:#f2e7d0; font-family:monospace; font-size:9px; font-weight:800; letter-spacing:1.5px; display:flex; align-items:center; justify-content:center; border-radius:2px; border:1px solid #3c424c; pointer-events:none;">${cnt}</div>
      `);
    }

    // 06번 상단 OLED 좌측 이벤트 애니메이션 (앨범아트 + 미니 파형)
    if (cfg.eventDisplay) {
      parts.push(`
        <div style="position:absolute; left:${cfg.eventDisplay.left}%; top:${cfg.eventDisplay.top}%; width:${cfg.eventDisplay.width}%; height:${cfg.eventDisplay.height}%; background:rgba(10,12,16,0.86); border-radius:3px; padding:3px 5px; display:flex; align-items:center; gap:6px; pointer-events:none;">
          ${
            ctx.coverUrl
              ? `<img src="${ctx.coverUrl}" style="height:100%; aspect-ratio:1/1; border-radius:3px; object-fit:cover;" />`
              : `<div style="height:100%; aspect-ratio:1/1; border-radius:3px; background:linear-gradient(135deg,#2c3e50,#e86e2c); display:flex; align-items:center; justify-content:center; color:#fff; font-size:12px;">♫</div>`
          }
          <div style="flex:1; height:76%; display:flex; align-items:flex-end; gap:2px;">
            ${Array.from({ length: 10 }, (_, i) => `<div class="skin-eq-bar" data-band="${i}" style="flex:1; height:12%; background:linear-gradient(180deg,#5ce1ff,#f59e0b); border-radius:1px;"></div>`).join("")}
          </div>
        </div>
      `);
    }

    // 09번 워크맨 배터리 상태 연동
    if (cfg.batteryZone) {
      const batPct = pb.playing ? Math.max(25, Math.round(100 - ratio * 65)) : 100;
      const batColor = batPct > 50 ? "#4ade80" : batPct > 25 ? "#f59e0b" : "#ef4444";
      parts.push(`
        <div style="position:absolute; left:${cfg.batteryZone.left}%; top:${cfg.batteryZone.top}%; width:${cfg.batteryZone.width}%; height:${cfg.batteryZone.height}%; background:#141e29; border:1px solid #527394; border-radius:2px; padding:1.5px; pointer-events:none;">
          <div style="height:100%; width:${batPct}%; background:${batColor}; border-radius:1px; transition:width 300ms linear;"></div>
        </div>
      `);
    }

    // 10번 카오디오 라디오 주파수 바늘 Seek Bar 연동 (클릭으로 탐색 가능!)
    if (cfg.radioSeekZone) {
      parts.push(`
        <div id="radio-seek-bar" data-skin-act="seek_radio" title="클릭하여 재생 위치 이동" style="position:absolute; left:${cfg.radioSeekZone.left}%; top:${cfg.radioSeekZone.top}%; width:${cfg.radioSeekZone.width}%; height:${cfg.radioSeekZone.height}%; cursor:pointer; z-index:4;">
          <div id="radio-seek-needle" style="position:absolute; top:0; bottom:0; left:${(ratio * 96).toFixed(1)}%; width:2.5px; background:#ff7b29; box-shadow:0 0 6px #ff9a4d; border-radius:1px; transition:left 120ms linear;"></div>
        </div>
      `);
    }

    // 듀얼 VU 미터 바늘 (실제 오디오 레벨 연동)
    if (cfg.vuLeft) parts.push(renderLiveVuOverlay("vu-needle-l", cfg.vuLeft, lAng));
    if (cfg.vuRight) parts.push(renderLiveVuOverlay("vu-needle-r", cfg.vuRight, rAng));

    // 실시간 EQ + 피크 홀드
    if (cfg.eqZone) parts.push(renderEqOverlay(cfg.eqZone));

    // 볼륨 퍼센트 실시간 표시
    if (cfg.volPctZone) {
      parts.push(`
        <div id="skin-vol-pct" style="position:absolute; left:${cfg.volPctZone.left}%; top:${cfg.volPctZone.top}%; width:${cfg.volPctZone.width}%; height:${cfg.volPctZone.height}%; background:${cfg.volPctZone.bg || "transparent"}; color:${cfg.volPctZone.color}; font-size:9px; font-weight:800; display:flex; align-items:center; justify-content:center; border-radius:2px; pointer-events:none; font-variant-numeric:tabular-nums;">${volPct}%</div>
      `);
    }

    // 노래 제목 / 가수 마퀴 표시
    if (cfg.marqueeBox) {
      const m = cfg.marqueeBox;
      parts.push(`
        <div style="position:absolute; left:${m.left}%; top:${m.top}%; width:${m.width}%; height:${m.height}%; background:${m.bg || "transparent"}; color:${m.color}; font-size:${m.fontSize || 10}px; font-weight:800; ${m.mono ? "font-family:monospace;" : ""} display:flex; flex-direction:column; justify-content:center; text-align:${m.align || "left"}; padding:1px 5px; border-radius:4px; overflow:hidden; pointer-events:none; line-height:1.2;">
          <div class="ongi-marquee-clip">${renderMarqueeHTML(fullLabel)}</div>
          <div id="sig-live-time" style="font-size:0.82em; opacity:0.86; font-variant-numeric:tabular-nums;">${posStr} / ${durStr}</div>
        </div>
      `);
    }

    // 물리 버튼·토글·스위치 조작 핫스팟 + LED 점등
    if (cfg.buttons) {
      for (const b of cfg.buttons) {
        const isActive =
          (b.action === "play" && pb.playing) ||
          (b.action === "toggle" && pb.playing) ||
          (b.action === "mute" && pb.muted) ||
          (b.action === "rpm33" && pb.speed < 1.15) ||
          (b.action === "rpm45" && pb.speed >= 1.15);
        parts.push(`
          <button data-skin-act="${b.action}" title="${b.title}" style="position:absolute; left:${b.left}%; top:${b.top}%; width:${b.width}%; height:${b.height}%; background:transparent; border:${isActive && b.led ? "1.5px solid rgba(255,180,70,0.85)" : "1px solid transparent"}; border-radius:4px; cursor:pointer; padding:0; z-index:5; box-shadow:${isActive && b.led ? "0 0 8px rgba(255,165,50,0.65)" : "none"};">
            ${b.led && isActive ? `<span style="position:absolute; top:2px; right:2px; width:5px; height:5px; border-radius:50%; background:#ffb74d; box-shadow:0 0 5px #ff9800;"></span>` : ""}
          </button>
        `);
      }
    }

    const isTall = cfg.fitMode === "tall";
    const plateStyle = isTall
      ? `position:relative; height:100%; width:auto; max-width:100%; max-height:100%; aspect-ratio:${cfg.aspect}; overflow:hidden; border-radius:8px; margin:0 auto;`
      : `position:relative; width:100%; height:100%; overflow:hidden; border-radius:8px;`;

    return `
      <div class="stage-visual ${isTall ? "sig-tall" : "sig-compact"}">
        <div class="skin-plate-box" style="${plateStyle}">
          <img src="${cfg.img}" alt="${ctx.skin.name}" style="width:100%; height:100%; object-fit:fill; display:block; user-select:none; pointer-events:none;" />
          ${parts.join("")}
        </div>
      </div>`;
  }

  // S01~S10 풍경 테마 스킨
  const sc = SCENIC_IMG_MAP[mode] || SCENIC_IMG_MAP["sig:s01"];
  return `
    <div class="stage-visual" style="position:relative; padding:0; overflow:hidden; min-height:240px; background:var(--bg); border:1px solid var(--border); border-radius:10px; display:flex; align-items:center; justify-content:center;">
      <div class="skin-plate-box" style="position:relative; width:100%; max-height:100%; aspect-ratio:${sc.aspect}; overflow:hidden; border-radius:8px;">
        <img src="${sc.img}" alt="${ctx.skin.name}" style="width:100%; height:100%; object-fit:fill; display:block; user-select:none; pointer-events:none;" />
        <div style="position:absolute; left:${sc.marquee.left}%; top:${sc.marquee.top}%; width:${sc.marquee.width}%; height:${sc.marquee.height}%; background:${sc.marquee.bg}; color:${sc.marquee.color}; padding:2px 6px; border-radius:5px; display:flex; flex-direction:column; justify-content:center; overflow:hidden; pointer-events:none;">
          <div class="ongi-marquee-clip" style="font-size:10.5px; font-weight:800;">${renderMarqueeHTML(fullLabel)}</div>
          <div id="sig-live-time" style="font-size:8.5px; opacity:0.9; font-variant-numeric:tabular-nums;">${posStr} / ${durStr}</div>
        </div>
      </div>
    </div>`;
}
