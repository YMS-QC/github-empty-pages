/**
 * Multi-provider parallel GeoIP resolver for static GitHub Pages.
 * Races multiple CORS-friendly HTTPS GeoIP endpoints with strict timeout (<2.2s)
 * and falls back gracefully to timezone-estimated coordinates if offline/blocked.
 */

export const PRESET_LOCATIONS = [
  {
    id: 'tokyo',
    label: 'Tokyo',
    ip: '203.0.113.81',
    lat: 35.6762,
    lon: 139.6503,
    city: 'Tokyo',
    region: 'Kanto',
    country: 'Japan',
    countryCode: 'JP',
    isp: 'APNIC Orbital Relay',
    timezone: 'Asia/Tokyo',
  },
  {
    id: 'shanghai',
    label: 'Shanghai',
    ip: '198.51.100.21',
    lat: 31.2304,
    lon: 121.4737,
    city: 'Shanghai',
    region: 'Shanghai',
    country: 'China',
    countryCode: 'CN',
    isp: 'East Asia Backbone Node',
    timezone: 'Asia/Shanghai',
  },
  {
    id: 'london',
    label: 'London',
    ip: '192.0.2.44',
    lat: 51.5074,
    lon: -0.1278,
    city: 'London',
    region: 'England',
    country: 'United Kingdom',
    countryCode: 'GB',
    isp: 'LINX Core Exchange',
    timezone: 'Europe/London',
  },
  {
    id: 'nyc',
    label: 'New York',
    ip: '198.51.100.74',
    lat: 40.7128,
    lon: -74.006,
    city: 'New York',
    region: 'New York',
    country: 'United States',
    countryCode: 'US',
    isp: 'North Atlantic IXP',
    timezone: 'America/New_York',
  },
  {
    id: 'reykjavik',
    label: 'Reykjavik',
    ip: '2001:db8:64:21::a1',
    lat: 64.1466,
    lon: -21.9426,
    city: 'Reykjavik',
    region: 'Capital Region',
    country: 'Iceland',
    countryCode: 'IS',
    isp: 'Nordic IPv6 Beacon',
    timezone: 'Atlantic/Reykjavik',
  },
  {
    id: 'sydney',
    label: 'Sydney',
    ip: '203.0.113.151',
    lat: -33.8688,
    lon: 151.2093,
    city: 'Sydney',
    region: 'New South Wales',
    country: 'Australia',
    countryCode: 'AU',
    isp: 'Southern Cross Gateway',
    timezone: 'Australia/Sydney',
  },
];

const TIMEZONE_FALLBACKS = {
  'Asia/Shanghai': { city: 'Shanghai', country: 'China', countryCode: 'CN', lat: 31.2304, lon: 121.4737 },
  'Asia/Chongqing': { city: 'Chongqing', country: 'China', countryCode: 'CN', lat: 29.563, lon: 106.5516 },
  'Asia/Hong_Kong': { city: 'Hong Kong', country: 'China', countryCode: 'HK', lat: 22.3193, lon: 114.1694 },
  'Asia/Taipei': { city: 'Taipei', country: 'Taiwan', countryCode: 'TW', lat: 25.033, lon: 121.5654 },
  'Asia/Tokyo': { city: 'Tokyo', country: 'Japan', countryCode: 'JP', lat: 35.6762, lon: 139.6503 },
  'Asia/Seoul': { city: 'Seoul', country: 'South Korea', countryCode: 'KR', lat: 37.5665, lon: 126.978 },
  'Asia/Singapore': { city: 'Singapore', country: 'Singapore', countryCode: 'SG', lat: 1.3521, lon: 103.8198 },
  'Europe/London': { city: 'London', country: 'United Kingdom', countryCode: 'GB', lat: 51.5074, lon: -0.1278 },
  'Europe/Paris': { city: 'Paris', country: 'France', countryCode: 'FR', lat: 48.8566, lon: 2.3522 },
  'Europe/Berlin': { city: 'Berlin', country: 'Germany', countryCode: 'DE', lat: 52.52, lon: 13.405 },
  'America/New_York': { city: 'New York', country: 'United States', countryCode: 'US', lat: 40.7128, lon: -74.006 },
  'America/Los_Angeles': { city: 'San Francisco', country: 'United States', countryCode: 'US', lat: 37.7749, lon: -122.4194 },
  'America/Chicago': { city: 'Chicago', country: 'United States', countryCode: 'US', lat: 41.8781, lon: -87.6298 },
  'America/Sao_Paulo': { city: 'São Paulo', country: 'Brazil', countryCode: 'BR', lat: -23.5505, lon: -46.6333 },
  'Australia/Sydney': { city: 'Sydney', country: 'Australia', countryCode: 'AU', lat: -33.8688, lon: 151.2093 },
};

function isValidCoord(lat, lon) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180 &&
    !(lat === 0 && lon === 0)
  );
}

function normalizeRecord(raw, provider) {
  const lat = Number(raw.lat);
  const lon = Number(raw.lon);
  const ip = typeof raw.ip === 'string' ? raw.ip.trim() : '';

  if (!ip || !isValidCoord(lat, lon)) {
    throw new Error(`Invalid GeoIP payload from ${provider}`);
  }

  return {
    ip,
    lat,
    lon,
    city: raw.city || 'Unknown City',
    region: raw.region || '',
    country: raw.country || 'Earth',
    countryCode: raw.countryCode || '',
    isp: raw.isp || 'Public Network',
    asn: raw.asn || '',
    timezone: raw.timezone || '',
    provider,
    source: 'live',
  };
}

async function fetchJsonWithTimeout(url, timeoutMs, signal) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onParentAbort = () => controller.abort();
  signal?.addEventListener('abort', onParentAbort, { once: true });

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onParentAbort);
  }
}

function getProvidersForIP(targetIP) {
  const encoded = targetIP ? encodeURIComponent(targetIP.trim()) : '';

  return [
    {
      name: 'ipinfo.io',
      url: encoded ? `https://ipinfo.io/${encoded}/json` : 'https://ipinfo.io/json',
      parse: (d) => {
        if (!d.loc || typeof d.loc !== 'string') throw new Error('No loc from ipinfo.io');
        const [latStr, lonStr] = d.loc.split(',');
        const asnMatch = typeof d.org === 'string' ? d.org.match(/^(AS\d+)\s+(.*)$/) : null;
        return normalizeRecord(
          {
            ip: d.ip,
            lat: Number(latStr),
            lon: Number(lonStr),
            city: d.city,
            region: d.region,
            country: d.country,
            countryCode: d.country,
            isp: asnMatch ? asnMatch[2] : d.org,
            asn: asnMatch ? asnMatch[1] : '',
            timezone: d.timezone,
          },
          'ipinfo.io'
        );
      },
    },
    {
      name: 'ip.sb',
      url: encoded ? `https://api.ip.sb/geoip/${encoded}` : 'https://api.ip.sb/geoip',
      parse: (d) =>
        normalizeRecord(
          {
            ip: d.ip,
            lat: d.latitude,
            lon: d.longitude,
            city: d.city,
            region: d.region,
            country: d.country,
            countryCode: d.country_code,
            isp: d.organization || d.isp,
            asn: d.asn ? `AS${d.asn}` : '',
            timezone: d.timezone,
          },
          'api.ip.sb'
        ),
    },
    {
      name: 'geojs.io',
      url: encoded
        ? `https://get.geojs.io/v1/ip/geo/${encoded}.json`
        : 'https://get.geojs.io/v1/ip/geo.json',
      parse: (d) =>
        normalizeRecord(
          {
            ip: d.ip,
            lat: d.latitude,
            lon: d.longitude,
            city: d.city,
            region: d.region,
            country: d.country,
            countryCode: d.country_code,
            isp: d.organization_name || d.organization,
            asn: d.asn ? `AS${d.asn}` : '',
            timezone: d.timezone,
          },
          'geojs.io'
        ),
    },
    {
      name: 'ipwho.is',
      url: encoded ? `https://ipwho.is/${encoded}` : 'https://ipwho.is/',
      parse: (d) => {
        if (d.success === false) throw new Error(d.message || 'ipwho.is rejected');
        return normalizeRecord(
          {
            ip: d.ip,
            lat: d.latitude,
            lon: d.longitude,
            city: d.city,
            region: d.region,
            country: d.country,
            countryCode: d.country_code,
            isp: d.connection?.isp || d.connection?.org,
            asn: d.connection?.asn ? `AS${d.connection.asn}` : '',
            timezone: d.timezone?.id,
          },
          'ipwho.is'
        );
      },
    },
    {
      name: 'ipapi.co',
      url: encoded ? `https://ipapi.co/${encoded}/json/` : 'https://ipapi.co/json/',
      parse: (d) => {
        if (d.error) throw new Error(d.reason || 'ipapi.co error');
        return normalizeRecord(
          {
            ip: d.ip,
            lat: d.latitude,
            lon: d.longitude,
            city: d.city,
            region: d.region,
            country: d.country_name,
            countryCode: d.country_code,
            isp: d.org,
            asn: d.asn || '',
            timezone: d.timezone,
          },
          'ipapi.co'
        );
      },
    },
  ];
}

/**
 * Estimates a plausible regional coordinate from the browser timezone
 * so first-paint and offline fallback still anchor cleanly to the user's part of Earth.
 */
export function buildTimezoneFallback() {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai';
  const match = TIMEZONE_FALLBACKS[tz];
  if (match) {
    return {
      ip: '127.0.0.1',
      ...match,
      region: '',
      isp: 'Offline / Blocked GeoIP (Timezone Estimate)',
      asn: '',
      timezone: tz,
      provider: 'local-tz',
      source: 'fallback',
    };
  }

  // Approximate longitude from UTC offset (-offsetMin / 60 * 15°)
  const offsetHours = -new Date().getTimezoneOffset() / 60;
  const estLon = Math.max(-180, Math.min(180, offsetHours * 15));
  return {
    ip: '127.0.0.1',
    lat: 30,
    lon: estLon,
    city: 'Local Orbit',
    region: '',
    country: 'Timezone Estimate',
    countryCode: '',
    isp: 'Offline / Blocked GeoIP',
    asn: '',
    timezone: tz,
    provider: 'local-tz',
    source: 'fallback',
  };
}

/**
 * Races multiple GeoIP providers in parallel and returns the first valid response.
 */
export async function resolveGeoIP(targetIP = '', timeoutMs = 2200) {
  const raceAbort = new AbortController();
  const providers = getProvidersForIP(targetIP);

  const tasks = providers.map(async (p) => {
    const json = await fetchJsonWithTimeout(p.url, timeoutMs, raceAbort.signal);
    const result = p.parse(json);
    raceAbort.abort(); // Cancel slower racers immediately
    return result;
  });

  try {
    return await Promise.any(tasks);
  } catch {
    if (targetIP) {
      throw new Error(`Unable to resolve geolocation for "${targetIP}"`);
    }
    return buildTimezoneFallback();
  }
}

export function isValidIPInput(value) {
  const s = value.trim();
  // IPv4
  const ipv4 =
    /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
  // Compact/full IPv6 check
  const ipv6 = /^[0-9a-fA-F:]{2,39}$/.test(s) && s.includes(':');
  return ipv4.test(s) || ipv6;
}
