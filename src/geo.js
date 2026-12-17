import * as THREE from 'three';

export const EARTH_RADIUS = 1.0;

/**
 * Converts geographic latitude/longitude (degrees) to 3D Cartesian coordinates
 * matching Three.js SphereGeometry's exact equirectangular UV mapping:
 *   u = (lon + 180) / 360, v = (lat + 90) / 180
 */
export function latLonToVector3(lat, lon, radius = EARTH_RADIUS, target = new THREE.Vector3()) {
  const phi = THREE.MathUtils.degToRad(lon + 180);
  const theta = THREE.MathUtils.degToRad(90 - lat);
  const sinTheta = Math.sin(theta);

  target.set(
    -radius * Math.cos(phi) * sinTheta,
    radius * Math.cos(theta),
    radius * Math.sin(phi) * sinTheta
  );
  return target;
}

/**
 * Returns a local right-handed tangent frame at (lat, lon):
 *   up    = outward surface normal (+Y of monolith)
 *   east  = local East tangent (+X of monolith, reading left-to-right)
 *   south = local South tangent (+Z of monolith, facing southern/equatorial vantage)
 */
export function getSurfaceBasis(lat, lon) {
  const up = latLonToVector3(lat, lon, 1.0).normalize();
  const worldNorth = new THREE.Vector3(0, 1, 0);

  let east = new THREE.Vector3().crossVectors(worldNorth, up);
  if (east.lengthSq() < 1e-6) {
    east.set(0, 0, -1);
  } else {
    east.normalize();
  }

  // Right-handed: east x up = south
  const south = new THREE.Vector3().crossVectors(east, up).normalize();
  return { east, up, south };
}

/**
 * Minimal zero-dependency TopoJSON decoder for world-atlas files.
 * Extracts arrays of polygon rings as [lon, lat] pairs.
 */
export function decodeTopoObject(topology, objectName) {
  const obj = topology.objects?.[objectName];
  if (!obj) return [];

  const scale = topology.transform?.scale || [1, 1];
  const translate = topology.transform?.translate || [0, 0];

  // Delta-decode all arcs once
  const decodedArcs = topology.arcs.map((arc) => {
    let x = 0;
    let y = 0;
    const coords = new Array(arc.length);
    for (let i = 0; i < arc.length; i++) {
      x += arc[i][0];
      y += arc[i][1];
      coords[i] = [x * scale[0] + translate[0], y * scale[1] + translate[1]];
    }
    return coords;
  });

  function stitchRing(arcIndices) {
    const ring = [];
    for (let i = 0; i < arcIndices.length; i++) {
      const idx = arcIndices[i];
      const arc = idx < 0 ? decodedArcs[~idx].slice().reverse() : decodedArcs[idx];
      const start = i === 0 ? 0 : 1;
      for (let j = start; j < arc.length; j++) {
        ring.push(arc[j]);
      }
    }
    return ring;
  }

  const polygons = [];

  function visitGeometry(geom) {
    if (!geom) return;
    if (geom.type === 'GeometryCollection') {
      for (const child of geom.geometries) visitGeometry(child);
    } else if (geom.type === 'Polygon') {
      polygons.push(geom.arcs.map(stitchRing));
    } else if (geom.type === 'MultiPolygon') {
      for (const poly of geom.arcs) {
        polygons.push(poly.map(stitchRing));
      }
    }
  }

  visitGeometry(obj);
  return polygons;
}

/**
 * Computes approximate subsolar direction vector in Earth-fixed coordinates
 * from the current UTC timestamp for realistic day/night terminator lighting.
 */
export function getSunDirection(date = new Date()) {
  const startOfYear = Date.UTC(date.getUTCFullYear(), 0, 0);
  const dayOfYear = (date.getTime() - startOfYear) / 86400000;
  // Solar declination approximation (degrees)
  const declination = -23.44 * Math.cos(((2 * Math.PI) / 365) * (dayOfYear + 10));
  // Subsolar longitude: 12:00 UTC => 0° lon, moving west 15°/hour
  const utcHours =
    date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  const subsolarLon = (12 - utcHours) * 15;
  return latLonToVector3(declination, subsolarLon, 1.0).normalize();
}

/**
 * Generates points along an elevated great-circle arc between two coordinates.
 */
export function createGreatCircleArcPoints(
  lat1,
  lon1,
  lat2,
  lon2,
  radius = EARTH_RADIUS,
  segments = 56
) {
  const v1 = latLonToVector3(lat1, lon1, 1.0).normalize();
  const v2 = latLonToVector3(lat2, lon2, 1.0).normalize();
  const dot = THREE.MathUtils.clamp(v1.dot(v2), -1, 1);
  const omega = Math.acos(dot);

  if (omega < 0.02) return null;

  const sinOmega = Math.sin(omega);
  // Higher arc for longer intercontinental paths
  const maxLift = 0.08 + (omega / Math.PI) * 0.34;
  const points = new Array(segments + 1);

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const a = Math.sin((1 - t) * omega) / sinOmega;
    const b = Math.sin(t * omega) / sinOmega;
    const p = new THREE.Vector3(
      v1.x * a + v2.x * b,
      v1.y * a + v2.y * b,
      v1.z * a + v2.z * b
    ).normalize();
    const lift = Math.sin(Math.PI * t) * maxLift;
    p.multiplyScalar(radius + lift);
    points[i] = p;
  }

  return points;
}

/**
 * Great-circle surface distance in km (Haversine).
 */
export function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatCoord(lat, lon) {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lonDir = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(4)}° ${latDir} · ${Math.abs(lon).toFixed(4)}° ${lonDir}`;
}
