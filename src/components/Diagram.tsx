import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { CIRCLE_LABEL_LINES, DIM_TOKEN, FULL_LABELS_MIN_PX, ZONES, type DimId } from '../lib/content';
import type { Region } from '../lib/store';

/*
 * Diagramme ikigai, DA v1.1 de PRISCA (docs/da/ikigai-diagram.svg) :
 * viewBox 400, r = 0,30 × taille, décalage 0,17 × taille. Chaque libellé est centré sur le
 * centroïde de sa zone (calculé par échantillonnage dans build.py de PRISCA).
 */
const S = 400;
const C: Record<DimId, { cx: number; cy: number; from: [number, number] }> = {
  love: { cx: 200, cy: 132, from: [0, -28] },
  good: { cx: 132, cy: 200, from: [-28, 0] },
  need: { cx: 268, cy: 200, from: [28, 0] },
  paid: { cx: 200, cy: 268, from: [0, 28] },
};
/** Centroïdes en fraction de la taille (HANDOFF v1.1). */
const CENTROID: Record<Region, [number, number]> = {
  love: [0.5, 0.138], good: [0.138, 0.5], need: [0.862, 0.5], paid: [0.5, 0.862],
  passion: [0.317, 0.317], mission: [0.683, 0.317], profession: [0.317, 0.683], vocation: [0.683, 0.683],
  ikigai: [0.5, 0.5],
};
const ORDER: DimId[] = ['love', 'good', 'need', 'paid'];
const LH = 1.18;

export const fillOpacity = (rate: number) => 0.08 + 0.24 * Math.max(0, Math.min(1, rate));
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

/** Taille de référence du texte en px affichés (11 px à 350 px, 13,6 px à 560 px). */
const basePx = (w: number) => Math.max(11, Math.min(13.6, 11 + ((w - 350) * 2.6) / 210));

interface Line { text: string; size: number; style: CSSProperties; cls: string }

/** Bloc de lignes centré verticalement sur (x, y), interligne 1,18. */
function Block({ x, y, lines, k }: { x: number; y: number; lines: Line[]; k: string }) {
  const heights = lines.map((l) => l.size * LH);
  const total = heights.reduce((a, b) => a + b, 0);
  let cur = y - total / 2;
  return (
    <>
      {lines.map((l, i) => {
        const yy = cur + heights[i] / 2;
        cur += heights[i];
        return (
          <text key={k + i} className={l.cls} x={x} y={yy} style={{ textAnchor: 'middle', dominantBaseline: 'central', fontSize: l.size, ...l.style }}>
            {l.text}
          </text>
        );
      })}
    </>
  );
}

interface Props {
  rates: Record<DimId, number>;
  placed?: Record<Region, string[]>;
  variant?: 'full' | 'mini' | 'hero';
  /** 'auto' : complets si le diagramme est assez large (desktop), sinon courts. */
  labels?: 'auto' | 'short' | 'full';
  reveal?: boolean;
  title?: string;
  className?: string;
}

export function Diagram({ rates, placed, variant = 'full', labels = 'auto', reveal = false, title, className = '' }: Props) {
  const ref = useRef<SVGSVGElement>(null);
  const [px, setPx] = useState(350);
  const withText = variant === 'full';
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !withText) return;
    const ro = new ResizeObserver(([e]) => { const w = e.contentRect.width; if (w > 0) setPx(Math.round(w)); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [withText]);

  const mode = labels === 'auto' ? (px >= FULL_LABELS_MIN_PX ? 'full' : 'short') : labels;
  const u = S / px; // unités SVG par px affiché
  const fs = basePx(px) * u;
  const ui = { fontFamily: 'var(--ik-font-ui)' };
  const dimLine = (d: DimId, t: string): Line => ({ text: t, size: fs * 0.85, cls: `ik-l ik-l-${DIM_TOKEN[d]}`, style: { ...ui, fontWeight: 600, fill: `var(--ik-${DIM_TOKEN[d]}D)` } });
  const itemLine = (t: string, center = false, small = false): Line => ({
    text: t, size: fs * (small ? 0.74 : 0.8), cls: 'ik-item',
    style: { ...ui, fontWeight: 500, fill: center ? 'var(--ik-inkD)' : 'var(--ik-ink)' },
  });
  const zoneLine = (t: string): Line => ({ text: t, size: fs, cls: 'ik-l-inter', style: { ...ui, fontWeight: 600, letterSpacing: '.04em', fill: 'var(--ik-ink)' } });
  const centerLine: Line = { text: 'ikigai', size: fs * 1.5, cls: 'ik-l-centre', style: { fontFamily: 'var(--ik-font-display)', fontStyle: 'italic', fill: 'var(--ik-inkD)' } };

  // Largeur de troncature (en caractères) selon la largeur de zone disponible.
  const side = (d: DimId) => d === 'good' || d === 'need';
  const maxChars = (d: DimId) => Math.max(10, Math.round((side(d) ? 74 : 150) / (fs * 0.8 * 0.55)));
  const items = (r: Region) => (placed?.[r] ?? []);

  const desc = title ?? 'Diagramme ikigai : quatre cercles, ce que j’aime, ce dans quoi je suis bon·ne, ce dont le monde a besoin et ce pour quoi je peux être payé·e. Leurs intersections forment la passion, la mission, la vocation et la profession, et l’ikigai au centre.';
  const at = (r: Region): [number, number] => [CENTROID[r][0] * S, CENTROID[r][1] * S];

  return (
    <svg
      ref={ref}
      className={`diagram diagram--${variant} diagram--labels-${mode} ${reveal ? 'diagram--reveal' : ''} ${className}`}
      viewBox={`0 0 ${S} ${S}`}
      role="img"
      aria-label={variant === 'mini' ? 'Avancement des quatre dimensions' : desc}
      focusable="false"
    >
      <g className="diagram__circles" style={{ isolation: 'isolate' }}>
        {ORDER.map((d, i) => (
          <circle
            key={d}
            className={`ik-c ik-${DIM_TOKEN[d]}`}
            cx={C[d].cx}
            cy={C[d].cy}
            r={120}
            style={{
              fill: `var(--ik-${DIM_TOKEN[d]})`,
              stroke: `var(--ik-${DIM_TOKEN[d]})`,
              fillOpacity: fillOpacity(rates[d]),
              mixBlendMode: 'multiply',
              ['--from-x' as string]: `${C[d].from[0]}px`,
              ['--from-y' as string]: `${C[d].from[1]}px`,
              ['--i' as string]: i,
            }}
            strokeWidth={variant === 'mini' ? 3 : 1.5}
          />
        ))}
      </g>
      {withText && (
        <>
          <g className="diagram__labels" aria-hidden="true">
            {ORDER.map((d) => {
              const its = items(d).slice(0, 3).map((t) => itemLine(cut(t, maxChars(d))));
              const head = CIRCLE_LABEL_LINES[mode][d].map((t) => dimLine(d, t));
              // Le libellé reste côté extérieur ; le bloc entier est centré sur le centroïde.
              const lines = d === 'paid' ? [...its, ...head] : [...head, ...its];
              const [x, y] = at(d);
              return <Block key={d} k={d} x={x} y={y} lines={lines} />;
            })}
            {ZONES.map((z) => {
              const its = items(z.id as Region).slice(0, 2).map((t) => itemLine(cut(t, 13), false, true));
              const [x, y] = at(z.id as Region);
              return <Block key={z.id} k={z.id} x={x} y={y} lines={[zoneLine(z.label.toLowerCase()), ...its]} />;
            })}
          </g>
          <g className="diagram__center" aria-hidden="true">
            <Block k="ik" x={200} y={200} lines={[centerLine, ...items('ikigai').slice(0, 2).map((t) => itemLine(cut(t, 12), true, true))]} />
          </g>
        </>
      )}
    </svg>
  );
}
