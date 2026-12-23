import type { SafetyZone, SafetyZoneType } from './types.ts';

export interface ZoneVisualMeta {
  type: SafetyZoneType;
  label: string;
  shortLabel: string;
  description: string;
  strokeColor: string;
  fillColor: string;
  pinBackground: string;
  pinBorder: string;
}

export const ZONE_META: Record<SafetyZoneType, ZoneVisualMeta> = {
  blue: {
    type: 'blue',
    label: 'Blue · Safe zone',
    shortLabel: 'Safe',
    description: 'Calm anchor places where you feel steady and supported.',
    strokeColor: '#2a6f9e',
    fillColor: '#2f82b8',
    pinBackground: '#2a6f9e',
    pinBorder: '#1b4a6b',
  },
  yellow: {
    type: 'yellow',
    label: 'Yellow · Caution zone',
    shortLabel: 'Caution',
    description: 'Watch areas with routine stress or mild triggers. Slow down and check in.',
    strokeColor: '#c48f18',
    fillColor: '#e0ae2f',
    pinBackground: '#c48f18',
    pinBorder: '#87600b',
  },
  red: {
    type: 'red',
    label: 'Red · Trigger zone',
    shortLabel: 'Trigger',
    description: 'High-risk places linked to urges. Pre-plan a detour and exit route.',
    strokeColor: '#b53f37',
    fillColor: '#d9534a',
    pinBackground: '#b53f37',
    pinBorder: '#7c2721',
  },
};

export const RED_CONCENTRIC_YELLOW_MULTIPLIER = 1.6;
export const RED_CONCENTRIC_BLUE_MULTIPLIER = 2.3;

export const DEFAULT_RADIUS_BY_TYPE: Record<SafetyZoneType, number> = {
  blue: 250,
  yellow: 300,
  red: 250,
};

export const AVOIDANCE_STRATEGIES: Array<{
  id: string;
  title: string;
  detail: string;
}> = [
  {
    id: 'detour',
    title: 'Take the outer blue ring',
    detail: 'Before leaving home, pick a street or transit stop outside the yellow caution buffer.',
  },
  {
    id: 'phone_buddy',
    title: 'Call while passing through',
    detail: 'If a routine trip brings you near a yellow or red ring, stay on a Google Meet/Voice call with your support contact.',
  },
  {
    id: 'halt_pause',
    title: 'Check HALT before moving closer',
    detail: 'Hungry, Angry, Lonely, or Tired multiplies trigger intensity. Pause 3 minutes and breathe first.',
  },
  {
    id: 'exit_script',
    title: 'Keep a 10-second exit ready',
    detail: 'Decide in advance: turn around, step into the nearest Blue safe zone, and send one SOS alert if urges spike.',
  },
];

export interface ZoneDistanceEntry {
  zone: SafetyZone;
  distanceMeters: number;
  insideCore: boolean;
  insideYellowBuffer: boolean;
  insideBlueBuffer: boolean;
}

export interface ZoneEvaluationResult {
  activeLevel: SafetyZoneType | 'clear';
  insideRed: ZoneDistanceEntry[];
  insideYellow: ZoneDistanceEntry[];
  insideBlue: ZoneDistanceEntry[];
  yellowBuffers: ZoneDistanceEntry[];
  nearestRed: ZoneDistanceEntry | null;
  nearestBlue: ZoneDistanceEntry | null;
  entries: ZoneDistanceEntry[];
}

export function computeHaversineDistanceMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function formatDistanceMeters(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '—';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(Math.round(meters / 100) / 10).toFixed(1)} km`;
}

export function evaluateZonesForPosition(
  position: { lat: number; lng: number },
  zones: SafetyZone[],
  distanceFn: (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => number = computeHaversineDistanceMeters
): ZoneEvaluationResult {
  const entries: ZoneDistanceEntry[] = zones.map((zone) => {
    const distanceMeters = distanceFn(position, { lat: zone.lat, lng: zone.lng });
    const insideCore = distanceMeters <= zone.radiusMeters;
    const isRed = zone.zoneType === 'red';
    const insideYellowBuffer =
      isRed &&
      !insideCore &&
      distanceMeters <= zone.radiusMeters * RED_CONCENTRIC_YELLOW_MULTIPLIER;
    const insideBlueBuffer =
      isRed &&
      !insideCore &&
      !insideYellowBuffer &&
      distanceMeters <= zone.radiusMeters * RED_CONCENTRIC_BLUE_MULTIPLIER;
    return {
      zone,
      distanceMeters,
      insideCore,
      insideYellowBuffer,
      insideBlueBuffer,
    };
  });

  entries.sort((a, b) => a.distanceMeters - b.distanceMeters);

  const insideRed = entries.filter((e) => e.zone.zoneType === 'red' && e.insideCore);
  const insideYellow = entries.filter((e) => e.zone.zoneType === 'yellow' && e.insideCore);
  const yellowBuffers = entries.filter((e) => e.insideYellowBuffer);
  const insideBlue = entries.filter((e) => e.zone.zoneType === 'blue' && e.insideCore);

  const nearestRed = entries.find((e) => e.zone.zoneType === 'red') ?? null;
  const nearestBlue = entries.find((e) => e.zone.zoneType === 'blue') ?? null;

  let activeLevel: SafetyZoneType | 'clear' = 'clear';
  if (insideRed.length > 0) {
    activeLevel = 'red';
  } else if (insideYellow.length > 0 || yellowBuffers.length > 0) {
    activeLevel = 'yellow';
  } else if (insideBlue.length > 0) {
    activeLevel = 'blue';
  }

  return {
    activeLevel,
    insideRed,
    insideYellow,
    insideBlue,
    yellowBuffers,
    nearestRed,
    nearestBlue,
    entries,
  };
}

export const RED_ZONE_ALERT_COOLDOWN_MS = 5 * 60 * 1000;

export function detectNewlyEnteredRedZones(
  previousRedIds: Set<string>,
  currentInsideRed: ZoneDistanceEntry[],
  lastNotifiedAtByZoneId: Record<string, number>,
  nowMs: number,
  cooldownMs: number = RED_ZONE_ALERT_COOLDOWN_MS
): ZoneDistanceEntry[] {
  const newlyEntered: ZoneDistanceEntry[] = [];
  for (const entry of currentInsideRed) {
    const id = entry.zone.id;
    if (previousRedIds.has(id)) continue;
    const lastSent = lastNotifiedAtByZoneId[id];
    if (lastSent !== undefined && nowMs - lastSent < cooldownMs) continue;
    newlyEntered.push(entry);
  }
  return newlyEntered;
}

