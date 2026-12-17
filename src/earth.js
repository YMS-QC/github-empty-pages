import * as THREE from 'three';
import {
  EARTH_RADIUS,
  createGreatCircleArcPoints,
  decodeTopoObject,
  getSunDirection,
  latLonToVector3,
} from './geo.js';

// Major global metropolitan clusters for realistic night-side city lights [lat, lon, radiusPx, intensity]
const CITY_CLUSTERS = [
  [35.68, 139.69, 24, 1.0],   // Tokyo
  [34.69, 135.50, 16, 0.8],   // Osaka
  [37.56, 126.97, 18, 0.9],   // Seoul
  [31.23, 121.47, 24, 1.0],   // Shanghai
  [39.90, 116.40, 22, 0.95],  // Beijing
  [22.54, 114.06, 20, 0.95],  // Shenzhen / HK / Pearl River Delta
  [30.57, 104.06, 15, 0.72],  // Chengdu
  [25.03, 121.56, 12, 0.78],  // Taipei
  [1.35, 103.82, 14, 0.9],    // Singapore
  [13.75, 100.50, 14, 0.75],  // Bangkok
  [-6.20, 106.84, 15, 0.72],  // Jakarta
  [19.07, 72.87, 20, 0.88],   // Mumbai
  [28.61, 77.20, 22, 0.92],   // Delhi
  [12.97, 77.59, 14, 0.75],   // Bengaluru
  [25.20, 55.27, 16, 0.88],   // Dubai
  [24.71, 46.67, 14, 0.7],    // Riyadh
  [41.01, 28.97, 18, 0.85],   // Istanbul
  [55.75, 37.61, 22, 0.9],    // Moscow
  [51.50, -0.12, 24, 1.0],    // London
  [48.85, 2.35, 22, 0.95],    // Paris
  [52.52, 13.40, 20, 0.88],   // Berlin
  [52.37, 4.89, 18, 0.88],    // Amsterdam / Benelux
  [45.46, 9.19, 18, 0.85],    // Milan / Northern Italy
  [40.41, -3.70, 16, 0.82],   // Madrid
  [30.04, 31.23, 18, 0.85],   // Cairo / Nile Delta
  [6.52, 3.37, 14, 0.68],     // Lagos
  [-26.20, 28.04, 15, 0.75],  // Johannesburg
  [40.71, -74.00, 28, 1.0],   // New York / NE Corridor
  [38.90, -77.03, 18, 0.85],  // Washington DC
  [41.88, -87.63, 20, 0.88],  // Chicago
  [43.65, -79.38, 16, 0.82],  // Toronto
  [37.77, -122.41, 20, 0.92], // San Francisco
  [34.05, -118.24, 22, 0.95], // Los Angeles
  [47.60, -122.33, 15, 0.8],  // Seattle
  [32.78, -96.80, 18, 0.82],  // Dallas / Texas Triangle
  [25.76, -80.19, 15, 0.78],  // Miami
  [19.43, -99.13, 18, 0.85],  // Mexico City
  [-23.55, -46.63, 20, 0.88], // São Paulo
  [-22.90, -43.17, 14, 0.75], // Rio de Janeiro
  [-34.60, -58.38, 16, 0.82], // Buenos Aires
  [-33.86, 151.20, 16, 0.86], // Sydney
  [-37.81, 144.96, 14, 0.8],  // Melbourne
  [-36.85, 174.76, 11, 0.65], // Auckland
  [64.14, -21.94, 9, 0.65],   // Reykjavik
];

// Global internet backbone hubs for incoming orbital signal arcs
const BACKBONE_HUBS = [
  { name: 'Frankfurt', lat: 50.11, lon: 8.68 },
  { name: 'Ashburn', lat: 39.04, lon: -77.49 },
  { name: 'Tokyo', lat: 35.68, lon: 139.69 },
  { name: 'Singapore', lat: 1.35, lon: 103.82 },
  { name: 'London', lat: 51.51, lon: -0.13 },
  { name: 'San Francisco', lat: 37.77, lon: -122.42 },
  { name: 'São Paulo', lat: -23.55, lon: -46.63 },
  { name: 'Sydney', lat: -33.87, lon: 151.21 },
];

function paintEarthDataCanvas(landPolygons) {
  const width = 1024;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  // Base black (R=0 ocean, G=0 no grid/coast, B=0 no lights)
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);

  const lonToX = (lon) => ((lon + 180) / 360) * width;
  const latToY = (lat) => ((90 - lat) / 180) * height;

  // 1. Subtle bathymetric graticule in Green channel (low intensity)
  ctx.strokeStyle = 'rgba(0, 48, 0, 1)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let lon = -180; lon <= 180; lon += 15) {
    const x = lonToX(lon);
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    const y = latToY(lat);
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();

  // 2. Paint real land polygons into Red channel + coastal glow in Green channel
  const tracePolygons = () => {
    ctx.beginPath();
    for (const poly of landPolygons) {
      for (const ring of poly) {
        if (ring.length < 3) continue;
        let prevLon = ring[0][0];
        ctx.moveTo(lonToX(prevLon), latToY(ring[0][1]));
        for (let i = 1; i < ring.length; i++) {
          const [lon, lat] = ring[i];
          if (Math.abs(lon - prevLon) > 180) {
            ctx.moveTo(lonToX(lon), latToY(lat));
          } else {
            ctx.lineTo(lonToX(lon), latToY(lat));
          }
          prevLon = lon;
        }
        ctx.closePath();
      }
    }
  };

  ctx.globalCompositeOperation = 'lighter';

  // Soft coastal glow in Green channel
  tracePolygons();
  ctx.strokeStyle = 'rgba(0, 130, 0, 1)';
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // Solid landmass fill in Red channel
  tracePolygons();
  ctx.fillStyle = 'rgba(235, 0, 0, 1)';
  ctx.fill('evenodd');

  // Crisp inner shoreline highlight in Green channel
  tracePolygons();
  ctx.strokeStyle = 'rgba(0, 210, 0, 1)';
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // 3. Paint crisp multi-point metropolitan city-light constellations into Blue channel
  let seed = 4242;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (const [lat, lon, rawRad, intensity] of CITY_CLUSTERS) {
    const cx = lonToX(lon);
    const cy = latToY(lat);
    const r = rawRad * 0.36;

    // Sharp metropolitan core
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    const core = Math.round(240 * intensity);
    const mid = Math.round(80 * intensity);
    g.addColorStop(0, `rgba(0, 0, ${core}, 1)`);
    g.addColorStop(0.45, `rgba(0, 0, ${mid}, 1)`);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // Scattered urban corridor micro-nodes around each metro
    const subCount = Math.max(4, Math.round(r * 1.1));
    for (let s = 0; s < subCount; s++) {
      const ang = rand() * Math.PI * 2;
      const dist = (0.35 + rand() * 1.25) * r;
      const sx = cx + Math.cos(ang) * dist;
      const sy = cy + Math.sin(ang) * dist * 0.72;
      const sr = 1.1 + rand() * 1.6;
      const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, sr);
      const val = Math.round((130 + rand() * 90) * intensity);
      sg.addColorStop(0, `rgba(0, 0, ${val}, 1)`);
      sg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.globalCompositeOperation = 'source-over';
  return canvas;
}

function buildPolygonLineSegments(polygons, radius, color, opacity) {
  const positions = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();

  for (const poly of polygons) {
    for (const ring of poly) {
      for (let i = 0; i < ring.length - 1; i++) {
        const [lon1, lat1] = ring[i];
        const [lon2, lat2] = ring[i + 1];
        // Skip antimeridian wrap jumps and exact polar seam artifacts
        if (Math.abs(lon2 - lon1) > 180) continue;
        if (Math.abs(lat1) > 89.5 && Math.abs(lat2) > 89.5) continue;

        latLonToVector3(lat1, lon1, radius, a);
        latLonToVector3(lat2, lon2, radius, b);
        positions.push(a.x, a.y, a.z, b.x, b.y, b.z);
      }
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  return new THREE.LineSegments(geom, mat);
}

function buildContinentalDotMatrix(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { width, height } = canvas;
  const imgData = ctx.getImageData(0, 0, width, height).data;

  const totalCandidates = 14500;
  const goldenRatio = (1 + Math.sqrt(5)) / 2;
  const positions = [];
  const seeds = [];
  const p = new THREE.Vector3();

  for (let i = 0; i < totalCandidates; i++) {
    const y = 1 - (i / (totalCandidates - 1)) * 2;
    const lat = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(y, -1, 1)));
    const lon = (((i / goldenRatio) % 1) * 360) - 180;

    const px = Math.min(width - 1, Math.max(0, Math.floor(((lon + 180) / 360) * width)));
    const py = Math.min(height - 1, Math.max(0, Math.floor(((90 - lat) / 180) * height)));
    const rChannel = imgData[(py * width + px) * 4];

    if (rChannel > 110) {
      latLonToVector3(lat, lon, EARTH_RADIUS * 1.0032, p);
      positions.push(p.x, p.y, p.z);
      seeds.push((i * 0.6180339887) % 1);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uTargetPos: { value: new THREE.Vector3(0, 1, 0) },
      uHasTarget: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime;
      uniform vec3 uTargetPos;
      uniform float uHasTarget;
      uniform float uPixelRatio;
      varying float vHighlight;
      varying float vAlpha;

      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vec3 nPos = normalize(position);

        // Gentle orbital sonar ripple spreading from the active IP coordinates
        float angularDist = acos(clamp(dot(nPos, normalize(uTargetPos)), -1.0, 1.0));
        float wave = sin(angularDist * 14.0 - uTime * 3.4) * 0.5 + 0.5;
        float proximity = smoothstep(0.65, 0.0, angularDist) * uHasTarget;
        vHighlight = proximity * (0.55 + 0.45 * wave);

        float twinkle = 0.72 + 0.28 * sin(uTime * 1.8 + aSeed * 18.0);
        vAlpha = (0.34 + vHighlight * 0.66) * twinkle;

        float baseSize = (1.65 + vHighlight * 1.6) * uPixelRatio;
        gl_PointSize = clamp(baseSize * (2.6 / -mvPosition.z), 1.0, 5.5);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vHighlight;
      varying float vAlpha;

      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;
        float soft = smoothstep(0.5, 0.08, d);
        vec3 baseCol = vec3(0.32, 0.74, 0.98);
        vec3 hotCol = vec3(1.0, 0.78, 0.28);
        vec3 col = mix(baseCol, hotCol, vHighlight);
        gl_FragColor = vec4(col, soft * vAlpha);
      }
    `,
  });

  return new THREE.Points(geom, mat);
}

function buildEarthSurfaceMesh(dataTexture) {
  const geom = new THREE.SphereGeometry(EARTH_RADIUS, 64, 48);

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uDataMap: { value: dataTexture },
      uSunDir: { value: getSunDirection() },
      uRealDayNight: { value: 1.0 },
      uTargetPos: { value: new THREE.Vector3(0, 1, 0) },
      uHasTarget: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalWorld;
      varying vec3 vPosWorld;
      varying vec3 vLocalPos;

      void main() {
        vUv = uv;
        vLocalPos = normalize(position);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vPosWorld = worldPos.xyz;
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uDataMap;
      uniform vec3 uSunDir;
      uniform float uRealDayNight;
      uniform vec3 uTargetPos;
      uniform float uHasTarget;

      varying vec2 vUv;
      varying vec3 vNormalWorld;
      varying vec3 vPosWorld;
      varying vec3 vLocalPos;

      void main() {
        vec3 data = texture2D(uDataMap, vUv).rgb;
        float landMask = smoothstep(0.25, 0.65, data.r);
        float coastGrid = data.g;
        float cityLights = data.b * landMask;

        vec3 N = normalize(vNormalWorld);
        vec3 V = normalize(cameraPosition - vPosWorld);
        vec3 L = normalize(uSunDir);

        float ndl = dot(N, L);
        // Smooth terminator with generous ambient telemetry floor so night side stays rich & legible
        float dayFactor = mix(1.0, smoothstep(-0.22, 0.28, ndl), uRealDayNight);
        float twilight = exp(-pow((ndl + 0.02) * 5.2, 2.0)) * uRealDayNight;

        // Ocean palette (deep obsidian-navy night -> rich orbital sapphire day)
        vec3 oceanNight = vec3(0.018, 0.046, 0.105);
        vec3 oceanDay   = vec3(0.036, 0.108, 0.225);
        vec3 oceanCol   = mix(oceanNight, oceanDay, dayFactor);

        // Land palette (slate-indigo night -> crisp architectural cobalt-slate day)
        vec3 landNight = vec3(0.048, 0.098, 0.185);
        vec3 landDay   = vec3(0.105, 0.225, 0.375);
        vec3 landCol   = mix(landNight, landDay, dayFactor);

        vec3 baseCol = mix(oceanCol, landCol, landMask);

        // Bathymetric grid on ocean + luminous coastal contour halo
        vec3 gridCol = vec3(0.12, 0.45, 0.78);
        vec3 coastCol = vec3(0.28, 0.78, 0.98);
        baseCol += mix(gridCol * 0.24, coastCol * 0.36, landMask) * coastGrid;

        // Solar specular glint on ocean
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 42.0) * (1.0 - landMask) * dayFactor;
        baseCol += vec3(0.45, 0.76, 1.0) * spec * 0.42;

        // Subtle warm solar twilight edge along the terminator
        baseCol += vec3(0.95, 0.44, 0.16) * twilight * (0.14 + 0.08 * landMask);

        // Night-side glowing metropolitan city clusters
        float nightMask = 1.0 - smoothstep(-0.14, 0.20, ndl) * uRealDayNight;
        vec3 cityColor = mix(vec3(1.0, 0.62, 0.16), vec3(1.0, 0.92, 0.68), cityLights);
        baseCol += cityColor * cityLights * (0.35 + 0.95 * nightMask);

        // Warm surface illumination pool around the active IP Monolith
        float targetAngle = acos(clamp(dot(normalize(vLocalPos), normalize(uTargetPos)), -1.0, 1.0));
        float beaconGlow = exp(-targetAngle * 14.0) * uHasTarget;
        baseCol += vec3(1.0, 0.68, 0.20) * beaconGlow * 0.45;

        // Planetary Fresnel atmospheric limb scattering
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.4);
        vec3 rimCol = mix(vec3(0.14, 0.44, 0.88), vec3(0.42, 0.84, 1.0), 0.35 + 0.65 * dayFactor);
        baseCol += rimCol * fresnel * 0.82;

        gl_FragColor = vec4(baseCol, 1.0);
      }
    `,
  });

  return new THREE.Mesh(geom, mat);
}

function buildAtmosphereHalo() {
  const geom = new THREE.SphereGeometry(EARTH_RADIUS * 1.145, 64, 48);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uSunDir: { value: getSunDirection() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalWorld;
      varying vec3 vPosWorld;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vPosWorld = worldPos.xyz;
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      varying vec3 vNormalWorld;
      varying vec3 vPosWorld;
      void main() {
        vec3 N = normalize(vNormalWorld);
        vec3 V = normalize(cameraPosition - vPosWorld);
        // BackSide normal faces outward; view dot is negative around the visible rim
        float rim = pow(clamp(0.68 + dot(N, V), 0.0, 1.0), 4.2);
        float sunSide = 0.55 + 0.45 * smoothstep(-0.4, 0.6, dot(N, normalize(uSunDir)));
        vec3 col = mix(vec3(0.08, 0.32, 0.78), vec3(0.36, 0.80, 1.0), sunSide);
        gl_FragColor = vec4(col * 1.15, rim * 0.72);
      }
    `,
  });
  return new THREE.Mesh(geom, mat);
}

function buildEquatorialOrbitalRing() {
  const group = new THREE.Group();
  const r = EARTH_RADIUS * 1.245;

  // Main ultra-thin orbital track
  const ringPts = [];
  const segs = 144;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    ringPts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
  }
  const ringGeom = new THREE.BufferGeometry().setFromPoints(ringPts);
  const ringMat = new THREE.LineBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  });
  group.add(new THREE.Line(ringGeom, ringMat));

  // Degree tick marks every 5° (longer ticks every 30°)
  const tickPts = [];
  for (let deg = 0; deg < 360; deg += 5) {
    const a = THREE.MathUtils.degToRad(deg);
    const len = deg % 30 === 0 ? 0.035 : 0.014;
    tickPts.push(
      new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r),
      new THREE.Vector3(Math.cos(a) * (r + len), 0, Math.sin(a) * (r + len))
    );
  }
  const tickGeom = new THREE.BufferGeometry().setFromPoints(tickPts);
  const tickMat = new THREE.LineBasicMaterial({
    color: '#7dd3fc',
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  group.add(new THREE.LineSegments(tickGeom, tickMat));
  return group;
}

export function buildStarfield() {
  const count = 3000;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);

  const palette = [
    new THREE.Color('#dbeafe'),
    new THREE.Color('#f8fafc'),
    new THREE.Color('#bfdbfe'),
    new THREE.Color('#fef3c7'),
  ];

  // Deterministic pseudo-random so starfield is crisp and fast
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < count; i++) {
    const u = rand();
    const v = rand();
    const theta = u * 2 * Math.PI;
    const phi = Math.acos(2 * v - 1);
    const radius = 24 + rand() * 28;

    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = radius * Math.cos(phi);
    positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);

    const col = palette[Math.floor(rand() * palette.length)];
    const brightness = 0.45 + rand() * 0.55;
    colors[i * 3] = col.r * brightness;
    colors[i * 3 + 1] = col.g * brightness;
    colors[i * 3 + 2] = col.b * brightness;

    sizes[i] = 0.7 + Math.pow(rand(), 3) * 2.4;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      uniform float uTime;
      uniform float uPixelRatio;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vColor = aColor;
        float phase = position.x * 1.3 + position.y * 2.1 + position.z * 0.7;
        vAlpha = 0.65 + 0.35 * sin(uTime * 1.1 + phase);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize * uPixelRatio * (18.0 / -mv.z), 1.0, 4.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float core = smoothstep(0.5, 0.05, d);
        gl_FragColor = vec4(vColor, core * vAlpha);
      }
    `,
  });

  return new THREE.Points(geom, mat);
}

export class EarthSystem {
  constructor() {
    this.root = new THREE.Group();
    this.arcGroup = new THREE.Group();
    this.root.add(this.arcGroup);

    this.surfaceMesh = null;
    this.dotMatrix = null;
    this.atmosphere = null;
    this.orbitalRing = null;
    this.arcPackets = [];
    this.elapsed = 0;

    // Immediate ultra-fast bootstrap sphere before TopoJSON finishes (<10ms first frame!)
    const placeholderTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    placeholderTex.needsUpdate = true;

    this.surfaceMesh = buildEarthSurfaceMesh(placeholderTex);
    this.root.add(this.surfaceMesh);

    this.atmosphere = buildAtmosphereHalo();
    this.root.add(this.atmosphere);

    this.orbitalRing = buildEquatorialOrbitalRing();
    this.root.add(this.orbitalRing);
  }

  /**
   * Hydrates the globe with real Natural Earth 110m geography (<50ms CPU).
   */
  applyWorldTopology(topology) {
    const landPolygons = decodeTopoObject(topology, 'land');
    const countryPolygons = decodeTopoObject(topology, 'countries');

    // 1. Paint procedural data texture & upload
    const dataCanvas = paintEarthDataCanvas(landPolygons);
    const dataTex = new THREE.CanvasTexture(dataCanvas);
    dataTex.wrapS = THREE.RepeatWrapping;
    dataTex.wrapT = THREE.ClampToEdgeWrapping;
    dataTex.anisotropy = 4;
    dataTex.needsUpdate = true;

    const oldMap = this.surfaceMesh.material.uniforms.uDataMap.value;
    this.surfaceMesh.material.uniforms.uDataMap.value = dataTex;
    if (oldMap) oldMap.dispose();

    // 2. Crisp 3D vector country borders & luminous coastlines
    const borders = buildPolygonLineSegments(
      countryPolygons,
      EARTH_RADIUS * 1.0012,
      '#3b82f6',
      0.22
    );
    const coastlines = buildPolygonLineSegments(
      landPolygons,
      EARTH_RADIUS * 1.002,
      '#38bdf8',
      0.62
    );
    this.root.add(borders, coastlines);

    // 3. Landmass illuminated micro-dot matrix
    this.dotMatrix = buildContinentalDotMatrix(dataCanvas);
    this.root.add(this.dotMatrix);
  }

  setDayNightMode(enabled) {
    if (this.surfaceMesh) {
      this.surfaceMesh.material.uniforms.uRealDayNight.value = enabled ? 1.0 : 0.0;
    }
  }

  setTargetLocation(lat, lon) {
    const targetVec = latLonToVector3(lat, lon, 1.0).normalize();
    if (this.surfaceMesh) {
      this.surfaceMesh.material.uniforms.uTargetPos.value.copy(targetVec);
      this.surfaceMesh.material.uniforms.uHasTarget.value = 1.0;
    }
    if (this.dotMatrix) {
      this.dotMatrix.material.uniforms.uTargetPos.value.copy(targetVec);
      this.dotMatrix.material.uniforms.uHasTarget.value = 1.0;
    }
    this._rebuildSignalArcs(lat, lon);
  }

  _rebuildSignalArcs(targetLat, targetLon) {
    while (this.arcGroup.children.length > 0) {
      const child = this.arcGroup.children.pop();
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    }
    this.arcPackets = [];

    const packetGeom = new THREE.SphereGeometry(0.0052, 8, 8);
    const hubPinGeom = new THREE.SphereGeometry(0.0055, 8, 8);

    BACKBONE_HUBS.forEach((hub, idx) => {
      const pts = createGreatCircleArcPoints(
        hub.lat,
        hub.lon,
        targetLat,
        targetLon,
        EARTH_RADIUS * 1.004,
        52
      );
      if (!pts) return;

      // Subtle translucent trajectory arc
      const lineGeom = new THREE.BufferGeometry().setFromPoints(pts);
      const lineMat = new THREE.LineBasicMaterial({
        color: idx % 2 === 0 ? '#38bdf8' : '#f59e0b',
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.arcGroup.add(new THREE.Line(lineGeom, lineMat));

      // Tiny glowing hub origin node
      const hubMesh = new THREE.Mesh(
        hubPinGeom.clone(),
        new THREE.MeshBasicMaterial({
          color: '#7dd3fc',
          transparent: true,
          opacity: 0.72,
        })
      );
      hubMesh.position.copy(pts[0]);
      this.arcGroup.add(hubMesh);

      // Animated light packet traveling along the great-circle curve to the IP monolith
      const packetMat = new THREE.MeshBasicMaterial({
        color: idx % 2 === 0 ? '#fde68a' : '#7dd3fc',
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const packet = new THREE.Mesh(packetGeom.clone(), packetMat);
      this.arcGroup.add(packet);

      this.arcPackets.push({
        mesh: packet,
        points: pts,
        speed: 0.24 + (idx % 3) * 0.06,
        phase: (idx * 0.17) % 1,
      });
    });

    packetGeom.dispose();
    hubPinGeom.dispose();
  }

  update(dt) {
    this.elapsed += dt;

    if (this.dotMatrix) {
      this.dotMatrix.material.uniforms.uTime.value = this.elapsed;
    }

    if (this.orbitalRing) {
      this.orbitalRing.rotation.y += dt * 0.025;
    }

    // Stream orbital packets cleanly toward the standing 3D IP Monolith
    for (const p of this.arcPackets) {
      const t = (this.elapsed * p.speed + p.phase) % 1;
      const fIdx = t * (p.points.length - 1);
      const i0 = Math.floor(fIdx);
      const i1 = Math.min(p.points.length - 1, i0 + 1);
      const frac = fIdx - i0;
      p.mesh.position.lerpVectors(p.points[i0], p.points[i1], frac);

      // Fade in at hub, flare bright in flight, taper cleanly at impact
      const edgeFade = Math.sin(t * Math.PI);
      p.mesh.material.opacity = edgeFade * 0.95;
      const s = 0.65 + edgeFade * 0.65;
      p.mesh.scale.setScalar(s);
    }
  }
}
