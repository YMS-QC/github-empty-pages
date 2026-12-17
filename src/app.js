import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EarthSystem, buildStarfield } from './earth.js';
import { formatCoord, getSunDirection, latLonToVector3 } from './geo.js';
import {
  PRESET_LOCATIONS,
  buildTimezoneFallback,
  isValidIPInput,
  resolveGeoIP,
} from './geoip.js';
import { IPMonolith } from './ipMonolith.js';

const bootStart = performance.now();

// Fire world topology + GeoIP network requests IMMEDIATELY before WebGL init
const urlParams = new URLSearchParams(window.location.search);
const initialDemoId = urlParams.get('demo')?.toLowerCase() || '';
const initialQueryIP = urlParams.get('ip')?.trim() || '';

const earlyWorldPromise = fetch('./vendor/world-110m.json')
  .then((r) => {
    if (!r.ok) throw new Error(`World map HTTP ${r.status}`);
    return r.json();
  })
  .catch((err) => {
    console.warn('World topology load failed:', err);
    return null;
  });

const earlyGeoStart = performance.now();
const earlyGeoPromise = (async () => {
  if (initialDemoId) {
    const preset = PRESET_LOCATIONS.find((p) => p.id === initialDemoId);
    if (preset) return { record: { ...preset, source: 'preset' }, isVisitor: false };
  }
  if (initialQueryIP && isValidIPInput(initialQueryIP)) {
    try {
      const rec = await resolveGeoIP(initialQueryIP, 1800);
      return { record: rec, isVisitor: false };
    } catch {
      // Fall back to visitor IP
    }
  }
  const rec = await resolveGeoIP('', 1800);
  return { record: rec, isVisitor: true };
})();

class CameraFlight {
  constructor(camera, controls) {
    this.camera = camera;
    this.controls = controls;
    this.active = false;
    this.elapsed = 0;
    this.duration = 1.15;

    this.fromPos = new THREE.Vector3();
    this.toPos = new THREE.Vector3();
    this.fromTarget = new THREE.Vector3();
    this.toTarget = new THREE.Vector3();
    this.arcLift = 0.25;
  }

  flyTo(targetPos, targetLookAt, duration = 1.15) {
    this.fromPos.copy(this.camera.position);
    this.toPos.copy(targetPos);
    this.fromTarget.copy(this.controls.target);
    this.toTarget.copy(targetLookAt);
    this.elapsed = 0;
    this.duration = duration;
    // Slight orbital pull-out when flying across opposite sides of Earth so camera never clips inside globe
    const sep = this.fromPos.distanceTo(this.toPos);
    this.arcLift = Math.min(0.85, sep * 0.22);
    this.active = true;
  }

  cancel() {
    this.active = false;
  }

  update(dt) {
    if (!this.active) return;
    this.elapsed += dt;
    const rawT = Math.min(1, this.elapsed / this.duration);
    // Smooth quintic ease-in-out
    const t =
      rawT < 0.5
        ? 16 * rawT * rawT * rawT * rawT * rawT
        : 1 - Math.pow(-2 * rawT + 2, 5) / 2;

    // Interpolate along spherical-ish orbital path to prevent clipping through Earth
    const lerped = new THREE.Vector3().lerpVectors(this.fromPos, this.toPos, t);
    const fromR = this.fromPos.length();
    const toR = this.toPos.length();
    const desiredR = THREE.MathUtils.lerp(fromR, toR, t) + Math.sin(t * Math.PI) * this.arcLift;
    if (lerped.lengthSq() > 1e-6) {
      lerped.normalize().multiplyScalar(Math.max(1.26, desiredR));
    }

    this.camera.position.copy(lerped);
    this.controls.target.lerpVectors(this.fromTarget, this.toTarget, t);

    if (rawT >= 1) {
      this.camera.position.copy(this.toPos);
      this.controls.target.copy(this.toTarget);
      this.active = false;
    }
  }
}

// DOM references
const canvas = document.getElementById('scene');
const bootBar = document.getElementById('boot-bar');
const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');
const perfBadge = document.getElementById('perf-badge');
const coordsReadout = document.getElementById('coords-readout');

const ipDisplay = document.getElementById('ip-display');
const copyBtn = document.getElementById('copy-ip-btn');
const locationDisplay = document.getElementById('location-display');
const ispDisplay = document.getElementById('isp-display');
const tzDisplay = document.getElementById('tz-display');
const sourceDisplay = document.getElementById('source-display');

const btnRecenter = document.getElementById('btn-recenter');
const btnViewMode = document.getElementById('btn-view-mode');
const btnDayNight = document.getElementById('btn-day-night');
const btnSpin = document.getElementById('btn-spin');
const btnTeleportToggle = document.getElementById('btn-teleport');
const teleportPanel = document.getElementById('teleport-panel');
const ipForm = document.getElementById('ip-form');
const ipInput = document.getElementById('ip-input');
const ipError = document.getElementById('ip-error');
const presetContainer = document.getElementById('preset-chips');
const btnMyIP = document.getElementById('btn-my-ip');

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// 1. Setup Three.js Renderer & Scene
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
  alpha: false,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#03060e');

const camera = new THREE.PerspectiveCamera(
  40,
  window.innerWidth / window.innerHeight,
  0.02,
  120
);

// Start camera facing the user's approximate timezone longitude for zero-latency continuity
const tzHint = buildTimezoneFallback();
const initialDir = latLonToVector3(tzHint.lat * 0.4, tzHint.lon, 3.1);
camera.position.copy(initialDir);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.enablePan = false;
controls.minDistance = 1.32;
controls.maxDistance = 5.4;
controls.rotateSpeed = 0.58;
controls.zoomSpeed = 0.85;
controls.autoRotate = false;
controls.autoRotateSpeed = 0.35;

const flight = new CameraFlight(camera, controls);
controls.addEventListener('start', () => {
  flight.cancel();
  if (state.autoSpin) {
    state.autoSpin = false;
    controls.autoRotate = false;
    btnSpin.classList.remove('is-active');
  }
});

// Lighting tailored to make the 3D beveled IP monolith gleam from every orbit angle
const sunDir = getSunDirection();
const sunLight = new THREE.DirectionalLight('#fff4de', 2.8);
sunLight.position.copy(sunDir).multiplyScalar(8);
scene.add(sunLight);

const rimLight = new THREE.DirectionalLight('#38bdf8', 2.0);
rimLight.position.copy(sunDir).multiplyScalar(-6).add(new THREE.Vector3(0, 5, 0));
scene.add(rimLight);

const accentLight = new THREE.DirectionalLight('#fbbf24', 1.1);
accentLight.position.set(4, 6, 5);
scene.add(accentLight);

const fillLight = new THREE.HemisphereLight('#7dd3fc', '#0b1629', 1.15);
scene.add(fillLight);

// 2. Mount 3D Objects
const starfield = buildStarfield();
scene.add(starfield);

const earth = new EarthSystem();
scene.add(earth.root);

const monolith = new IPMonolith();
scene.add(monolith.root);

// App state
const state = {
  viewMode: 'hero', // 'hero' | 'closeup'
  dayNight: true,
  autoSpin: false,
  visitorRecord: null,
  activeRecord: null,
  firstFrameRecorded: false,
};

function updateHUD(record, geoElapsedMs = null) {
  ipDisplay.textContent = record.ip;
  const locParts = [record.city, record.region, record.country].filter(
    (v, i, arr) => v && arr.indexOf(v) === i
  );
  locationDisplay.textContent = locParts.join(' · ');
  ispDisplay.textContent = [record.asn, record.isp].filter(Boolean).join(' · ') || 'Public Network';
  tzDisplay.textContent = record.timezone || 'UTC';
  coordsReadout.textContent = formatCoord(record.lat, record.lon);

  if (record.source === 'preset') {
    statusDot.dataset.state = 'demo';
    statusText.textContent = 'ORBITAL PRESET';
    sourceDisplay.textContent = 'Preset Beacon';
  } else if (record.source === 'fallback') {
    statusDot.dataset.state = 'warn';
    statusText.textContent = 'TIMEZONE ESTIMATE';
    sourceDisplay.textContent = 'Offline Fallback';
  } else {
    statusDot.dataset.state = 'live';
    statusText.textContent = 'LIVE GEOLOCATION LOCK';
    sourceDisplay.textContent = record.provider || 'GeoIP';
  }

  if (geoElapsedMs !== null) {
    const totalMs = Math.round(performance.now() - bootStart);
    perfBadge.textContent = `RENDER ${totalMs}ms`;
  }
}

function applyRecord(record, { fly = true, duration = 1.25, geoMs = null } = {}) {
  state.activeRecord = record;
  monolith.setLocationAndIP(record.ip, record.lat, record.lon);
  earth.setTargetLocation(record.lat, record.lon);
  updateHUD(record, geoMs);

  // Highlight active preset chip if any
  for (const btn of presetContainer.querySelectorAll('.chip')) {
    btn.classList.toggle('is-active', btn.dataset.presetId === record.id);
  }
  btnMyIP.classList.toggle(
    'is-active',
    Boolean(state.visitorRecord && record.ip === state.visitorRecord.ip && record.source !== 'preset')
  );

  if (fly) {
    const pose = monolith.getHeroCameraPose(state.viewMode);
    flight.flyTo(pose.position, pose.target, prefersReducedMotion ? 0.35 : duration);
  }
}

// Populate preset location chips
for (const preset of PRESET_LOCATIONS) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'chip';
  btn.textContent = preset.label;
  btn.dataset.presetId = preset.id;
  btn.addEventListener('click', () => {
    ipError.textContent = '';
    applyRecord({ ...preset, source: 'preset' }, { fly: true, duration: 1.25 });
  });
  presetContainer.appendChild(btn);
}

// Button handlers
copyBtn.addEventListener('click', async () => {
  if (!state.activeRecord) return;
  try {
    await navigator.clipboard.writeText(state.activeRecord.ip);
    copyBtn.textContent = 'COPIED';
    setTimeout(() => {
      copyBtn.textContent = 'COPY';
    }, 1400);
  } catch {
    copyBtn.textContent = 'DONE';
    setTimeout(() => {
      copyBtn.textContent = 'COPY';
    }, 1000);
  }
});

btnRecenter.addEventListener('click', () => {
  if (!state.activeRecord) return;
  const pose = monolith.getHeroCameraPose(state.viewMode);
  flight.flyTo(pose.position, pose.target, prefersReducedMotion ? 0.3 : 1.0);
});

btnViewMode.addEventListener('click', () => {
  state.viewMode = state.viewMode === 'hero' ? 'closeup' : 'hero';
  btnViewMode.textContent = state.viewMode === 'closeup' ? 'Orbital View' : 'Close-Up';
  btnViewMode.classList.toggle('is-active', state.viewMode === 'closeup');
  if (state.activeRecord) {
    const pose = monolith.getHeroCameraPose(state.viewMode);
    flight.flyTo(pose.position, pose.target, prefersReducedMotion ? 0.3 : 1.05);
  }
});

btnDayNight.addEventListener('click', () => {
  state.dayNight = !state.dayNight;
  earth.setDayNightMode(state.dayNight);
  btnDayNight.textContent = state.dayNight ? 'Day / Night' : 'Full Lit';
  btnDayNight.classList.toggle('is-active', !state.dayNight);
});

btnSpin.addEventListener('click', () => {
  state.autoSpin = !state.autoSpin;
  controls.autoRotate = state.autoSpin;
  btnSpin.classList.toggle('is-active', state.autoSpin);
  if (state.autoSpin) flight.cancel();
});

btnTeleportToggle.addEventListener('click', () => {
  const open = teleportPanel.classList.toggle('is-open');
  btnTeleportToggle.classList.toggle('is-active', open);
  btnTeleportToggle.setAttribute('aria-expanded', String(open));
  if (open) ipInput.focus();
});

btnMyIP.addEventListener('click', async () => {
  ipError.textContent = '';
  if (state.visitorRecord) {
    applyRecord(state.visitorRecord, { fly: true, duration: 1.15 });
    return;
  }
  statusDot.dataset.state = 'loading';
  statusText.textContent = 'LOCATING IP…';
  const rec = await resolveGeoIP();
  state.visitorRecord = rec;
  applyRecord(rec, { fly: true, duration: 1.15 });
});

ipForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const value = ipInput.value.trim();
  ipError.textContent = '';

  if (!value) {
    ipError.textContent = 'Enter an IPv4 or IPv6 address.';
    return;
  }
  if (!isValidIPInput(value)) {
    ipError.textContent = 'Invalid IP format (e.g. 8.8.8.8 or 2001:4860:4860::8888).';
    return;
  }

  statusDot.dataset.state = 'loading';
  statusText.textContent = `TRACING ${value}…`;
  try {
    const t0 = performance.now();
    const record = await resolveGeoIP(value, 2800);
    applyRecord(record, { fly: true, duration: 1.3, geoMs: performance.now() - t0 });
  } catch (err) {
    ipError.textContent = err.message || 'Lookup failed. Check network or try a preset.';
    if (state.activeRecord) updateHUD(state.activeRecord);
  }
});

// Keyboard shortcuts (ignored when typing in input)
window.addEventListener('keydown', (e) => {
  if (document.activeElement === ipInput) return;
  if (e.key === 'r' || e.key === 'R') btnRecenter.click();
  if (e.key === 'c' || e.key === 'C') btnViewMode.click();
  if (e.key === ' ') {
    e.preventDefault();
    btnSpin.click();
  }
});

// Responsive resize
window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
});

// 3. Render Loop (starts IMMEDIATELY before async fetches!)
let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  flight.update(dt);
  controls.update();
  earth.update(dt);
  monolith.update(dt);
  starfield.material.uniforms.uTime.value += dt;

  renderer.render(scene, camera);

  if (!state.firstFrameRecorded) {
    state.firstFrameRecorded = true;
    const ms = Math.round(performance.now() - bootStart);
    perfBadge.textContent = `1ST FRAME ${ms}ms`;
    bootBar.classList.add('is-done');
  }
}
requestAnimationFrame(animate);

// 4. Parallel Decoupled Hydration: World Geography + Visitor GeoIP
function bootstrap() {
  // Hydrate Earth geography the instant world-110m.json arrives
  earlyWorldPromise.then((topo) => {
    if (topo) earth.applyWorldTopology(topo);
  });

  // Erect the standing 3D IP Monolith the instant GeoIP resolves (no waiting on other tasks)
  earlyGeoPromise.then(({ record, isVisitor }) => {
    if (isVisitor) state.visitorRecord = record;
    applyRecord(record, {
      fly: true,
      duration: 1.25,
      geoMs: performance.now() - earlyGeoStart,
    });
  });

  // Expose lightweight inspection hook for automated verification
  window.__IP_MONOLITH__ = {
    getState: () => ({
      ip: state.activeRecord?.ip,
      lat: state.activeRecord?.lat,
      lon: state.activeRecord?.lon,
      viewMode: state.viewMode,
      bootMs: Math.round(performance.now() - bootStart),
      monolithVisible: monolith.root.visible,
    }),
    selectPreset: (id) => {
      const p = PRESET_LOCATIONS.find((x) => x.id === id);
      if (p) applyRecord({ ...p, source: 'preset' }, { fly: true, duration: 0.4 });
    },
    setViewMode: (mode) => {
      state.viewMode = mode === 'closeup' ? 'closeup' : 'hero';
      btnViewMode.textContent = state.viewMode === 'closeup' ? 'Orbital View' : 'Close-Up';
      btnViewMode.classList.toggle('is-active', state.viewMode === 'closeup');
      if (state.activeRecord) {
        const pose = monolith.getHeroCameraPose(state.viewMode);
        flight.flyTo(pose.position, pose.target, 0.35);
      }
    },
  };
}

bootstrap();
