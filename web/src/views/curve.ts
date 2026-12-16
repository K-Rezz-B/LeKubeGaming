import type { CurvePoint } from '../api.js';
import { formatShort, h } from '../dom.js';
import { svg } from '../icons.js';

/** Courbe des points par journée : le joueur en accent, la moyenne du groupe en gris. */

const HEIGHT = 220;
const PAD = { top: 16, right: 12, bottom: 28, left: 40 };
const MIN_LABEL_GAP = 64;
const MIN_WIDTH = 160;

interface Spot {
  x: number;
  y: number;
}

/** Graduations rondes couvrant `max`, quatre intervalles au plus. */
function ticksFor(max: number): number[] {
  const step = [10, 20, 25, 50, 100, 200, 250, 500].find((s) => max / s <= 4) ?? Math.ceil(max / 400) * 100;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

/** Tracé de la ligne ; une journée manquée (null) l'interrompt. */
function linePath(spots: (Spot | null)[]): string {
  return spots.map((p, i) => (p ? `${spots[i - 1] ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}` : '')).join('');
}

function svgText(text: string, attrs: Record<string, string | number>): SVGElement {
  const el = svg('text', attrs);
  el.textContent = text;
  return el;
}

export function curveChart(points: CurvePoint[], playerName: string): HTMLElement {
  const last = points.length - 1;
  const tooltip = h('div', { class: 'curve-tip', role: 'status' });
  const plot = h('div', {
    class: 'curve-plot',
    tabindex: 0,
    role: 'group',
    'aria-label': `Points de ${playerName} par journée. Flèches gauche et droite pour lire chaque valeur.`,
  });
  let selected: number | null = null;
  /** Affiche la journée choisie ; remplacé à chaque tracé. */
  let paint = (): void => undefined;

  const select = (index: number | null): void => {
    if (index === selected) return;
    selected = index;
    paint();
  };

  const draw = (width: number): void => {
    const ticks = ticksFor(Math.max(1, ...points.map((p) => Math.max(p.points ?? 0, p.average))));
    const top = ticks.at(-1) ?? 1;
    const innerW = width - PAD.left - PAD.right;
    const innerH = HEIGHT - PAD.top - PAD.bottom;
    const x = (i: number): number => PAD.left + (innerW * i) / Math.max(last, 1);
    const y = (v: number): number => PAD.top + innerH * (1 - v / top);
    const root = svg('svg', { viewBox: `0 0 ${width} ${HEIGHT}`, width, height: HEIGHT, 'aria-hidden': 'true' });

    for (const tick of ticks) {
      root.append(
        svg('line', { x1: PAD.left, x2: width - PAD.right, y1: y(tick), y2: y(tick), class: 'curve-grid' }),
        svgText(String(tick), { x: PAD.left - 8, y: y(tick) + 4, class: 'curve-axis end' }),
      );
    }
    const every = Math.max(1, Math.ceil((points.length * MIN_LABEL_GAP) / innerW));
    points.forEach((p, i) => {
      // Compté depuis la fin : la dernière journée est toujours datée.
      if ((last - i) % every !== 0) return;
      const anchor = i === last ? 'end' : i === 0 ? 'start' : 'middle';
      root.append(svgText(formatShort(p.date), { x: x(i), y: HEIGHT - 8, class: `curve-axis ${anchor}` }));
    });

    const mine = points.map((p, i) => (p.points === null ? null : { x: x(i), y: y(p.points) }));
    const group = points.map((p, i) => ({ x: x(i), y: y(p.average) }));
    const cursor = svg('line', { y1: PAD.top, y2: HEIGHT - PAD.bottom, class: 'curve-cursor' });
    // Un jour joué entre deux absences ne dessine pas de ligne : son point reste visible.
    const dots = mine.map((p, i) => {
      if (!p) return null;
      const alone = !mine[i - 1] && !mine[i + 1];
      return svg('circle', { cx: p.x, cy: p.y, r: 4, class: alone ? 'curve-dot shown' : 'curve-dot' });
    });
    root.append(
      cursor,
      svg('path', { d: linePath(group), class: 'curve-line group' }),
      svg('path', { d: linePath(mine), class: 'curve-line mine' }),
      ...dots.filter((dot) => dot !== null),
    );

    paint = () => {
      const point = selected === null ? undefined : points[selected];
      dots.forEach((dot, i) => dot?.classList.toggle('on', i === selected));
      cursor.classList.toggle('on', point !== undefined);
      tooltip.classList.toggle('on', point !== undefined);
      if (selected === null || !point) return;
      cursor.setAttribute('x1', String(x(selected)));
      cursor.setAttribute('x2', String(x(selected)));
      // La bulle se range du côté opposé au curseur, pour ne jamais le cacher.
      tooltip.classList.toggle('left', selected > last / 2);
      tooltip.replaceChildren(
        h('span', { class: 'meta' }, formatShort(point.date)),
        h('strong', null, point.points === null ? 'Pas joué' : `${point.points} pts`),
        h('span', { class: 'muted small' }, `Groupe : ${point.average} pts`),
      );
    };
    const onPointer = (event: Event): void => {
      if (!(event instanceof PointerEvent)) return;
      const ratio = (event.clientX - plot.getBoundingClientRect().left - PAD.left) / innerW;
      select(Math.min(last, Math.max(0, Math.round(ratio * last))));
    };
    root.addEventListener('pointermove', onPointer);
    root.addEventListener('pointerdown', onPointer);
    plot.replaceChildren(root, tooltip);
    paint();
  };

  plot.addEventListener('pointerleave', () => select(null));
  plot.addEventListener('blur', () => select(null));
  plot.addEventListener('keydown', (event) => {
    const move = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    if (move === 0) return;
    event.preventDefault();
    const from = selected ?? (move === 1 ? -1 : points.length);
    select(Math.min(last, Math.max(0, from + move)));
  });

  let drawn = 0;
  new ResizeObserver(([entry]) => {
    const width = Math.floor(entry?.contentRect.width ?? 0);
    if (width < MIN_WIDTH || width === drawn) return;
    drawn = width;
    draw(width);
  }).observe(plot);

  return h(
    'div',
    { class: 'curve' },
    h(
      'ul',
      { class: 'curve-legend' },
      h('li', { class: 'mine' }, playerName),
      h('li', { class: 'group' }, 'Moyenne du groupe'),
    ),
    plot,
  );
}
