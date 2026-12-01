/* =========================================================
   Thomas 연구소 — 배치 편집 모드 (layout.js)
   지도 배경(바닥·외곽벽·소장실 유리벽) 위에 물품을 개별 오브젝트로 얹고,
   끌어 옮기기 · 종류 변경 · 90° 회전 · 추가 · 삭제 · 초기화를 지원합니다.
   저장: localStorage 'thomas.layout.v1'
   ========================================================= */
(() => {
  'use strict';

  const LAYOUT_KEY = 'thomas.layout.v1';
  const SHADOW = 'rgba(74,46,20,.18)';

  const ROOM_INFO = {
    command: { name: '연구소장실', icon: '🎯', x: 61, y: 23 },
    meeting: { name: '대회의실', icon: '🏛️', x: 33, y: 38 },
    work: { name: '연구소', icon: '💻', x: 57, y: 52 },
    lounge: { name: '라운지', icon: '☕', x: 82, y: 58 },
    invest: { name: '투자연구소', icon: '📈', x: 25, y: 56 },
    music: { name: '음악교재연구방', icon: '🎼', x: 25, y: 78 },
  };

  /* ---------- 그림(공통 조각) ---------- */
  const KEYS = Array.from({ length: 17 }, (_, i) =>
    `<line x1="${18 + i * 5}" y1="50" x2="${18 + i * 5}" y2="66" stroke="#c9b79a" stroke-width=".9"/>`).join('');
  const BOOKS = (y) => [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const colors = ['#c9743f', '#7a6cc0', '#3f9c68', '#c9892c', '#5b8fa8', '#a8532f', '#8c7a64'];
    const h = 10 + (i % 3) * 2;
    return `<rect x="${32 + i * 8}" y="${y + 16 - h}" width="6" height="${h}" rx="1" fill="${colors[i]}"/>`;
  }).join('');

  const ART = {
    desk_dual: `
      <ellipse cx="60" cy="81" rx="52" ry="6" fill="${SHADOW}"/>
      <rect x="16" y="8" width="36" height="30" rx="4" fill="#3d372f"/>
      <rect x="19" y="11" width="30" height="24" rx="2" fill="#8fb6c1"/>
      <path d="M19 32 L34 11 h9 L24 35 Z" fill="#ffffff" opacity=".16"/>
      <rect x="31" y="38" width="6" height="8" fill="#6b5a48"/>
      <rect x="24" y="45" width="20" height="4" rx="2" fill="#6b5a48"/>
      <rect x="68" y="8" width="36" height="30" rx="4" fill="#3d372f"/>
      <rect x="71" y="11" width="30" height="24" rx="2" fill="#9cc0ca"/>
      <path d="M71 32 L86 11 h9 L76 35 Z" fill="#ffffff" opacity=".16"/>
      <rect x="83" y="38" width="6" height="8" fill="#6b5a48"/>
      <rect x="76" y="45" width="20" height="4" rx="2" fill="#6b5a48"/>
      <rect x="8" y="50" width="104" height="15" rx="5" fill="#d8ab74"/>
      <rect x="8" y="62" width="104" height="9" rx="4" fill="#b6854f"/>
      <rect x="12" y="50" width="96" height="3" rx="1.5" fill="#eccb9f" opacity=".85"/>
      <rect x="15" y="70" width="7" height="9" rx="2" fill="#8f6639"/>
      <rect x="98" y="70" width="7" height="9" rx="2" fill="#8f6639"/>
      <rect x="40" y="54" width="34" height="8" rx="3" fill="#f3e9d6"/>
      <rect x="40" y="54" width="34" height="2.4" rx="1" fill="#fffaf0" opacity=".85"/>
      <ellipse cx="84" cy="59" rx="4.2" ry="3" fill="#efe4cf"/>
      <rect x="22" y="55" width="9" height="8" rx="2" fill="#f6efe1"/>`,
    desk_single: `
      <ellipse cx="60" cy="81" rx="46" ry="6" fill="${SHADOW}"/>
      <rect x="42" y="8" width="36" height="30" rx="4" fill="#3d372f"/>
      <rect x="45" y="11" width="30" height="24" rx="2" fill="#8fb6c1"/>
      <path d="M45 32 L60 11 h9 L50 35 Z" fill="#ffffff" opacity=".16"/>
      <rect x="57" y="38" width="6" height="8" fill="#6b5a48"/>
      <rect x="50" y="45" width="20" height="4" rx="2" fill="#6b5a48"/>
      <rect x="10" y="50" width="100" height="15" rx="5" fill="#d8ab74"/>
      <rect x="10" y="62" width="100" height="9" rx="4" fill="#b6854f"/>
      <rect x="14" y="50" width="92" height="3" rx="1.5" fill="#eccb9f" opacity=".85"/>
      <rect x="17" y="70" width="7" height="9" rx="2" fill="#8f6639"/>
      <rect x="96" y="70" width="7" height="9" rx="2" fill="#8f6639"/>
      <rect x="40" y="54" width="34" height="8" rx="3" fill="#f3e9d6"/>
      <ellipse cx="82" cy="59" rx="4.2" ry="3" fill="#efe4cf"/>`,
    chair: `
      <g stroke="#a2917a" stroke-width="2.4" stroke-linecap="round">
        <line x1="60" y1="62" x2="60" y2="80"/>
        <line x1="60" y1="62" x2="43" y2="73"/>
        <line x1="60" y1="62" x2="77" y2="73"/>
        <line x1="60" y1="62" x2="45" y2="53"/>
        <line x1="60" y1="62" x2="75" y2="53"/>
      </g>
      <ellipse cx="60" cy="60" rx="22" ry="17" fill="#cdbb9c" stroke="#b09e80" stroke-width="1.2"/>
      <path d="M38 48 Q60 20 82 48" fill="none" stroke="#b09e80" stroke-width="12" stroke-linecap="round"/>
      <path d="M41 45 Q60 24 79 45" fill="none" stroke="#c8b897" stroke-width="4" stroke-linecap="round" opacity=".9"/>
      <ellipse cx="62" cy="66" rx="30" ry="18" fill="${SHADOW}" opacity=".5"/>
    `,
    stool: `
      <ellipse cx="60" cy="80" rx="19" ry="4.5" fill="${SHADOW}"/>
      <line x1="44" y1="78" x2="52" y2="58" stroke="#a87b4a" stroke-width="3.4"/>
      <line x1="76" y1="78" x2="68" y2="58" stroke="#a87b4a" stroke-width="3.4"/>
      <line x1="60" y1="80" x2="60" y2="58" stroke="#96693c" stroke-width="3.4"/>
      <ellipse cx="60" cy="55" rx="26" ry="13" fill="#c9975f"/>
      <ellipse cx="60" cy="52" rx="26" ry="13" fill="#dfb684"/>
      <ellipse cx="55" cy="49" rx="14" ry="6" fill="#efd0a8" opacity=".7"/>`,
    piano: `
      <ellipse cx="60" cy="83" rx="54" ry="5" fill="${SHADOW}"/>
      <rect x="12" y="10" width="96" height="42" rx="6" fill="#8a5c33"/>
      <rect x="16" y="14" width="88" height="8" rx="3" fill="#b07f4e"/>
      <rect x="48" y="2" width="24" height="10" rx="3" fill="#6f4a28"/>
      <rect x="12" y="50" width="96" height="16" rx="4" fill="#f2e6d0"/>
      ${KEYS}
      <rect x="12" y="66" width="7" height="11" fill="#6f4a28"/>
      <rect x="101" y="66" width="7" height="11" fill="#6f4a28"/>
      <rect x="20" y="68" width="80" height="3" rx="1.5" fill="#c9a473"/>`,
    violin: `
      <ellipse cx="60" cy="85" rx="26" ry="4" fill="${SHADOW}"/>
      <ellipse cx="60" cy="62" rx="21" ry="22" fill="#c8863f"/>
      <ellipse cx="60" cy="34" rx="15" ry="16" fill="#cb8a43"/>
      <path d="M45 50 Q60 43 75 50" stroke="#a86c2e" stroke-width="3.4" fill="none"/>
      <line x1="60" y1="14" x2="60" y2="78" stroke="#5e3d1c" stroke-width="1.5"/>
      <rect x="56" y="4" width="8" height="22" rx="3" fill="#8a5a2a"/>
      <circle cx="60" cy="4" r="5" fill="#8a5a2a"/>
      <path d="M60 14 L60 78" stroke="#e8dcc4" stroke-width=".8"/>
      <line x1="92" y1="20" x2="74" y2="82" stroke="#e8dcc4" stroke-width="2.4" stroke-linecap="round"/>`,
    stand: `
      <ellipse cx="60" cy="84" rx="20" ry="4.5" fill="${SHADOW}"/>
      <path d="M34 80 L60 73 L86 80" stroke="#6d6a63" stroke-width="3.2" fill="none" stroke-linecap="round"/>
      <line x1="60" y1="74" x2="60" y2="44" stroke="#6d6a63" stroke-width="3.2"/>
      <path d="M34 16 L86 16 L80 46 L40 46 Z" fill="#f7efdd" stroke="#d9c9ac" stroke-width="2"/>
      <line x1="40" y1="24" x2="80" y2="24" stroke="#c3b294" stroke-width="1.2"/>
      <line x1="39" y1="31" x2="81" y2="31" stroke="#c3b294" stroke-width="1.2"/>
      <line x1="38" y1="38" x2="82" y2="38" stroke="#c3b294" stroke-width="1.2"/>`,
    audio: `
      <ellipse cx="60" cy="78" rx="46" ry="6" fill="${SHADOW}"/>
      <rect x="16" y="28" width="88" height="44" rx="7" fill="#c9a06a"/>
      <rect x="16" y="28" width="88" height="10" rx="5" fill="#dcb887"/>
      <circle cx="40" cy="53" r="12" fill="#8d6a44"/>
      <circle cx="40" cy="53" r="5" fill="#6d4f2f"/>
      <circle cx="68" cy="53" r="8" fill="#8d6a44"/>
      <circle cx="68" cy="53" r="3" fill="#6d4f2f"/>
      <rect x="84" y="45" width="13" height="4" rx="2" fill="#7a5a3a"/>
      <rect x="84" y="55" width="13" height="4" rx="2" fill="#7a5a3a"/>
      <rect x="18" y="68" width="4" height="6" fill="#8f6639"/>
      <rect x="98" y="68" width="4" height="6" fill="#8f6639"/>`,
    coffee: `
      <ellipse cx="60" cy="80" rx="34" ry="6" fill="${SHADOW}"/>
      <rect x="26" y="14" width="68" height="48" rx="8" fill="#cfd4d0"/>
      <rect x="26" y="14" width="68" height="10" rx="5" fill="#e3e7e3"/>
      <rect x="34" y="42" width="20" height="15" rx="3" fill="#5c5a53"/>
      <rect x="56" y="57" width="15" height="11" rx="3" fill="#f6f1e5"/>
      <path d="M71 60 q5 2 0 5" stroke="#e3ddcd" stroke-width="2" fill="none"/>
      <rect x="26" y="66" width="68" height="8" rx="3" fill="#b9beb9"/>
      <circle cx="80" cy="27" r="4.5" fill="#8d918c"/>
      <rect x="34" y="24" width="16" height="3" rx="1.5" fill="#a8ada8"/>`,
    sofa: `
      <ellipse cx="60" cy="80" rx="57" ry="6" fill="${SHADOW}"/>
      <rect x="8" y="26" width="104" height="32" rx="13" fill="#dfd2b8" stroke="#c9b795" stroke-width="1.2"/>
      <rect x="2" y="38" width="16" height="30" rx="8" fill="#d3c3a5"/>
      <rect x="102" y="38" width="16" height="30" rx="8" fill="#d3c3a5"/>
      <rect x="17" y="42" width="39" height="26" rx="9" fill="#f3ead8"/>
      <rect x="64" y="42" width="39" height="26" rx="9" fill="#efe5d1"/>
      <rect x="21" y="45" width="31" height="5" rx="2.5" fill="#fdf8ec" opacity=".8"/>
      <rect x="68" y="45" width="31" height="5" rx="2.5" fill="#fdf8ec" opacity=".8"/>`,
    table: `
      <ellipse cx="60" cy="84" rx="52" ry="5" fill="${SHADOW}"/>
      <rect x="8" y="32" width="104" height="36" rx="17" fill="#b98a55"/>
      <rect x="8" y="26" width="104" height="36" rx="17" fill="#d6a970"/>
      <rect x="15" y="30" width="90" height="7" rx="3.5" fill="#e8c69a" opacity=".85"/>
      <ellipse cx="60" cy="45" rx="10" ry="7" fill="#7ca86b"/>
      <ellipse cx="57" cy="42" rx="5" ry="4" fill="#96c07f"/>`,
    board: `
      <ellipse cx="60" cy="80" rx="50" ry="5" fill="${SHADOW}"/>
      <rect x="8" y="8" width="104" height="62" rx="6" fill="#8a5c33"/>
      <rect x="14" y="14" width="92" height="50" rx="3" fill="#3d6a52"/>
      <path d="M22 56 L36 45 L48 51 L62 33 L78 41 L96 25" stroke="#f7f3d9" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M90 22 L97 24 L96 31" stroke="#f7f3d9" stroke-width="2.2" fill="none" stroke-linecap="round"/>
      <rect x="14" y="64" width="92" height="5" rx="2" fill="#a97b4a"/>`,
    plant: `
      <ellipse cx="60" cy="80" rx="20" ry="4.5" fill="${SHADOW}"/>
      <path d="M47 58 h26 l-4 20 h-18 z" fill="#b9784f"/>
      <path d="M47 58 h26 l-1.4 4.5 h-23 z" fill="#cf8d61"/>
      <ellipse cx="51" cy="41" rx="16" ry="15" fill="#7ea767"/>
      <ellipse cx="70" cy="46" rx="13" ry="12" fill="#6b9455"/>
      <ellipse cx="60" cy="29" rx="12.5" ry="12" fill="#8fbb72"/>`,
    shelf: `
      <ellipse cx="60" cy="81" rx="34" ry="5" fill="${SHADOW}"/>
      <rect x="24" y="6" width="72" height="70" rx="4" fill="#9a6c3f"/>
      <rect x="29" y="11" width="62" height="17" fill="#6f4a28"/>
      <rect x="29" y="32" width="62" height="17" fill="#6f4a28"/>
      <rect x="29" y="53" width="62" height="17" fill="#6f4a28"/>
      ${BOOKS(11)}
      ${BOOKS(32)}
      ${BOOKS(53)}
      <rect x="26" y="74" width="4" height="6" fill="#7a5228"/>
      <rect x="90" y="74" width="4" height="6" fill="#7a5228"/>`,
    lamp: `
      <ellipse cx="60" cy="82" rx="18" ry="4" fill="${SHADOW}"/>
      <ellipse cx="60" cy="80" rx="11" ry="3" fill="#a4906f"/>
      <line x1="60" y1="78" x2="60" y2="34" stroke="#8b7a63" stroke-width="3.2"/>
      <path d="M40 34 h40 l-8 -20 h-24 z" fill="#f4e6c9"/>
      <ellipse cx="60" cy="33" rx="20" ry="4.5" fill="#fff4d6"/>
      <ellipse cx="60" cy="33" rx="13" ry="3" fill="#fffbe9"/>`,
    glass: `
      <rect x="10" y="8" width="100" height="66" rx="4" fill="#c3e2de" opacity=".34" stroke="#b8913f" stroke-width="3"/>
      <rect x="10" y="8" width="100" height="7" fill="#c9a25b" opacity=".5"/>
      <line x1="18" y1="18" x2="102" y2="18" stroke="#ffffff" stroke-width="2" opacity=".55"/>
      <line x1="60" y1="10" x2="60" y2="72" stroke="#b8913f" stroke-width="2" opacity=".6"/>
      <rect x="100" y="8" width="4" height="66" fill="#b8913f" opacity=".65"/>
      <rect x="52" y="38" width="4" height="16" rx="2" fill="#c9a25b"/>`,
    rug: `
      <rect x="6" y="20" width="108" height="52" rx="14" fill="#cfb489"/>
      <rect x="14" y="27" width="92" height="38" rx="10" fill="none" stroke="#b99b6f" stroke-width="2"/>`,
    beanbag: `
      <ellipse cx="60" cy="78" rx="30" ry="6" fill="${SHADOW}"/>
      <ellipse cx="60" cy="56" rx="32" ry="25" fill="#dfc064"/>
      <ellipse cx="60" cy="49" rx="27" ry="18" fill="#edd27f"/>
      <path d="M48 39 q12 -6 24 0" stroke="#d8b955" stroke-width="2" fill="none"/>`,
  };

  const KINDS = {
    desk_dual: { label: '듀얼모니터 책상', w: 12.5, vb: '6 4 108 79' },
    desk_single: { label: '모니터 책상', w: 10.5, vb: '8 4 104 79' },
    chair: { label: '사무의자', w: 5, vb: '30 16 60 68' },
    stool: { label: '스툴(등받이 없음)', w: 4, vb: '36 44 48 40' },
    piano: { label: '업라이트 피아노', w: 12.5, vb: '8 0 104 81' },
    violin: { label: '바이올린', w: 3.6, vb: '36 0 60 89' },
    stand: { label: '보면대', w: 4.8, vb: '28 12 64 74' },
    audio: { label: '레트로 오디오', w: 5.6, vb: '10 26 100 56' },
    coffee: { label: '커피머신', w: 5.2, vb: '20 12 80 72' },
    sofa: { label: '소파', w: 12, vb: '0 24 120 59' },
    table: { label: '회의 테이블', w: 14.5, vb: '4 24 112 63' },
    board: { label: '칠판', w: 12, vb: '6 6 108 68' },
    plant: { label: '화분', w: 4.4, vb: '28 24 64 58' },
    shelf: { label: '책장', w: 7, vb: '20 4 80 81' },
    lamp: { label: '스탠드', w: 4.4, vb: '30 10 60 74' },
    glass: { label: '유리 파티션', w: 16, vb: '6 4 108 72' },
    rug: { label: '러그', w: 18, vb: '6 20 108 54', z: -8 },
    beanbag: { label: '빈백', w: 5.4, vb: '24 28 72 54' },
  };
  const KIND_KEYS = Object.keys(KINDS);

  /* ---------- 기본 배치 ---------- */
  const DEFAULT_LAYOUT = [
    /* 소장실 (유리벽 안) */
    { kind: 'desk_dual', x: 62, y: 24, rot: 0, room: 'command' },
    { kind: 'chair', x: 62, y: 31, rot: 180, room: 'command' },
    { kind: 'plant', x: 69, y: 18, rot: 0, room: 'command' },
    { kind: 'audio', x: 66, y: 30, rot: 0, room: 'command' },
    { kind: 'shelf', x: 53, y: 22, rot: 0, room: 'command' },
    /* 대회의실 */
    { kind: 'rug', x: 33, y: 38, rot: 0, room: 'meeting' },
    { kind: 'table', x: 33, y: 38, rot: 0, room: 'meeting' },
    { kind: 'chair', x: 25.5, y: 34, rot: 90, room: 'meeting' },
    { kind: 'chair', x: 40.5, y: 34, rot: 270, room: 'meeting' },
    { kind: 'chair', x: 25.5, y: 42, rot: 90, room: 'meeting' },
    { kind: 'chair', x: 40.5, y: 42, rot: 270, room: 'meeting' },
    { kind: 'chair', x: 33, y: 31.5, rot: 180, room: 'meeting' },
    { kind: 'chair', x: 33, y: 44.5, rot: 0, room: 'meeting' },
    { kind: 'shelf', x: 44, y: 40, rot: 0, room: 'meeting' },
    { kind: 'plant', x: 43, y: 32, rot: 0, room: 'meeting' },
    { kind: 'plant', x: 22, y: 46, rot: 0, room: 'meeting' },
    /* 투자연구소 */
    { kind: 'rug', x: 25, y: 57, rot: 0, room: 'invest' },
    { kind: 'board', x: 16, y: 53, rot: 0, room: 'invest' },
    { kind: 'desk_dual', x: 31, y: 55, rot: 0, room: 'invest' },
    { kind: 'chair', x: 31, y: 61, rot: 180, room: 'invest' },
    { kind: 'desk_single', x: 24, y: 63, rot: 0, room: 'invest' },
    { kind: 'chair', x: 24, y: 69, rot: 180, room: 'invest' },
    { kind: 'shelf', x: 39, y: 47, rot: 0, room: 'invest' },
    { kind: 'plant', x: 14, y: 64, rot: 0, room: 'invest' },
    /* 음악교재연구방 */
    { kind: 'rug', x: 28, y: 78, rot: 0, room: 'music' },
    { kind: 'piano', x: 14, y: 77, rot: 0, room: 'music' },
    { kind: 'stool', x: 19, y: 84, rot: 0, room: 'music' },
    { kind: 'violin', x: 22, y: 85, rot: 0, room: 'music' },
    { kind: 'stand', x: 26, y: 83, rot: 0, room: 'music' },
    { kind: 'desk_dual', x: 32, y: 72, rot: 0, room: 'music' },
    { kind: 'chair', x: 33, y: 78, rot: 180, room: 'music' },
    { kind: 'desk_dual', x: 43, y: 80, rot: 0, room: 'music' },
    { kind: 'chair', x: 44, y: 86, rot: 180, room: 'music' },
    /* 연구소 */
    { kind: 'rug', x: 57, y: 50, rot: 0, room: 'work' },
    { kind: 'desk_dual', x: 51, y: 47, rot: 0, room: 'work' },
    { kind: 'chair', x: 51, y: 53.5, rot: 180, room: 'work' },
    { kind: 'desk_dual', x: 62, y: 55, rot: 0, room: 'work' },
    { kind: 'chair', x: 62, y: 61.5, rot: 180, room: 'work' },
    { kind: 'shelf', x: 71, y: 45, rot: 0, room: 'work' },
    { kind: 'desk_single', x: 58, y: 40, rot: 0, room: 'work' },
    { kind: 'chair', x: 58, y: 46, rot: 180, room: 'work' },
    { kind: 'plant', x: 43, y: 60, rot: 0, room: 'work' },
    /* 라운지 */
    { kind: 'rug', x: 85, y: 64, rot: 0, room: 'lounge' },
    { kind: 'sofa', x: 86, y: 56, rot: 0, room: 'lounge' },
    { kind: 'coffee', x: 74, y: 60, rot: 0, room: 'lounge' },
    { kind: 'stool', x: 82, y: 64, rot: 0, room: 'lounge' },
    { kind: 'beanbag', x: 79, y: 69, rot: 0, room: 'lounge' },
    { kind: 'beanbag', x: 89, y: 68, rot: 0, room: 'lounge' },
    { kind: 'plant', x: 92, y: 49, rot: 0, room: 'lounge' },
    { kind: 'shelf', x: 76, y: 70, rot: 0, room: 'lounge' },
    { kind: 'lamp', x: 70, y: 52, rot: 0, room: 'lounge' },
    /* 창가 */
    { kind: 'plant', x: 86, y: 30, rot: 0, room: 'lounge' },
  ];

  /* ---------- DOM ---------- */
  const mapEl = document.getElementById('map');
  if (!mapEl) return;
  let layer = document.getElementById('objLayer');
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'objLayer';
    layer.className = 'obj-layer';
    mapEl.insertBefore(layer, mapEl.firstChild);
  }
  const toggleBtn = document.getElementById('editToggle');
  const bar = document.getElementById('editBar');
  const selName = document.getElementById('editSelName');
  const kindSel = document.getElementById('kindSelect');
  const palette = document.getElementById('editPalette');
  const savedChip = document.getElementById('layoutSaved');
  const toastEl = document.getElementById('toast');

  /* ---------- 상태 ---------- */
  let objects = [];
  let editing = false;
  let selectedId = null;
  let drag = null;
  let saveTimer = null;
  let toastTimer = null;

  const svgOf = (kind) => {
    const body = ART[kind] || ART.chair;
    return `<svg viewBox="${KINDS[kind].vb || '0 0 120 90'}" aria-hidden="true">${body}</svg>`;
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const roomKeyByName = (name) => {
    const hit = Object.entries(ROOM_INFO).find(([, v]) => v.name === name);
    return hit ? hit[0] : null;
  };

  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2400);
  }

  function nearestRoom(x, y) {
    let best = 'work';
    let bestD = Infinity;
    Object.entries(ROOM_INFO).forEach(([key, r]) => {
      const d = (r.x - x) ** 2 + ((r.y - y) * 1.25) ** 2;
      if (d < bestD) { bestD = d; best = key; }
    });
    return best;
  }

  function makeDefault() {
    return DEFAULT_LAYOUT.map((o, i) => ({ id: 'o' + (i + 1), ...o }));
  }

  function load() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(LAYOUT_KEY) || 'null'); } catch {}
    const list = saved && Array.isArray(saved.objects) ? saved.objects : null;
    if (!list || !list.length) {
      objects = makeDefault();
      paintSaved(false);
      return;
    }
    objects = list.filter((o) => o && KINDS[o.kind] && Number.isFinite(+o.x) && Number.isFinite(+o.y))
      .map((o, i) => ({
        id: o.id || 'o' + (i + 1),
        kind: o.kind,
        x: clamp(+o.x, 1, 99),
        y: clamp(+o.y, 1, 99),
        rot: [0, 90, 180, 270].includes(+o.rot) ? +o.rot : 0,
        room: ROOM_INFO[o.room] ? o.room : nearestRoom(+o.x, +o.y),
      }));
    if (!objects.length) objects = makeDefault();
    paintSaved(true, saved && saved.savedAt);
  }

  function save(silent) {
    try {
      localStorage.setItem(LAYOUT_KEY, JSON.stringify({
        v: 1, savedAt: new Date().toISOString(), objects,
      }));
      paintSaved(true);
      if (!silent) toast('배치를 저장했어요');
    } catch (e) {
      toast('저장하지 못했어요 — 브라우저 저장 공간을 확인해 주세요');
    }
  }

  function autoSave() {
    clearTimeout(saveTimer);
    if (savedChip) savedChip.textContent = '저장 중…';
    saveTimer = setTimeout(() => save(true), 350);
  }

  function paintSaved(isSaved, at) {
    if (!savedChip) return;
    if (!isSaved) { savedChip.textContent = '기본 배치'; return; }
    const d = at ? new Date(at) : new Date();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    savedChip.textContent = `저장됨 ${hh}:${mm}`;
  }

  /* ---------- 렌더 ---------- */
  function render() {
    layer.innerHTML = objects.map((o) => `
      <div class="map-obj${o.id === selectedId ? ' is-selected' : ''}" data-id="${o.id}"
           data-kind="${o.kind}"
           style="left:${o.x}%;top:${o.y}%;--w:${KINDS[o.kind].w}%;--rot:${o.rot}deg;z-index:${Math.round((o.y + (KINDS[o.kind].z || 0)) * 10)}">
        ${svgOf(o.kind)}
      </div>`).join('');
    syncInspector();
    labelize();
    paintSaved(!!safeSavedAt());
  }

  /* 편집 중에는 각 물품을 키보드·보조기기에서도 고를 수 있게 노출합니다 */
  function labelize() {
    layer.querySelectorAll('.map-obj').forEach((el) => {
      const obj = objects.find((o) => o.id === el.dataset.id);
      if (!obj) return;
      if (editing) {
        el.setAttribute('role', 'button');
        el.setAttribute('tabindex', '0');
        el.setAttribute('aria-label', `${KINDS[obj.kind].label} · ${ROOM_INFO[obj.room].name} — 끌어서 옮기기`);
      } else {
        el.removeAttribute('role');
        el.removeAttribute('tabindex');
        el.removeAttribute('aria-label');
      }
    });
  }

  function safeSavedAt() {
    try { const s = JSON.parse(localStorage.getItem(LAYOUT_KEY) || 'null'); return s && s.savedAt; } catch { return null; }
  }

  function elOf(id) { return layer.querySelector(`.map-obj[data-id="${id}"]`); }

  function syncInspector() {
    if (!selName) return;
    const obj = objects.find((o) => o.id === selectedId);
    const has = !!obj;
    selName.innerHTML = has
      ? `<span class="dot"></span>${KINDS[obj.kind].label} · ${ROOM_INFO[obj.room].icon} ${ROOM_INFO[obj.room].name}`
      : '<span class="dot"></span>물품을 눌러 고르세요';
    if (kindSel) {
      kindSel.value = has ? obj.kind : '';
      kindSel.disabled = !has;
    }
    bar && bar.querySelectorAll('[data-act]').forEach((b) => {
      const act = b.dataset.act;
      if (act === 'rotate' || act === 'delete') b.disabled = !has;
    });
  }

  function select(id) {
    selectedId = id;
    layer.querySelectorAll('.map-obj').forEach((el) => {
      el.classList.toggle('is-selected', el.dataset.id === id);
    });
    syncInspector();
  }

  /* ---------- 편집 동작 ---------- */
  function rotateSelected() {
    const obj = objects.find((o) => o.id === selectedId);
    if (!obj) return;
    obj.rot = (obj.rot + 90) % 360;
    const el = elOf(obj.id);
    if (el) el.style.setProperty('--rot', obj.rot + 'deg');
    syncInspector();
    autoSave();
  }

  function kindChanged(kind) {
    const obj = objects.find((o) => o.id === selectedId);
    if (!obj || !KINDS[kind] || obj.kind === kind) return;
    obj.kind = kind;
    render();
    autoSave();
    refreshRoomItems();
  }

  function deleteSelected() {
    const obj = objects.find((o) => o.id === selectedId);
    if (!obj) return;
    objects = objects.filter((o) => o.id !== obj.id);
    selectedId = null;
    render();
    autoSave();
    refreshRoomItems();
  }

  function addKind(kind) {
    if (!KINDS[kind]) return;
    const id = 'n' + Date.now().toString(36);
    const x = clamp(ROOM_INFO.work.x + (Math.random() * 8 - 4), 6, 94);
    const y = clamp(ROOM_INFO.work.y + (Math.random() * 6 - 3), 6, 94);
    objects.push({ id, kind, x, y, rot: 0, room: nearestRoom(x, y) });
    selectedId = id;
    render();
    const el = elOf(id);
    if (el) el.classList.add('is-selected');
    autoSave();
    refreshRoomItems();
    toast(`${KINDS[kind].label}을(를) 놓았어요 — 끌어서 옮기세요`);
  }

  function resetLayout() {
    if (!window.confirm('기본 배치로 되돌릴까요? 지금 배치는 사라집니다.')) return;
    objects = makeDefault();
    selectedId = null;
    render();
    save(true);
    refreshRoomItems();
    toast('기본 배치로 되돌렸어요');
  }

  /* ---------- 드래그 ---------- */
  function onDown(e) {
    if (!editing) return;
    const el = e.target.closest('.map-obj');
    if (!el) { select(null); return; }
    const obj = objects.find((o) => o.id === el.dataset.id);
    if (!obj) return;
    e.preventDefault();
    e.stopPropagation();
    select(obj.id);
    const rect = mapEl.getBoundingClientRect();
    drag = { id: obj.id, sx: e.clientX, sy: e.clientY, ox: obj.x, oy: obj.y, w: rect.width, h: rect.height, moved: false };
    el.classList.add('is-drag');
    el.style.zIndex = 9999;
  }

  function onMove(e) {
    if (!drag) return;
    e.preventDefault();
    const dx = ((e.clientX - drag.sx) / drag.w) * 100;
    const dy = ((e.clientY - drag.sy) / drag.h) * 100;
    if (Math.abs(dx) > 0.2 || Math.abs(dy) > 0.2) drag.moved = true;
    const obj = objects.find((o) => o.id === drag.id);
    if (!obj) return;
    obj.x = clamp(drag.ox + dx, 2, 98);
    obj.y = clamp(drag.oy + dy, 2, 98);
    const el = elOf(obj.id);
    if (el) {
      el.style.left = obj.x + '%';
      el.style.top = obj.y + '%';
    }
  }

  function onUp() {
    if (!drag) return;
    const d = drag;
    drag = null;
    const obj = objects.find((o) => o.id === d.id);
    const el = obj && elOf(obj.id);
    if (el) {
      el.classList.remove('is-drag');
      el.style.zIndex = Math.round((obj.y + (KINDS[obj.kind].z || 0)) * 10);
    }
    if (obj && d.moved) {
      const room = nearestRoom(obj.x, obj.y);
      if (room !== obj.room) { obj.room = room; refreshRoomItems(); }
      syncInspector();
      autoSave();
    }
  }

  /* ---------- 편집 모드 켜기/끄기 ---------- */
  function setEditing(on) {
    editing = on;
    mapEl.classList.toggle('editing', on);
    if (bar) bar.hidden = !on;
    labelize();
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-pressed', String(on));
      toggleBtn.textContent = on ? '✓ 편집 끝내기' : '🛠️ 배치 편집';
      toggleBtn.classList.toggle('on', on);
    }
    if (!on) {
      select(null);
      save(true);
    } else {
      toast('배치 편집 — 물품을 끌어 옮기고 눌러서 종류·방향을 바꿔요');
    }
  }

  /* ---------- 방 모달: 이 방의 물품 ---------- */
  function roomItemsHTML(key) {
    const list = objects.filter((o) => o.room === key);
    if (!list.length) {
      return `<div class="room-items" data-room-items="${key}">
        <h4>🪑 이 방의 물품</h4>
        <p class="room-items-empty">아직 놓인 물품이 없어요. 오피스 맵에서 <b>🛠️ 배치 편집</b>으로 추가할 수 있어요.</p>
      </div>`;
    }
    const chips = list.map((o) => `<li>${svgOf(o.kind)}${KINDS[o.kind].label}</li>`).join('');
    return `<div class="room-items" data-room-items="${key}">
      <h4>🪑 이 방의 물품 <span class="muted small">${list.length}개</span></h4>
      <ul>${chips}</ul>
    </div>`;
  }

  function attachRoomItems() {
    const body = document.getElementById('roomBody');
    if (!body) return;
    const title = body.querySelector('#roomTitle');
    if (!title) return;
    const key = roomKeyByName(title.textContent.trim());
    if (!key) return;
    const existing = body.querySelector('[data-room-items]');
    if (existing && existing.dataset.roomItems === key) return;
    if (existing) existing.remove();
    body.insertAdjacentHTML('beforeend', roomItemsHTML(key));
  }

  function refreshRoomItems() {
    const body = document.getElementById('roomBody');
    const modal = document.getElementById('roomModal');
    if (!body || !modal || modal.hidden) return;
    const existing = body.querySelector('[data-room-items]');
    if (existing) existing.remove();
    attachRoomItems();
  }

  /* ---------- 보기 모드에서 방 핀 클릭은 그대로 ---------- */
  mapEl.addEventListener('click', (e) => {
    if (!editing) return;
    if (e.target.closest('.pin') || e.target.closest('.map-obj')) {
      e.stopPropagation();
      e.preventDefault();
    }
  }, true);

  /* ---------- 이벤트 ---------- */
  function bind() {
    mapEl.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);

    if (toggleBtn) toggleBtn.addEventListener('click', () => setEditing(!editing));
    if (bar) {
      bar.addEventListener('click', (e) => {
        const b = e.target.closest('[data-act]');
        if (!b) return;
        const act = b.dataset.act;
        if (act === 'rotate') rotateSelected();
        else if (act === 'delete') deleteSelected();
        else if (act === 'reset') resetLayout();
        else if (act === 'save') save(false);
        else if (act === 'done') setEditing(false);
      });
    }
    if (kindSel) {
      kindSel.addEventListener('change', () => kindChanged(kindSel.value));
    }
    if (palette) {
      palette.addEventListener('click', (e) => {
        const b = e.target.closest('[data-add-kind]');
        if (b) addKind(b.dataset.addKind);
      });
    }

    document.addEventListener('keydown', (e) => {
      if (!editing || !selectedId) return;
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
      const obj = objects.find((o) => o.id === selectedId);
      if (!obj) return;
      const step = e.shiftKey ? 3 : 0.8;
      let used = true;
      if (e.key === 'Delete' || e.key === 'Backspace') deleteSelected();
      else if (e.key === 'ArrowLeft') obj.x = clamp(obj.x - step, 2, 98);
      else if (e.key === 'ArrowRight') obj.x = clamp(obj.x + step, 2, 98);
      else if (e.key === 'ArrowUp') obj.y = clamp(obj.y - step, 2, 98);
      else if (e.key === 'ArrowDown') obj.y = clamp(obj.y + step, 2, 98);
      else if (e.key === 'r' || e.key === 'R') rotateSelected();
      else used = false;
      if (!used) return;
      e.preventDefault();
      const el = elOf(obj.id);
      if (el) { el.style.left = obj.x + '%'; el.style.top = obj.y + '%'; }
      autoSave();
    });

    const body = document.getElementById('roomBody');
    if (body && window.MutationObserver) {
      new MutationObserver(() => {
        if (!body.querySelector('[data-room-items]')) attachRoomItems();
      }).observe(body, { childList: true });
    }
  }

  /* ---------- 시작 ---------- */
  function fillControls() {
    if (kindSel) {
      kindSel.innerHTML = '<option value="">— 고른 물품 없음 —</option>' +
        KIND_KEYS.map((k) => `<option value="${k}">${KINDS[k].label}</option>`).join('');
    }
    if (palette) {
      palette.innerHTML = KIND_KEYS.map((k) => `
        <button class="pal-item" type="button" data-add-kind="${k}" title="${KINDS[k].label} 추가">
          ${svgOf(k)}<span>${KINDS[k].label}</span>
        </button>`).join('');
    }
  }

  function init() {
    fillControls();
    load();
    render();
    bind();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
