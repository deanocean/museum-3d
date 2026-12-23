import { useEffect, useState } from 'react';
import { ambience } from '../audio/ambience';
import { getPainting } from '../content/paintings';
import { getRoom } from '../content/rooms';
import { SITE } from '../content/site';
import { useMuseum, type LookMode, type Quality } from '../state/store';
import { FocusDim, InfoCard } from './InfoCard';
import { TouchControls } from './TouchControls';

/** Everything drawn over the 3D view. */
export function Overlay() {
  const started = useMuseum((s) => s.started);
  const walking = useMuseum((s) => s.walking);
  const focused = useMuseum((s) => s.focusedPaintingId);
  const resuming = useMuseum((s) => s.resuming);
  const veil = useMuseum((s) => s.veil);
  const veilTint = useMuseum((s) => s.veilTint);
  const loadNotice = useMuseum((s) => s.loadNotice);
  const prepared = useMuseum((s) => s.prepared);
  const shotAt = useMuseum((s) => s.shotAt);
  const touch = useMuseum((s) => s.lookMode === 'touch');

  return (
    <div className={touch ? 'overlay touch' : 'overlay'}>
      <div
        className={veil ? 'world-veil on' : 'world-veil'}
        style={veilTint ? { background: veilBackground(veilTint) } : undefined}
      />
      <div id="screen-dim" className="screen-dim" />
      {!started && <StartScreen />}
      {started && prepared && !walking && !focused && (resuming ? <ResumeHint /> : <PauseScreen />)}
      {started && prepared && walking && !focused && <WalkingHud />}
      {touch && started && prepared && walking && !focused && <TouchControls />}
      {started && prepared && <RoomToast />}
      {started && prepared && !focused && <RoomCorner />}
      {started && <LoadingScreen />}
      {shotAt > 0 && <ShotToast key={shotAt} />}
      {focused && <FocusDim />}
      {started && <SoundToggle />}
      {started && prepared && loadNotice && <div className="load-notice">{loadNotice}</div>}
      {focused && <InfoCard paintingId={focused} />}
    </div>
  );
}

/**
 * The fade's colour when a gallery's threshold veil is not the starry dark. A pale veil (cloud,
 * mist) fades to its own haze, lifted toward white; a dark one (the theatre's warm black) fades
 * to its own colour as it is: lifted toward white it read as a grey ring around a black hole.
 */
function veilBackground(tint: string) {
  const n = parseInt(tint.slice(1), 16);
  const luma = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  if (luma < 0.25) return tint;
  return `radial-gradient(ellipse at center, color-mix(in srgb, ${tint} 72%, #dcdcd0), color-mix(in srgb, ${tint} 85%, #c8c8bc))`;
}

/** Over everything after Start, until the galleries are built and drawn once; then it fades away. */
function LoadingScreen() {
  const prepared = useMuseum((s) => s.prepared);
  const progress = useMuseum((s) => s.prepareProgress);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!prepared) return;
    const t = setTimeout(() => setGone(true), 1200);
    return () => clearTimeout(t);
  }, [prepared]);
  if (gone) return null;
  return (
    <div className={`screen loading ${prepared ? 'done' : ''}`} role="status">
      <div className="loading-inner">
        <p className="loading-text">正在佈置展廳⋯</p>
        <div className="loading-bar">
          <span style={{ transform: `scaleX(${Math.max(0.04, progress)})` }} />
        </div>
      </div>
    </div>
  );
}

/** A quiet line after a screenshot was taken (P). */
function ShotToast() {
  const ok = useMuseum((s) => s.shotOk);
  const [on, setOn] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setOn(false), 1800);
    return () => clearTimeout(t);
  }, []);
  return <div className={`shot-toast ${on ? 'show' : ''}`}>{ok ? '截圖已複製到剪貼簿' : '無法寫入剪貼簿，請按 Esc 後用系統截圖'}</div>;
}

const requestLook = () => window.dispatchEvent(new Event('museum:request-look'));

const CONTROLS: [string, string][] = [
  ['W A S D', '走動'],
  ['滑鼠', '環顧四周'],
  ['Shift', '加快腳步'],
  ['E 或點擊', '細看畫作'],
  ['Esc', '暫停／返回'],
  ['P', '截圖到剪貼簿'],
];

const TOUCH_CONTROLS: [string, string][] = [
  ['左下拇指', '走動，推到底加快'],
  ['右側滑動', '環顧四周'],
  ['點畫作', '細看畫作'],
  ['雙指開合', '放大畫作'],
];

function Controls({ lookMode }: { lookMode: LookMode }) {
  const rows =
    lookMode === 'touch'
      ? TOUCH_CONTROLS
      : lookMode === 'drag'
        ? CONTROLS.map(([k, v]): [string, string] => (k === '滑鼠' ? ['按住拖曳', v] : [k, v]))
        : CONTROLS;
  return (
    <dl className="controls">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function QualityPicker() {
  const quality = useMuseum((s) => s.quality);
  const setQuality = useMuseum((s) => s.setQuality);
  const options: [Quality, string][] = [
    ['high', '高畫質'],
    ['medium', '流暢優先'],
  ];
  return (
    <div className="quality" role="radiogroup" aria-label="畫質">
      {options.map(([q, label]) => (
        <button key={q} role="radio" aria-checked={quality === q} className={quality === q ? 'on' : ''} onClick={() => setQuality(q)}>
          {label}
        </button>
      ))}
    </div>
  );
}

/** The assets whose licence (CC BY 4.0) asks to be named where visitors can see it. */
function Credits() {
  return (
    <p className="fine credits">
      神話聖殿的雕像：
      <a href="https://sketchfab.com/geoffreymarchal" target="_blank" rel="noreferrer">
        Geoffrey Marchal
      </a>{' '}
      掃描；天頂壁畫：
      <a href="https://commons.wikimedia.org/wiki/File:01_Loggia_di_Psyche_Villa_Farnesina_Complete.jpg" target="_blank" rel="noreferrer">
        NateBergin
      </a>{' '}
      攝影。皆為
      <a href="https://creativecommons.org/licenses/by/4.0/deed.zh-hant" target="_blank" rel="noreferrer">
        CC BY 4.0
      </a>
      ，經減面、裁切與重新上材質。
    </p>
  );
}

function StartScreen() {
  const start = useMuseum((s) => s.start);
  const lookMode = useMuseum((s) => s.lookMode);
  const enter = () => {
    ambience.start();
    // Phones: take the whole screen where the browser allows it (Android; an iPhone keeps its bars).
    if (lookMode === 'touch') document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
    start();
    requestLook();
  };
  return (
    <div className="screen start">
      <div className="panel">
        <p className="eyebrow">線上展館</p>
        <h1>{SITE.name}</h1>
        <p className="tagline">{SITE.tagline}</p>
        <p className="lede">
          從灑滿天光的圓形大廳出發，走進第一間陳列室「夜之廳」：在星空穹頂與一池靜水之間，與梵谷、惠斯勒、弗里德里希筆下的夜晚相遇。
        </p>
        <Controls lookMode={lookMode === 'touch' ? 'touch' : 'lock'} />
        <div className="actions">
          <button className="primary" onClick={enter} autoFocus>
            進入美術館
          </button>
          <QualityPicker />
        </div>
        <p className="fine">{lookMode === 'touch' ? '建議橫向持握手機，並開啟聲音。' : '建議使用桌上型電腦或筆電，並開啟聲音。'}</p>
        <Credits />
      </div>
    </div>
  );
}

/** After a close view: the room stays in sight, with one quiet line instead of a pause panel. */
function ResumeHint() {
  return (
    <div className="resume-hint" role="status">
      點一下畫面，繼續參觀
    </div>
  );
}

function PauseScreen() {
  const lookMode = useMuseum((s) => s.lookMode);
  return (
    <div className="screen pause" onClick={requestLook}>
      <div className="panel small" onClick={(e) => e.stopPropagation()}>
        <h2>已暫停</h2>
        <Controls lookMode={lookMode} />
        <div className="actions">
          <button className="primary" onClick={requestLook}>
            繼續參觀
          </button>
          <QualityPicker />
        </div>
        <Credits />
      </div>
    </div>
  );
}

function WalkingHud() {
  const nearbyId = useMuseum((s) => s.nearbyPaintingId);
  const lookMode = useMuseum((s) => s.lookMode);
  const nearby = nearbyId ? getPainting(nearbyId) : null;
  return (
    <>
      {lookMode === 'lock' && <div className={`reticle ${nearby ? 'active' : ''}`} />}
      {/* On a phone the label itself is the button that opens the close view. */}
      <div
        className={`nearby ${nearby ? 'show' : ''} ${lookMode === 'touch' && nearby ? 'tappable' : ''}`}
        aria-live="polite"
        onClick={lookMode === 'touch' ? () => window.dispatchEvent(new Event('museum:focus-nearby')) : undefined}
      >
        {nearby && (
          <>
            <span className="nearby-title">{nearby.title.zh}</span>
            <span className="nearby-meta">
              {nearby.artist.zh}・{nearby.year}
            </span>
            <span className="nearby-hint">{lookMode === 'touch' ? '點這裡細看' : '按 E 或點擊細看'}</span>
          </>
        )}
      </div>
    </>
  );
}

/** Room name fades in for a few seconds whenever the visitor enters a room. */
function RoomToast() {
  const roomId = useMuseum((s) => s.currentRoomId);
  const [shown, setShown] = useState<string | null>(null);
  // By name: two places under one name (the garden and its harbour) are announced once.
  const name = roomId ? getRoom(roomId).name.zh : null;
  useEffect(() => {
    if (!name) return;
    setShown(name);
    const t = setTimeout(() => setShown(null), 4200);
    return () => clearTimeout(t);
  }, [name]);
  const room = roomId ? getRoom(roomId) : null;
  return (
    <div className={`room-toast ${shown && room ? 'show' : ''}`}>
      {room && (
        <>
          <span className="room-name">{room.name.zh}</span>
          <span className="room-sub">{room.subtitle.zh}</span>
        </>
      )}
    </div>
  );
}

/** The current room's name, small and steady in the bottom-left corner. */
function RoomCorner() {
  const roomId = useMuseum((s) => s.placeRoomId ?? s.currentRoomId);
  if (!roomId) return null;
  const room = getRoom(roomId);
  return (
    <div className="room-corner">
      {room.name.zh}
      <span>{room.subtitle.zh}</span>
    </div>
  );
}

function SoundToggle() {
  const muted = useMuseum((s) => s.muted);
  const toggle = useMuseum((s) => s.toggleMuted);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.code === 'KeyM' && toggle();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);
  return (
    <button className="sound" onClick={toggle} aria-pressed={!muted} title="聲音（M）">
      {muted ? '聲音：關' : '聲音：開'}
    </button>
  );
}
