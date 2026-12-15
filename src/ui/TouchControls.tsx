import { useEffect, useRef } from 'react';
import { touchStick } from '../player/touchInput';
import { useMuseum } from '../state/store';

/** How far the knob travels from the centre of its ring, px (the push is 1 there). */
const REACH = 46;

/**
 * Phones and tablets, while walking: a stick for the left thumb and a pause
 * button. The stick rests faintly in the lower-left corner; a thumb set down
 * anywhere in the lower-left of the screen brings it there, so the visitor
 * need not find it by eye. Looking around is a swipe on the rest of the view
 * (player/PlayerController).
 */
export function TouchControls() {
  const setWalking = useMuseum((s) => s.setWalking);
  const ring = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const held = useRef<{ id: number; cx: number; cy: number } | null>(null);

  // Let go when hidden (a painting opened, the game paused), so the walk does not run on.
  useEffect(
    () => () => {
      touchStick.x = 0;
      touchStick.y = 0;
    },
    [],
  );

  const place = (cx: number | null, cy: number | null, kx = 0, ky = 0) => {
    const r = ring.current;
    const k = knob.current;
    if (!r || !k) return;
    if (cx === null || cy === null) {
      // Back to its resting place (set in CSS).
      r.style.left = '';
      r.style.top = '';
      r.classList.remove('held');
    } else {
      r.style.left = `${cx}px`;
      r.style.top = `${cy}px`;
      r.classList.add('held');
    }
    k.style.transform = `translate(${kx}px, ${ky}px)`;
  };

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (held.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    // Keep the whole ring on screen even for a thumb set down at the very edge.
    const cx = Math.max(REACH + 14, e.clientX);
    const cy = Math.min(window.innerHeight - REACH - 14, e.clientY);
    held.current = { id: e.pointerId, cx, cy };
    move(e.clientX, e.clientY);
  };
  const move = (x: number, y: number) => {
    const h = held.current!;
    let dx = x - h.cx;
    let dy = y - h.cy;
    const d = Math.hypot(dx, dy);
    if (d > REACH) {
      dx *= REACH / d;
      dy *= REACH / d;
    }
    touchStick.x = dx / REACH;
    touchStick.y = -dy / REACH;
    place(h.cx, h.cy, dx, dy);
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (held.current?.id === e.pointerId) move(e.clientX, e.clientY);
  };
  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (held.current?.id !== e.pointerId) return;
    held.current = null;
    touchStick.x = 0;
    touchStick.y = 0;
    place(null, null);
  };

  return (
    <>
      <div className="stick-zone" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <div className="stick" ref={ring}>
          <div className="stick-knob" ref={knob} />
        </div>
      </div>
      <button className="pause-button" aria-label="暫停" onClick={() => setWalking(false)}>
        <span />
        <span />
      </button>
    </>
  );
}
