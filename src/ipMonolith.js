import * as THREE from 'three';
import { EARTH_RADIUS, getSurfaceBasis, latLonToVector3 } from './geo.js';
import { getGlyph3D } from './glyph3d.js';

function createRadialGlowTexture(innerColor, midColor) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, innerColor);
  g.addColorStop(0.28, midColor);
  g.addColorStop(0.62, 'rgba(56, 189, 248, 0.09)');
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSegmentedRingGeometry(innerR, outerR, segments = 64) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerR, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const geom = new THREE.ShapeGeometry(shape, segments);
  geom.rotateX(-Math.PI / 2);
  return geom;
}

function splitIPIntoRows(ip) {
  const clean = (ip || '0.0.0.0').trim().toUpperCase();
  if (clean.length <= 16) return [clean];
  // Split IPv6 gracefully near the midpoint at a colon
  const mid = Math.floor(clean.length / 2);
  let splitIdx = clean.lastIndexOf(':', mid + 2);
  if (splitIdx < 4) splitIdx = clean.indexOf(':', mid - 2);
  if (splitIdx > 0 && splitIdx < clean.length - 1) {
    return [clean.slice(0, splitIdx + 1), clean.slice(splitIdx + 1)];
  }
  return [clean.slice(0, mid), clean.slice(mid)];
}

export class IPMonolith {
  constructor() {
    this.root = new THREE.Group();
    this.root.visible = false;

    this.currentLat = 0;
    this.currentLon = 0;
    this.currentIP = '';

    // Shared high-craft PBR materials for the extruded 3D IP letters
    this.faceMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#fffbeb'),
      emissive: new THREE.Color('#f59e0b'),
      emissiveIntensity: 1.05,
      metalness: 0.18,
      roughness: 0.22,
    });

    this.sideMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#1e3a5f'),
      emissive: new THREE.Color('#0284c7'),
      emissiveIntensity: 0.42,
      metalness: 0.72,
      roughness: 0.24,
    });

    this.glyphMaterials = [this.faceMaterial, this.sideMaterial];

    this.plinthMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#0f1d33'),
      emissive: new THREE.Color('#0369a1'),
      emissiveIntensity: 0.35,
      metalness: 0.88,
      roughness: 0.22,
    });

    this.accentStripMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#fbbf24'),
      transparent: true,
      opacity: 0.92,
    });

    this.cyanLineMaterial = new THREE.LineBasicMaterial({
      color: new THREE.Color('#38bdf8'),
      transparent: true,
      opacity: 0.72,
    });

    this.glowTex = createRadialGlowTexture(
      'rgba(255, 244, 214, 0.95)',
      'rgba(245, 158, 11, 0.38)'
    );

    this.dynamicGroup = new THREE.Group();
    this.root.add(this.dynamicGroup);

    this.glyphEntries = [];
    this.revealTime = 0;
    this.elapsed = 0;

    this._buildAnchorPad();
  }

  _buildAnchorPad() {
    this.padGroup = new THREE.Group();
    this.root.add(this.padGroup);

    // Surface glow pool illuminating the continent directly underneath
    const groundGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.22, 0.22),
      new THREE.MeshBasicMaterial({
        map: this.glowTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.72,
      })
    );
    groundGlow.rotation.x = -Math.PI / 2;
    groundGlow.position.y = 0.0025;
    this.padGroup.add(groundGlow);

    // Ground-zero coordinate core beacon
    const corePin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.005, 0.013, 0.012, 24),
      new THREE.MeshBasicMaterial({ color: '#fef3c7' })
    );
    corePin.position.y = 0.006;
    this.padGroup.add(corePin);

    // Vertical optical anchor laser rising cleanly into the underside of the IP plinth
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#fbbf24',
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.anchorBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0026, 0.0055, 0.052, 16),
      beamMat
    );
    this.anchorBeam.position.y = 0.029;
    this.padGroup.add(this.anchorBeam);

    // Outer translucent energy sheath around the anchor beam
    const sheath = new THREE.Mesh(
      new THREE.CylinderGeometry(0.01, 0.017, 0.048, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    sheath.position.y = 0.027;
    this.padGroup.add(sheath);

    // Precision inner ring
    const innerRing = new THREE.Mesh(
      createSegmentedRingGeometry(0.024, 0.029, 48),
      new THREE.MeshBasicMaterial({
        color: '#fbbf24',
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    innerRing.position.y = 0.0032;
    this.padGroup.add(innerRing);

    // Rotating dashed orbital compass reticle
    this.reticleGroup = new THREE.Group();
    this.reticleGroup.position.y = 0.0038;
    const reticleArcCount = 4;
    for (let i = 0; i < reticleArcCount; i++) {
      const start = (i * Math.PI) / 2 + 0.16;
      const end = ((i + 1) * Math.PI) / 2 - 0.16;
      const pts = [];
      const steps = 16;
      const r = 0.056;
      for (let s = 0; s <= steps; s++) {
        const a = start + (s / steps) * (end - start);
        pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
      }
      const arcGeom = new THREE.BufferGeometry().setFromPoints(pts);
      this.reticleGroup.add(new THREE.Line(arcGeom, this.cyanLineMaterial));
    }

    // 4 cardinal crosshair ticks on the surface
    const tickPts = [];
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      tickPts.push(
        new THREE.Vector3(Math.cos(a) * 0.044, 0, Math.sin(a) * 0.044),
        new THREE.Vector3(Math.cos(a) * 0.072, 0, Math.sin(a) * 0.072)
      );
    }
    const tickGeom = new THREE.BufferGeometry().setFromPoints(tickPts);
    this.reticleGroup.add(new THREE.LineSegments(tickGeom, this.cyanLineMaterial));
    this.padGroup.add(this.reticleGroup);

    // Dual expanding ground shockwaves
    this.pulseRings = [];
    for (let i = 0; i < 2; i++) {
      const ring = new THREE.Mesh(
        createSegmentedRingGeometry(0.036, 0.041, 48),
        new THREE.MeshBasicMaterial({
          color: i === 0 ? '#fbbf24' : '#38bdf8',
          transparent: true,
          opacity: 0.7,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      ring.position.y = 0.0035;
      ring.userData.phase = i * 0.5;
      this.padGroup.add(ring);
      this.pulseRings.push(ring);
    }

    // Soft elongated bloom halo standing behind the IP text
    const haloMat = new THREE.SpriteMaterial({
      map: this.glowTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.28,
    });
    this.haloSprite = new THREE.Sprite(haloMat);
    this.haloSprite.position.set(0, 0.13, -0.025);
    this.haloSprite.scale.set(0.68, 0.24, 1);
    this.padGroup.add(this.haloSprite);
  }

  /**
   * Positions and builds the standing 3D IP Monolith directly on (lat, lon).
   */
  setLocationAndIP(ip, lat, lon) {
    this.currentIP = ip;
    this.currentLat = lat;
    this.currentLon = lon;

    // Position on Earth's surface
    const pos = latLonToVector3(lat, lon, EARTH_RADIUS);
    this.root.position.copy(pos);

    // Orient tangent frame: +X = East, +Y = Radial Outward (Skyward), +Z = South
    const { east, up, south } = getSurfaceBasis(lat, lon);
    const basis = new THREE.Matrix4().makeBasis(east, up, south);
    this.root.quaternion.setFromRotationMatrix(basis);

    this._rebuildIPGeometry(ip);
    this.root.visible = true;
    this.revealTime = 0;
  }

  _clearDynamic() {
    while (this.dynamicGroup.children.length > 0) {
      const child = this.dynamicGroup.children.pop();
      // Do not dispose cached glyph geometries; dispose only bespoke plinth geometries
      if (child.userData?.disposeGeometry && child.geometry) {
        child.geometry.dispose();
      }
    }
    this.glyphEntries = [];
  }

  _rebuildIPGeometry(ip) {
    this._clearDynamic();

    const rows = splitIPIntoRows(ip);
    const isMultiRow = rows.length > 1;
    const maxLen = Math.max(...rows.map((r) => r.length));

    // Scale glyph height cleanly based on string length so it looks monumental yet balanced
    const charScale = isMultiRow
      ? Math.min(0.064, 0.56 / Math.max(maxLen * 0.72, 6))
      : Math.min(0.095, 0.64 / Math.max(maxLen * 0.72, 6));

    const letterSpacing = 0.135;
    const baseElevation = 0.068;
    const rowGap = charScale * 1.28;
    // Curvature radius hugging Earth's horizon
    const arcRadius = EARTH_RADIUS + baseElevation;

    let widestRowSpan = 0;
    let glyphIndex = 0;

    rows.forEach((rowText, rowIdx) => {
      // Top row sits higher when stacked (IPv6)
      const rowYOffset = isMultiRow ? (rows.length - 1 - rowIdx) * rowGap : 0;

      // Measure total advance width in unscaled glyph units
      const items = [];
      let totalWidth = 0;
      for (let i = 0; i < rowText.length; i++) {
        const ch = rowText[i];
        const entry = getGlyph3D(ch);
        items.push({ ch, entry, xOffset: totalWidth });
        totalWidth += entry.width + (i < rowText.length - 1 ? letterSpacing : 0);
      }

      const worldSpan = totalWidth * charScale;
      if (worldSpan > widestRowSpan) widestRowSpan = worldSpan;

      for (const item of items) {
        const mesh = new THREE.Mesh(item.entry.geometry, this.glyphMaterials);

        // Center each character horizontally along the curved horizon arc
        const centerUnscaledX = item.xOffset + item.entry.width * 0.5 - totalWidth * 0.5;
        const arcX = centerUnscaledX * charScale;
        const angle = arcX / arcRadius;

        const targetX = arcRadius * Math.sin(angle);
        const targetY =
          baseElevation + rowYOffset + arcRadius * (Math.cos(angle) - 1);

        // Anchor each glyph in a pivot group positioned at its bottom center along the arc
        const pivot = new THREE.Group();
        pivot.position.set(targetX, targetY, 0);
        pivot.rotation.z = -angle;

        // Offset mesh so its horizontal center sits at pivot x = 0 and baseline at y = 0
        mesh.scale.setScalar(charScale);
        mesh.position.set(-item.entry.width * 0.5 * charScale, 0, 0);
        pivot.add(mesh);

        // Subtle glowing cyan edge highlight on the front contour
        this.dynamicGroup.add(pivot);

        this.glyphEntries.push({
          pivot,
          targetY,
          index: glyphIndex++,
        });
      }
    });

    // Build curved architectural titanium pedestal rail right under the IP characters
    const plinthSpan = Math.max(widestRowSpan + 0.08, 0.26);
    const halfAngle = (plinthSpan * 0.5) / arcRadius;
    const segments = 24;

    const railCurvePts = [];
    for (let i = 0; i <= segments; i++) {
      const a = -halfAngle + (i / segments) * halfAngle * 2;
      railCurvePts.push(
        new THREE.Vector3(
          arcRadius * Math.sin(a),
          baseElevation - 0.011 + arcRadius * (Math.cos(a) - 1),
          0
        )
      );
    }

    const railCurve = new THREE.CatmullRomCurve3(railCurvePts);
    const railGeom = new THREE.TubeGeometry(railCurve, 28, 0.0085, 8, false);
    const railMesh = new THREE.Mesh(railGeom, this.plinthMaterial);
    railMesh.scale.set(1, 0.55, 1.9);
    railMesh.userData.disposeGeometry = true;
    this.dynamicGroup.add(railMesh);

    // Illuminated amber telemetry strip along the front top edge of the plinth
    const stripPts = railCurvePts.map((p) => new THREE.Vector3(p.x, p.y + 0.006, 0.014));
    const stripCurve = new THREE.CatmullRomCurve3(stripPts);
    const stripGeom = new THREE.TubeGeometry(stripCurve, 28, 0.0022, 6, false);
    const stripMesh = new THREE.Mesh(stripGeom, this.accentStripMaterial);
    stripMesh.userData.disposeGeometry = true;
    this.dynamicGroup.add(stripMesh);

    // Flank micro-struts anchoring the curved plinth to the Earth's surface
    const strutAngles = [-halfAngle * 0.78, halfAngle * 0.78];
    for (const a of strutAngles) {
      const topX = arcRadius * Math.sin(a);
      const topY = baseElevation - 0.012 + arcRadius * (Math.cos(a) - 1);
      const surfX = EARTH_RADIUS * Math.sin(a);
      const surfY = EARTH_RADIUS * (Math.cos(a) - 1);
      const strutPts = [
        new THREE.Vector3(surfX, surfY, 0),
        new THREE.Vector3(topX, topY, 0),
      ];
      const strutGeom = new THREE.BufferGeometry().setFromPoints(strutPts);
      const strutLine = new THREE.Line(strutGeom, this.cyanLineMaterial);
      strutLine.userData.disposeGeometry = true;
      this.dynamicGroup.add(strutLine);
    }

    // Adjust halo sprite scale to match IP footprint
    this.haloSprite.position.set(0, baseElevation + (isMultiRow ? rowGap * 0.9 : charScale * 0.55), -0.03);
    this.haloSprite.scale.set(Math.max(plinthSpan * 1.35, 0.5), isMultiRow ? 0.34 : 0.24, 1);
  }

  /**
   * Returns a recommended world-space camera position & target for cinematic framing
   * of the standing 3D IP Monolith.
   */
  getHeroCameraPose(mode = 'hero') {
    const { east, up, south } = getSurfaceBasis(this.currentLat, this.currentLon);
    const surfacePos = latLonToVector3(this.currentLat, this.currentLon, EARTH_RADIUS);

    if (mode === 'closeup') {
      // Dramatic low-altitude architectural 3/4 view showing 3D extrusion depth & Earth horizon
      const camPos = surfacePos
        .clone()
        .addScaledVector(up, 0.34)
        .addScaledVector(south, 0.62)
        .addScaledVector(east, 0.22);
      const target = surfacePos.clone().addScaledVector(up, 0.095);
      return { position: camPos, target };
    }

    // Hero orbital view: full glowing Earth + atmosphere halo framed cleanly with bold 3D IP Monolith
    const camPos = surfacePos
      .clone()
      .addScaledVector(up, 1.85)
      .addScaledVector(south, 1.18)
      .addScaledVector(east, 0.34);
    const target = surfacePos.clone().multiplyScalar(0.12).addScaledVector(up, 0.04);
    return { position: camPos, target };
  }

  update(dt) {
    if (!this.root.visible) return;
    this.elapsed += dt;
    this.revealTime += dt;

    // Smoothly rotate surface compass reticle
    this.reticleGroup.rotation.y += dt * 0.45;

    // Expanding surface shockwave pulses
    for (const ring of this.pulseRings) {
      const p = (this.elapsed * 0.42 + ring.userData.phase) % 1;
      const scale = 0.8 + p * 3.1;
      ring.scale.set(scale, 1, scale);
      ring.material.opacity = (1 - p) * (1 - p) * 0.72;
    }

    // Subtle breathing on emissive IP faces + kinetic reveal overshoot
    const breathe = 0.96 + Math.sin(this.elapsed * 2.4) * 0.1;
    const flash = Math.max(0, 1 - this.revealTime * 1.8) * 1.15;
    this.faceMaterial.emissiveIntensity = breathe + flash;

    // Staggered kinetic emergence animation for each 3D glyph
    for (const item of this.glyphEntries) {
      const delay = item.index * 0.026;
      const t = THREE.MathUtils.clamp((this.revealTime - delay) / 0.48, 0, 1);
      // Smooth back-out overshoot curve
      const inv = 1 - t;
      const overshoot = 1 - inv * inv * inv + Math.sin(t * Math.PI) * 0.08 * inv;
      const scaleY = Math.max(0.01, overshoot);
      const lift = (1 - Math.min(1, t * 1.25)) * -0.036;
      item.pivot.scale.set(1, scaleY, 1);
      item.pivot.position.y = item.targetY + lift;
    }
  }
}
