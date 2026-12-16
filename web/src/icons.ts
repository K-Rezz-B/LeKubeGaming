/**
 * Icônes au trait (un seul style : 24 × 24, trait 1.75, bouts arrondis) et mascotte « Kube ».
 * Construites avec createElementNS : aucun innerHTML.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

type Shape = [tag: 'path' | 'circle' | 'rect' | 'polyline' | 'line', attrs: Record<string, string | number>];

export function svg(tag: string, attrs: Record<string, string | number>): SVGElement {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

const p = (d: string): Shape => ['path', { d }];

const ICONS = {
  copy: [['rect', { x: 9, y: 9, width: 11, height: 11, rx: 2 }], p('M5 15V6a2 2 0 0 1 2-2h8')],
  share: [p('M12 3v12'), p('m7 8 5-5 5 5'), p('M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5')],
  refresh: [p('M20 12a8 8 0 1 1-2.34-5.66L20 8.5'), p('M20 3.5v5h-5')],
  trash: [p('M4 7h16'), p('M9 7V4h6v3'), p('M6 7l1 13h10l1-13'), p('M10 11v5'), p('M14 11v5')],
  plus: [p('M12 5v14'), p('M5 12h14')],
  edit: [p('M4 20h4L19 9a2.83 2.83 0 0 0-4-4L4 16Z'), p('m13.5 6.5 4 4')],
  logout: [p('M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3'), p('M10 17l5-5-5-5'), p('M15 12H4')],
  device: [['rect', { x: 7, y: 2.5, width: 10, height: 19, rx: 2.5 }], p('M11 18.5h2')],
  paste: [['rect', { x: 6, y: 4, width: 12, height: 17, rx: 2 }], p('M9 4V3h6v1'), p('M9 10h6'), p('M9 14h4')],
  left: [p('m15 18-6-6 6-6')],
  right: [p('m9 18 6-6-6-6')],
  down: [p('m6 9 6 6 6-6')],
  external: [p('M7 17 17 7'), p('M8 7h9v9')],
  check: [p('m5 12.5 4.5 4.5L19 7.5')],
  close: [p('M6 6l12 12'), p('M18 6 6 18')],
  sun: [
    ['circle', { cx: 12, cy: 12, r: 4 }],
    p('M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4'),
  ],
  moon: [p('M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z')],
  users: [
    ['circle', { cx: 9, cy: 8, r: 3.5 }],
    p('M2.5 20a6.5 6.5 0 0 1 13 0'),
    p('M16 4.5a3.5 3.5 0 0 1 0 7'),
    p('M18 14a6 6 0 0 1 3.5 6'),
  ],
  alert: [p('M12 3 2.5 20h19Z'), p('M12 10v4'), p('M12 17h.01')],
  wifiOff: [
    p('M3 3l18 18'),
    p('M8.5 16.5a5 5 0 0 1 7 0'),
    p('M5 12.5a10 10 0 0 1 4.2-2.3'),
    p('M14.8 10.2A10 10 0 0 1 19 12.5'),
    p('M2 8.8a15 15 0 0 1 4.3-2.5'),
    p('M11 5.1A15 15 0 0 1 22 8.8'),
    p('M12 20h.01'),
  ],
  user: [['circle', { cx: 12, cy: 8, r: 4 }], p('M4.5 20.5a7.5 7.5 0 0 1 15 0')],
  flame: [p('M12 3c.6 3.6 6 5.8 6 11a6 6 0 0 1-12 0c0-2 .9-3.6 2.2-4.8.4 1.6 1.2 2.4 2.1 2.6C10 8.6 10.2 5.6 12 3Z')],
  trophy: [
    p('M8 4h8v6a4 4 0 0 1-8 0Z'),
    p('M8 6H4.5a3.5 3.5 0 0 0 3.7 4'),
    p('M16 6h3.5a3.5 3.5 0 0 1-3.7 4'),
    p('M12 14v4'),
    p('M8.5 20.5h7'),
  ],
  target: [['circle', { cx: 12, cy: 12, r: 8.5 }], ['circle', { cx: 12, cy: 12, r: 4 }], p('M12 12h.01')],
  layers: [p('m12 3.5 9 4.5-9 4.5L3 8Z'), p('m3 12.5 9 4.5 9-4.5'), p('m3 17 9 4.5 9-4.5')],
  info: [['circle', { cx: 12, cy: 12, r: 9 }], p('M12 11v5'), p('M12 8h.01')],
} satisfies Record<string, Shape[]>;

export type IconName = keyof typeof ICONS;

export function icon(name: IconName, size = 18): SVGElement {
  const root = svg('svg', {
    viewBox: '0 0 24 24',
    width: size,
    height: size,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 1.75,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
    class: 'icon',
  });
  for (const [tag, attrs] of ICONS[name] as Shape[]) root.append(svg(tag, attrs));
  return root;
}

// ── Mascotte ───────────────────────────────────────────────────────────

export type Mood = 'idle' | 'happy' | 'sleep' | 'search' | 'worried' | 'lost';

/** Kube : un petit cube isométrique plat, avec un visage sur la face avant gauche. */
export function kube(mood: Mood = 'idle', size = 96): SVGElement {
  const root = svg('svg', {
    viewBox: '0 0 100 100',
    width: size,
    height: size,
    class: `kube kube-${mood}`,
    'aria-hidden': 'true',
  });
  root.append(
    svg('ellipse', { cx: 50, cy: 92, rx: 26, ry: 4, class: 'kube-shadow' }),
    svg('path', { d: 'M50 10 84 28 50 46 16 28Z', class: 'kube-top' }),
    svg('path', { d: 'M16 28 50 46v40L16 68Z', class: 'kube-left' }),
    svg('path', { d: 'M84 28 50 46v40l34-18Z', class: 'kube-right' }),
  );
  const face = svg('g', { class: 'kube-face' });
  // Yeux sur la face gauche (plan incliné : on les décale légèrement en hauteur).
  const eye = (cx: number, cy: number): SVGElement => {
    if (mood === 'sleep') return svg('path', { d: `M${cx - 3.5} ${cy} q3.5 3 7 0`, class: 'kube-line' });
    if (mood === 'happy') return svg('path', { d: `M${cx - 3.5} ${cy + 1.5} q3.5 -4 7 0`, class: 'kube-line' });
    if (mood === 'lost') {
      return svg('path', { d: `M${cx - 2.5} ${cy - 2.5}l5 5M${cx + 2.5} ${cy - 2.5}l-5 5`, class: 'kube-line' });
    }
    const dx = mood === 'search' ? 1.6 : 0;
    return svg('circle', { cx: cx + dx, cy, r: 2.6, class: 'kube-eye' });
  };
  face.append(eye(27, 49), eye(40, 56));
  if (mood === 'worried') {
    face.append(svg('path', { d: 'M23 43l7 2.5M37 51l6-1', class: 'kube-line' }));
    face.append(svg('path', { d: 'M28 66q5 -3 10 1', class: 'kube-line' }));
  } else if (mood === 'happy') {
    face.append(svg('path', { d: 'M27 61q6 6 12 2', class: 'kube-line' }));
  } else if (mood === 'lost') {
    face.append(svg('path', { d: 'M29 65h8', class: 'kube-line' }));
  } else if (mood === 'idle' || mood === 'search') {
    face.append(svg('path', { d: 'M29 63q4 3 8 1', class: 'kube-line' }));
  }
  root.append(face);
  if (mood === 'sleep') {
    const z = svg('text', { x: 66, y: 16, class: 'kube-z' });
    z.textContent = 'z';
    const z2 = svg('text', { x: 75, y: 8, class: 'kube-z small' });
    z2.textContent = 'z';
    root.append(z, z2);
  }
  if (mood === 'search') {
    root.append(
      svg('circle', { cx: 74, cy: 62, r: 8, class: 'kube-lens' }),
      svg('path', { d: 'M80 68l7 7', class: 'kube-line strong' }),
    );
  }
  return root;
}
