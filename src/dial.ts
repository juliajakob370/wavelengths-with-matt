import { BANDS } from './game.ts';

const CX = 200;
const CY = 200;
const R = 180;

const LEN = 156;

/** Dial value 0 (far left) to 100 (far right) -> a point at radius r. */
export function polar(value: number, r: number): { x: number; y: number } {
  const a = Math.PI * (1 - value / 100);
  return { x: CX + r * Math.cos(a), y: CY - r * Math.sin(a) };
}

function wedge(from: number, to: number, r: number): string {
  const a = polar(from, r);
  const b = polar(to, r);
  return `M${CX} ${CY} L${a.x.toFixed(2)} ${a.y.toFixed(2)} A${r} ${r} 0 0 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)} Z`;
}

export interface DialView {
  /** Show the scoring bands (Psychic view and reveal). */
  showTarget: boolean;
  target: number;
  /** Cover over the dial. Reveal starts closed and is opened after render for the animation. */
  covered: boolean;
  guess: number | null;
}

/** Tapered blade pointing straight up from the hub; rotated into place by `turn`. */
const NEEDLE = `<polygon points="${CX - 15},${CY} ${CX + 15},${CY} ${CX},${CY - LEN}"/><circle cx="${CX}" cy="${CY}" r="30"/>`;

const turn = (value: number) => `rotate(${(value - 50) * 1.8} ${CX} ${CY})`;

export function dialSVG(v: DialView): string {
  const shape = (a: number, b: number) => wedge(a, b, R);
  let bands = '';
  if (v.showTarget) {
    for (const b of [...BANDS].reverse()) {
      bands += `<path d="${shape(v.target - b.half, v.target + b.half)}" class="b${b.points}"/>`;
    }
    const p = polar(v.target, R * 0.82);
    bands += `<text x="${p.x}" y="${p.y}" class="band-label">4</text>`;
  }
  let ticks = '';
  for (let i = 0; i <= 10; i++) {
    const a = polar(i * 10, R);
    const b = polar(i * 10, R - (i % 5 === 0 ? 14 : 8));
    ticks += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="tick"/>`;
  }
  const needle = v.guess === null ? '' : `<g id="needle" transform="${turn(v.guess)}">${NEEDLE}</g>`;
  return `<svg id="dial" viewBox="0 0 400 240" role="img" aria-label="Spectrum dial">
    <path d="${shape(0, 100)}" class="face"/>
    ${bands}
    ${ticks}
    <path d="${shape(0, 100)}" class="cover${v.covered ? '' : ' open'}" style="transform-origin:${CX}px ${CY}px"/>
    <path d="${shape(0, 100)}" class="rim"/>
    ${needle}
  </svg>`;
}

/** Turns the needle without re-rendering. */
export function setNeedle(value: number): void {
  document.getElementById('needle')?.setAttribute('transform', turn(value));
}

/** Converts a pointer position to a 0-100 dial value. */
export function valueFromPointer(svg: SVGSVGElement, clientX: number, clientY: number): number {
  const rect = svg.getBoundingClientRect();
  const x = ((clientX - rect.left) / rect.width) * 400;
  const y = ((clientY - rect.top) / rect.height) * 240;
  const dx = x - CX;
  const dy = CY - y;
  if (dy <= 0) return dx < 0 ? 0 : 100;
  const a = Math.atan2(dy, dx); // 0..PI
  return Math.round((1 - a / Math.PI) * 100);
}
