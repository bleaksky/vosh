import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { hexOfHsv, hsvOf, onWheel, type Hsv } from './hsv';
import { newRun } from './inks';

// The color wheel, in the editor under its button: the hue around it,
// the strength from the middle out, and the brightness on a bar.

/** How far one press of an arrow key goes. */
const STEP = { hue: 4, share: 0.04 };

const clamp = (share: number) => Math.max(0, Math.min(1, share));

interface ColorWheelProps {
  hex: string;
  onHex: (hex: string, run: string) => void;
  /** The colors your prompt has already. */
  children?: ReactNode;
}

export function ColorWheel({ hex, onHex, children }: ColorWheelProps) {
  // Kept as you picked it: gray and black have no hue of their own to
  // come back to.
  const [picked, setPicked] = useState<Hsv>(() => hsvOf(hex));
  const at = hexOfHsv(picked) === hex ? picked : hsvOf(hex);
  const run = useRef('');
  const go = (next: Hsv) => {
    setPicked(next);
    onHex(hexOfHsv(next), run.current);
  };

  const slider = (
    to: (e: PointerEvent<HTMLDivElement>, box: DOMRect) => Hsv,
    press: (across: number, up: number) => Hsv,
  ) => ({
    tabIndex: 0,
    role: 'slider',
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const el = e.currentTarget;
      el.focus({ preventScroll: true });
      el.setPointerCapture(e.pointerId);
      run.current = newRun();
      go(to(e, el.getBoundingClientRect()));
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const el = e.currentTarget;
      if (el.hasPointerCapture(e.pointerId)) go(to(e, el.getBoundingClientRect()));
    },
    onKeyDown: (e: KeyboardEvent) => {
      const across = { ArrowRight: 1, ArrowLeft: -1 }[e.key] ?? 0;
      const up = { ArrowUp: 1, ArrowDown: -1 }[e.key] ?? 0;
      if (!across && !up) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) run.current = newRun();
      go(press(across, up));
    },
  });

  const turn = (at.h * Math.PI) / 180;
  return (
    <div className="pb-wheel">
      <div
        className="pb-disc"
        aria-label="Hue and strength"
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={Math.round(at.h)}
        aria-valuetext={hexOfHsv(at)}
        {...slider(
          (e, box) =>
            onWheel(
              ((e.clientX - box.left) / box.width) * 2 - 1,
              ((e.clientY - box.top) / box.height) * 2 - 1,
              at.v,
            ),
          (across, up) => ({
            ...at,
            h: (at.h + across * STEP.hue + 360) % 360,
            s: clamp(at.s + up * STEP.share),
          }),
        )}
      >
        <i className="pb-disc-dark" style={{ opacity: (1 - at.v) * 0.5 }} />
        <i
          className="pb-knob"
          style={{
            left: `${50 + 50 * at.s * Math.sin(turn)}%`,
            top: `${50 - 50 * at.s * Math.cos(turn)}%`,
            background: hexOfHsv(at),
          }}
        />
      </div>
      <div className="pb-wheel-side">
        <span>Brightness</span>
        <div
          className="pb-bright"
          aria-label="Brightness"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(at.v * 100)}
          style={{ background: `linear-gradient(90deg, #000, ${hexOfHsv({ ...at, v: 1 })})` }}
          {...slider(
            (e, box) => ({ ...at, v: clamp((e.clientX - box.left) / box.width) }),
            (across, up) => ({ ...at, v: clamp(at.v + (across || up) * STEP.share) }),
          )}
        >
          <i className="pb-knob" style={{ left: `${at.v * 100}%`, background: hexOfHsv(at) }} />
        </div>
        {children}
      </div>
    </div>
  );
}
