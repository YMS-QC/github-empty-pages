import * as THREE from 'three';

function makePolygonShape(pts) {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();
  return shape;
}

function makeHolePath(pts) {
  const path = new THREE.Path();
  path.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    path.lineTo(pts[i][0], pts[i][1]);
  }
  path.closePath();
  return path;
}

function chamferedRectPts(x0, y0, x1, y1, c, cw = false) {
  const pts = [
    [x0 + c, y0],
    [x1 - c, y0],
    [x1, y0 + c],
    [x1, y1 - c],
    [x1 - c, y1],
    [x0 + c, y1],
    [x0, y1 - c],
    [x0, y0 + c],
  ];
  return cw ? pts.reverse() : pts;
}

/**
 * Custom architectural aerospace-style vector glyph definitions (normalized height = 1.0).
 * Zero external font JSON required — renders in <5ms with crisp chamfered 3D bevels.
 */
const GLYPH_BUILDERS = {
  '0': () => {
    const s = makePolygonShape(chamferedRectPts(0, 0, 0.68, 1.0, 0.14));
    s.holes.push(makeHolePath(chamferedRectPts(0.19, 0.18, 0.49, 0.82, 0.05, true)));
    return { width: 0.68, shapes: [s] };
  },
  '1': () => {
    const s = makePolygonShape([
      [0.04, 0.0],
      [0.50, 0.0],
      [0.50, 0.18],
      [0.37, 0.18],
      [0.37, 1.0],
      [0.21, 1.0],
      [0.02, 0.82],
      [0.02, 0.64],
      [0.18, 0.77],
      [0.18, 0.18],
      [0.04, 0.18],
    ]);
    return { width: 0.52, shapes: [s] };
  },
  '2': () => {
    const s = makePolygonShape([
      [0.0, 0.0],
      [0.68, 0.0],
      [0.68, 0.18],
      [0.19, 0.18],
      [0.19, 0.41],
      [0.57, 0.41],
      [0.68, 0.52],
      [0.68, 0.88],
      [0.56, 1.0],
      [0.12, 1.0],
      [0.0, 0.88],
      [0.0, 0.71],
      [0.19, 0.71],
      [0.19, 0.82],
      [0.49, 0.82],
      [0.49, 0.59],
      [0.11, 0.59],
      [0.0, 0.48],
    ]);
    return { width: 0.68, shapes: [s] };
  },
  '3': () => {
    const s = makePolygonShape([
      [0.12, 0.0],
      [0.56, 0.0],
      [0.68, 0.12],
      [0.68, 0.42],
      [0.60, 0.50],
      [0.68, 0.58],
      [0.68, 0.88],
      [0.56, 1.0],
      [0.12, 1.0],
      [0.0, 0.88],
      [0.0, 0.72],
      [0.19, 0.72],
      [0.19, 0.82],
      [0.49, 0.82],
      [0.49, 0.59],
      [0.22, 0.59],
      [0.22, 0.41],
      [0.49, 0.41],
      [0.49, 0.18],
      [0.19, 0.18],
      [0.19, 0.28],
      [0.0, 0.28],
      [0.0, 0.12],
    ]);
    return { width: 0.68, shapes: [s] };
  },
  '4': () => {
    const s = makePolygonShape([
      [0.40, 0.0],
      [0.59, 0.0],
      [0.59, 0.23],
      [0.70, 0.23],
      [0.70, 0.41],
      [0.59, 0.41],
      [0.59, 1.0],
      [0.37, 1.0],
      [0.0, 0.42],
      [0.0, 0.23],
      [0.40, 0.23],
    ]);
    s.holes.push(
      makeHolePath([
        [0.40, 0.41],
        [0.21, 0.41],
        [0.40, 0.73],
      ])
    );
    return { width: 0.70, shapes: [s] };
  },
  '5': () => {
    const s = makePolygonShape([
      [0.12, 0.0],
      [0.56, 0.0],
      [0.68, 0.12],
      [0.68, 0.48],
      [0.57, 0.59],
      [0.19, 0.59],
      [0.19, 0.82],
      [0.64, 0.82],
      [0.64, 1.0],
      [0.0, 1.0],
      [0.0, 0.41],
      [0.49, 0.41],
      [0.49, 0.18],
      [0.19, 0.18],
      [0.19, 0.28],
      [0.0, 0.28],
      [0.0, 0.12],
    ]);
    return { width: 0.68, shapes: [s] };
  },
  '6': () => {
    const s = makePolygonShape([
      [0.12, 0.0],
      [0.56, 0.0],
      [0.68, 0.12],
      [0.68, 0.48],
      [0.56, 0.60],
      [0.19, 0.60],
      [0.19, 0.82],
      [0.49, 0.82],
      [0.49, 0.72],
      [0.68, 0.72],
      [0.68, 0.88],
      [0.56, 1.0],
      [0.12, 1.0],
      [0.0, 0.88],
      [0.0, 0.12],
    ]);
    s.holes.push(makeHolePath(chamferedRectPts(0.19, 0.17, 0.49, 0.42, 0.04, true)));
    return { width: 0.68, shapes: [s] };
  },
  '7': () => {
    const s = makePolygonShape([
      [0.16, 0.0],
      [0.37, 0.0],
      [0.66, 0.82],
      [0.66, 1.0],
      [0.0, 1.0],
      [0.0, 0.75],
      [0.18, 0.75],
      [0.18, 0.82],
      [0.45, 0.82],
    ]);
    return { width: 0.66, shapes: [s] };
  },
  '8': () => {
    const s = makePolygonShape([
      [0.12, 0.0],
      [0.56, 0.0],
      [0.68, 0.12],
      [0.68, 0.42],
      [0.61, 0.50],
      [0.68, 0.58],
      [0.68, 0.88],
      [0.56, 1.0],
      [0.12, 1.0],
      [0.0, 0.88],
      [0.0, 0.58],
      [0.07, 0.50],
      [0.0, 0.42],
      [0.0, 0.12],
    ]);
    s.holes.push(makeHolePath(chamferedRectPts(0.19, 0.17, 0.49, 0.42, 0.04, true)));
    s.holes.push(makeHolePath(chamferedRectPts(0.19, 0.58, 0.49, 0.83, 0.04, true)));
    return { width: 0.68, shapes: [s] };
  },
  '9': () => {
    const s = makePolygonShape([
      [0.12, 0.0],
      [0.56, 0.0],
      [0.68, 0.12],
      [0.68, 0.88],
      [0.56, 1.0],
      [0.12, 1.0],
      [0.0, 0.88],
      [0.0, 0.52],
      [0.12, 0.40],
      [0.49, 0.40],
      [0.49, 0.18],
      [0.19, 0.18],
      [0.19, 0.28],
      [0.0, 0.28],
      [0.0, 0.12],
    ]);
    s.holes.push(makeHolePath(chamferedRectPts(0.19, 0.58, 0.49, 0.83, 0.04, true)));
    return { width: 0.68, shapes: [s] };
  },
  '.': () => {
    const s = makePolygonShape(chamferedRectPts(0.02, 0.0, 0.24, 0.22, 0.04));
    return { width: 0.26, shapes: [s] };
  },
  ':': () => {
    const bottom = makePolygonShape(chamferedRectPts(0.02, 0.14, 0.24, 0.36, 0.04));
    const top = makePolygonShape(chamferedRectPts(0.02, 0.60, 0.24, 0.82, 0.04));
    return { width: 0.26, shapes: [bottom, top] };
  },
  '-': () => {
    const s = makePolygonShape(chamferedRectPts(0.02, 0.41, 0.46, 0.59, 0.03));
    return { width: 0.48, shapes: [s] };
  },
  A: () => {
    const s = makePolygonShape([
      [0.0, 0.0],
      [0.19, 0.0],
      [0.19, 0.30],
      [0.51, 0.30],
      [0.51, 0.0],
      [0.70, 0.0],
      [0.70, 0.86],
      [0.56, 1.0],
      [0.14, 1.0],
      [0.0, 0.86],
    ]);
    s.holes.push(makeHolePath(chamferedRectPts(0.19, 0.48, 0.51, 0.82, 0.05, true)));
    return { width: 0.70, shapes: [s] };
  },
  B: () => {
    const s = makePolygonShape([
      [0.0, 0.0],
      [0.56, 0.0],
      [0.68, 0.12],
      [0.68, 0.42],
      [0.60, 0.50],
      [0.68, 0.58],
      [0.68, 0.88],
      [0.56, 1.0],
      [0.0, 1.0],
    ]);
    s.holes.push(makeHolePath(chamferedRectPts(0.19, 0.17, 0.49, 0.42, 0.04, true)));
    s.holes.push(makeHolePath(chamferedRectPts(0.19, 0.58, 0.49, 0.83, 0.04, true)));
    return { width: 0.68, shapes: [s] };
  },
  C: () => {
    const s = makePolygonShape([
      [0.12, 0.0],
      [0.58, 0.0],
      [0.68, 0.10],
      [0.68, 0.28],
      [0.49, 0.28],
      [0.49, 0.18],
      [0.19, 0.18],
      [0.19, 0.82],
      [0.49, 0.82],
      [0.49, 0.72],
      [0.68, 0.72],
      [0.68, 0.90],
      [0.58, 1.0],
      [0.12, 1.0],
      [0.0, 0.88],
      [0.0, 0.12],
    ]);
    return { width: 0.68, shapes: [s] };
  },
  D: () => {
    const s = makePolygonShape([
      [0.0, 0.0],
      [0.54, 0.0],
      [0.68, 0.14],
      [0.68, 0.86],
      [0.54, 1.0],
      [0.0, 1.0],
    ]);
    s.holes.push(makeHolePath(chamferedRectPts(0.19, 0.18, 0.49, 0.82, 0.06, true)));
    return { width: 0.68, shapes: [s] };
  },
  E: () => {
    const s = makePolygonShape([
      [0.0, 0.0],
      [0.64, 0.0],
      [0.64, 0.18],
      [0.19, 0.18],
      [0.19, 0.42],
      [0.56, 0.42],
      [0.56, 0.58],
      [0.19, 0.58],
      [0.19, 0.82],
      [0.64, 0.82],
      [0.64, 1.0],
      [0.0, 1.0],
    ]);
    return { width: 0.64, shapes: [s] };
  },
  F: () => {
    const s = makePolygonShape([
      [0.0, 0.0],
      [0.19, 0.0],
      [0.19, 0.42],
      [0.54, 0.42],
      [0.54, 0.58],
      [0.19, 0.58],
      [0.19, 0.82],
      [0.62, 0.82],
      [0.62, 1.0],
      [0.0, 1.0],
    ]);
    return { width: 0.62, shapes: [s] };
  },
};

const geometryCache = new Map();

/**
 * Returns a cached ExtrudeGeometry + advance width for a single character.
 * ExtrudeGeometry material group 0 = front/back faces; group 1 = beveled side walls.
 */
export function getGlyph3D(rawChar) {
  const key = rawChar.toUpperCase();
  if (geometryCache.has(key)) return geometryCache.get(key);

  const builder = GLYPH_BUILDERS[key] || GLYPH_BUILDERS['-'];
  const { width, shapes } = builder();

  const depth = 0.24;
  const bevelThickness = 0.032;
  const bevelSize = 0.022;

  const geometry = new THREE.ExtrudeGeometry(shapes, {
    depth,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 4,
  });

  // Center depth along Z so the glyph straddles z = 0 symmetrically
  geometry.translate(0, 0, -depth / 2);
  geometry.computeVertexNormals();

  const entry = { geometry, width };
  geometryCache.set(key, entry);
  return entry;
}
