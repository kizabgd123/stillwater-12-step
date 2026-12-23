'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useApiLoadingStatus,
  APILoadingStatus,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Bell,
  BellOff,
  BellRing,
  Compass,
  ExternalLink,
  Layers,
  MapPin,
  Navigation,
  Pencil,
  PhoneCall,
  Plus,
  Radio,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Wind,
  X,
} from 'lucide-react';
import { authFetch } from '@/lib/firebase';
import type { SafetyZone, SafetyZoneType } from '@/lib/types';
import {
  AVOIDANCE_STRATEGIES,
  computeHaversineDistanceMeters,
  DEFAULT_RADIUS_BY_TYPE,
  detectNewlyEnteredRedZones,
  evaluateZonesForPosition,
  formatDistanceMeters,
  RED_CONCENTRIC_BLUE_MULTIPLIER,
  RED_CONCENTRIC_YELLOW_MULTIPLIER,
  ZONE_META,
} from '@/lib/zones';

interface PlaceResultItem {
  id: string;
  displayName: string;
  formattedAddress: string;
  location: { lat: number; lng: number };
  rating: number | null;
  googleMapsURI: string | null;
}

interface SearchCategory {
  id: string;
  label: string;
  query: string;
}

interface ZoneDraft {
  editingId: string | null;
  name: string;
  zoneType: SafetyZoneType;
  lat: number;
  lng: number;
  radiusMeters: number;
  triggerNote: string;
  avoidancePlan: string;
}

const CATEGORIES: SearchCategory[] = [
  {
    id: 'meetings',
    label: 'Recovery meetings',
    query: 'Alcoholics Anonymous Narcotics Anonymous meeting',
  },
  {
    id: 'counseling',
    label: 'Counseling',
    query: 'counseling therapy center',
  },
  {
    id: 'centers',
    label: 'Support centers',
    query: 'recovery community support center',
  },
  {
    id: 'parks',
    label: 'Quiet parks',
    query: 'quiet park walking trail',
  },
];

const ZONE_TYPES: SafetyZoneType[] = ['red', 'yellow', 'blue'];

// Neutral starting viewport until the user shares location, selects a zone, or searches a city
const DEFAULT_CENTER = { lat: 44.7866, lng: 20.4489 };
const DEFAULT_ZOOM = 13;
const ALERTS_PREF_KEY = 'stillwater_zone_alerts_enabled';
const ALERTS_PREF_EVENT = 'stillwater:zone-alerts-pref';

interface ProximityAlertItem {
  id: string;
  zoneName: string;
  distanceMeters: number;
  triggerNote: string;
  avoidancePlan: string;
  nearestBlueName: string | null;
  nearestBlueUrl: string | null;
  nearestBlueDistance: number | null;
  isTest: boolean;
}

function subscribeAlertsPref(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(ALERTS_PREF_EVENT, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(ALERTS_PREF_EVENT, callback);
    window.removeEventListener('storage', callback);
  };
}

function readAlertsPref(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(ALERTS_PREF_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeAlertsPref(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ALERTS_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent(ALERTS_PREF_EVENT));
}

function readNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

function isQuotaError(err: unknown): boolean {
  const text = err instanceof Error ? `${err.name} ${err.message}` : String(err);
  return (
    text.includes('429') ||
    text.includes('RESOURCE_EXHAUSTED') ||
    text.includes('OVER_QUERY_LIMIT') ||
    text.includes('QuotaExceededError') ||
    text.includes('OverQuotaMapError')
  );
}

function MapApiStatusNotice() {
  const status = useApiLoadingStatus();
  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div className="callout callout-danger" role="alert">
        Unable to load Google Maps right now. Please check your connection or API key restrictions.
      </div>
    );
  }
  return null;
}

function MapCameraSync({
  targetCenter,
  targetZoom,
  triggerKey,
}: {
  targetCenter: { lat: number; lng: number } | null;
  targetZoom: number;
  triggerKey: number;
}) {
  const map = useMap();
  useEffect(() => {
    if (!map || !targetCenter || triggerKey === 0) return;
    map.panTo(targetCenter);
    map.setZoom(targetZoom);
  }, [map, targetCenter, targetZoom, triggerKey]);
  return null;
}

function ZoneCircleOverlay({
  center,
  radius,
  strokeColor,
  fillColor,
  strokeOpacity,
  fillOpacity,
  strokeWeight,
  zIndex,
  clickable = false,
  onClick,
}: {
  center: { lat: number; lng: number };
  radius: number;
  strokeColor: string;
  fillColor: string;
  strokeOpacity: number;
  fillOpacity: number;
  strokeWeight: number;
  zIndex: number;
  clickable?: boolean;
  onClick?: () => void;
}) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const onClickRef = useRef(onClick);

  useEffect(() => {
    onClickRef.current = onClick;
  }, [onClick]);

  useEffect(() => {
    if (!map || !mapsLib?.Circle) return;
    const circle = new mapsLib.Circle({
      map,
      center,
      radius,
      strokeColor,
      fillColor,
      strokeOpacity,
      fillOpacity,
      strokeWeight,
      zIndex,
      clickable,
    });
    const listener = clickable
      ? circle.addListener('click', () => {
          onClickRef.current?.();
        })
      : null;

    return () => {
      listener?.remove();
      circle.setMap(null);
    };
  }, [
    map,
    mapsLib,
    center,
    radius,
    strokeColor,
    fillColor,
    strokeOpacity,
    fillOpacity,
    strokeWeight,
    zIndex,
    clickable,
  ]);

  return null;
}

function PlaceMarker({
  place,
  isSelected,
  onSelect,
  onClose,
  onCreateZone,
}: {
  place: PlaceResultItem;
  isSelected: boolean;
  onSelect: (placeId: string) => void;
  onClose: () => void;
  onCreateZone: (place: PlaceResultItem) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={place.location}
        title={place.displayName}
        onClick={() => onSelect(place.id)}
      >
        <Pin
          background={isSelected ? '#b7742e' : '#3f6a58'}
          borderColor={isSelected ? '#8c5319' : '#2a4a3c'}
          glyphColor="#ffffff"
        />
      </AdvancedMarker>

      {isSelected && marker && (
        <InfoWindow anchor={marker} onCloseClick={onClose}>
          <div className="maps-infowindow">
            <strong style={{ fontSize: '0.94rem', color: '#1e2421' }}>
              {place.displayName}
            </strong>
            {place.formattedAddress && (
              <span style={{ fontSize: '0.8rem', color: '#535e58' }}>
                {place.formattedAddress}
              </span>
            )}
            {place.rating !== null && (
              <span style={{ fontSize: '0.78rem', color: '#8c5319', fontWeight: 700 }}>
                ★ {place.rating.toFixed(1)}
              </span>
            )}
            <button
              type="button"
              className="maps-infowindow-btn"
              onClick={() => onCreateZone(place)}
            >
              + Add as zone ring
            </button>
            {place.googleMapsURI && (
              <a
                href={place.googleMapsURI}
                target="_blank"
                rel="noopener noreferrer"
                className="maps-infowindow-link"
              >
                Open in Google Maps ↗
              </a>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function ZoneMarker({
  zone,
  isSelected,
  onSelect,
  onClose,
  onEdit,
}: {
  zone: SafetyZone;
  isSelected: boolean;
  onSelect: (id: string) => void;
  onClose: () => void;
  onEdit: (zone: SafetyZone) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const meta = ZONE_META[zone.zoneType];

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: zone.lat, lng: zone.lng }}
        title={`${zone.name} (${meta.shortLabel})`}
        onClick={() => onSelect(zone.id)}
        zIndex={zone.zoneType === 'red' ? 30 : zone.zoneType === 'yellow' ? 20 : 15}
      >
        <Pin
          background={meta.pinBackground}
          borderColor={meta.pinBorder}
          glyphColor="#ffffff"
          scale={isSelected ? 1.15 : 0.95}
        />
      </AdvancedMarker>

      {isSelected && marker && (
        <InfoWindow anchor={marker} onCloseClick={onClose}>
          <div className="maps-infowindow">
            <span
              className={`zone-badge zone-badge-${zone.zoneType}`}
              style={{ alignSelf: 'flex-start' }}
            >
              {meta.shortLabel} · {formatDistanceMeters(zone.radiusMeters)}
            </span>
            <strong style={{ fontSize: '0.94rem', color: '#1e2421' }}>{zone.name}</strong>
            {zone.triggerNote && (
              <span style={{ fontSize: '0.78rem', color: '#535e58' }}>
                Trigger: {zone.triggerNote}
              </span>
            )}
            {zone.avoidancePlan && (
              <span style={{ fontSize: '0.78rem', color: '#2a4a3c', fontWeight: 600 }}>
                Plan: {zone.avoidancePlan}
              </span>
            )}
            <button
              type="button"
              className="maps-infowindow-btn"
              onClick={() => onEdit(zone)}
            >
              Edit zone ring
            </button>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function SupportMapWorkspace() {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const geometryLib = useMapsLibrary('geometry');

  const [activeTab, setActiveTab] = useState<'zones' | 'places'>('zones');

  // Saved safety zones state
  const [zones, setZones] = useState<SafetyZone[]>([]);
  const [zonesLoading, setZonesLoading] = useState(true);
  const [zonesError, setZonesError] = useState('');
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [showConcentricRings, setShowConcentricRings] = useState(true);

  // Add / edit zone state
  const [placingOnMap, setPlacingOnMap] = useState(false);
  const [draft, setDraft] = useState<ZoneDraft | null>(null);
  const [savingZone, setSavingZone] = useState(false);

  // Opt-in, revocable user location tracking
  const [userPos, setUserPos] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [isWatching, setIsWatching] = useState(false);
  const [locationNote, setLocationNote] = useState('');
  const watchIdRef = useRef<number | null>(null);

  // Google Places search state
  const [selectedCategory, setSelectedCategory] = useState<string>(CATEGORIES[0].id);
  const [searchText, setSearchText] = useState<string>(CATEGORIES[0].query);
  const [places, setPlaces] = useState<PlaceResultItem[]>([]);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [hasSearched, setHasSearched] = useState(false);

  const [cameraTarget, setCameraTarget] = useState<{ lat: number; lng: number } | null>(null);
  const [cameraZoom, setCameraZoom] = useState<number>(DEFAULT_ZOOM);
  const [cameraTrigger, setCameraTrigger] = useState<number>(0);

  const userLocationRef = useRef<{ lat: number; lng: number } | null>(null);
  const requestIdRef = useRef(0);

  // Proximity alert state & browser notification preference
  const alertsPrefEnabled = useSyncExternalStore(subscribeAlertsPref, readAlertsPref, () => false);
  const [permissionOverride, setPermissionOverride] = useState<NotificationPermission | 'unsupported' | null>(null);
  const basePermission = useSyncExternalStore(
    subscribeAlertsPref,
    readNotificationPermission,
    () => 'unsupported' as const
  );
  const notifPermission = permissionOverride ?? basePermission;
  const [activeAlert, setActiveAlert] = useState<ProximityAlertItem | null>(null);
  const [alertStatusNote, setAlertStatusNote] = useState('');
  const prevRedIdsRef = useRef<Set<string>>(new Set());
  const lastNotifiedRef = useRef<Record<string, number>>({});
  const zonesRef = useRef<SafetyZone[]>([]);

  useEffect(() => {
    zonesRef.current = zones;
  }, [zones]);

  // Load saved zones from Cloud SQL
  useEffect(() => {
    let active = true;
    const loadZones = async () => {
      setZonesLoading(true);
      setZonesError('');
      try {
        const res = await authFetch('/api/zones', { cache: 'no-store' });
        if (!res.ok) throw new Error('Could not load saved zones.');
        const data = (await res.json()) as { zones?: SafetyZone[] };
        if (!active) return;
        const loaded = data.zones ?? [];
        setZones(loaded);
        if (loaded[0]) {
          setCameraTarget({ lat: loaded[0].lat, lng: loaded[0].lng });
          setCameraZoom(13);
          setCameraTrigger((t) => t + 1);
        }
      } catch (err) {
        if (!active) return;
        setZonesError(err instanceof Error ? err.message : 'Unable to load zones right now.');
      } finally {
        if (active) setZonesLoading(false);
      }
    };
    void loadZones();
    return () => {
      active = false;
    };
  }, []);

  // Stop live watch on unmount
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, []);

  const stopWatching = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setIsWatching(false);
    setLocationNote('Live zone check stopped. Your location is no longer being watched.');
  }, []);

  const distanceBetween = useCallback(
    (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
      if (geometryLib?.spherical?.computeDistanceBetween) {
        return geometryLib.spherical.computeDistanceBetween(a, b);
      }
      return computeHaversineDistanceMeters(a, b);
    },
    [geometryLib]
  );

  const evaluation = useMemo(() => {
    if (!userPos || zones.length === 0) return null;
    return evaluateZonesForPosition(userPos, zones, distanceBetween);
  }, [userPos, zones, distanceBetween]);

  const draftCenter = useMemo(
    () => (draft ? { lat: draft.lat, lng: draft.lng } : null),
    [draft]
  );

  const focusMap = useCallback((coords: { lat: number; lng: number }, zoom = 14) => {
    setCameraTarget(coords);
    setCameraZoom(zoom);
    setCameraTrigger((t) => t + 1);
  }, []);

  const startDraftAt = useCallback(
    (coords: { lat: number; lng: number }, name = '', zoneType: SafetyZoneType = 'red') => {
      setDraft({
        editingId: null,
        name,
        zoneType,
        lat: coords.lat,
        lng: coords.lng,
        radiusMeters: DEFAULT_RADIUS_BY_TYPE[zoneType],
        triggerNote: '',
        avoidancePlan: '',
      });
      setPlacingOnMap(false);
      setActiveTab('zones');
      focusMap(coords, 14);
    },
    [focusMap]
  );

  const openEditZone = useCallback(
    (zone: SafetyZone) => {
      setDraft({
        editingId: zone.id,
        name: zone.name,
        zoneType: zone.zoneType,
        lat: zone.lat,
        lng: zone.lng,
        radiusMeters: zone.radiusMeters,
        triggerNote: zone.triggerNote,
        avoidancePlan: zone.avoidancePlan,
      });
      setSelectedZoneId(zone.id);
      setActiveTab('zones');
      setPlacingOnMap(false);
      focusMap({ lat: zone.lat, lng: zone.lng }, 14);
    },
    [focusMap]
  );

  const handleMapClick = useCallback(
    (ev: { detail: { latLng?: { lat: number; lng: number } | null } }) => {
      if (!placingOnMap && !draft) return;
      const latLng = ev.detail.latLng;
      if (!latLng) return;
      if (draft) {
        setDraft((prev) => (prev ? { ...prev, lat: latLng.lat, lng: latLng.lng } : null));
        return;
      }
      startDraftAt({ lat: latLng.lat, lng: latLng.lng }, '', 'red');
    },
    [placingOnMap, draft, startDraftAt]
  );

  const handleSaveZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    if (!draft.name.trim()) {
      setZonesError('Give this zone a short name (e.g. Downtown park or Old bar street).');
      return;
    }
    setSavingZone(true);
    setZonesError('');
    try {
      const payload = {
        name: draft.name.trim(),
        zoneType: draft.zoneType,
        lat: draft.lat,
        lng: draft.lng,
        radiusMeters: Math.round(draft.radiusMeters),
        triggerNote: draft.triggerNote.trim(),
        avoidancePlan: draft.avoidancePlan.trim(),
      };
      const isEdit = Boolean(draft.editingId);
      const res = await authFetch(isEdit ? `/api/zones/${draft.editingId}` : '/api/zones', {
        method: isEdit ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { zone?: SafetyZone; error?: string };
      if (!res.ok || !data.zone) {
        throw new Error(data.error || 'Could not save zone.');
      }
      const saved = data.zone;
      setZones((prev) =>
        isEdit ? prev.map((z) => (z.id === saved.id ? saved : z)) : [...prev, saved]
      );
      setSelectedZoneId(saved.id);
      setDraft(null);
      setPlacingOnMap(false);
    } catch (err) {
      setZonesError(err instanceof Error ? err.message : 'Could not save zone.');
    } finally {
      setSavingZone(false);
    }
  };

  const handleDeleteZone = async (zone: SafetyZone) => {
    setZonesError('');
    try {
      const res = await authFetch(`/api/zones/${zone.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Could not delete zone.');
      setZones((prev) => prev.filter((z) => z.id !== zone.id));
      if (selectedZoneId === zone.id) setSelectedZoneId(null);
      if (draft?.editingId === zone.id) setDraft(null);
    } catch (err) {
      setZonesError(err instanceof Error ? err.message : 'Could not delete zone.');
    }
  };

  const sendBrowserNotification = useCallback(
    (payload: {
      zoneId: string;
      zoneName: string;
      distanceMeters: number;
      avoidancePlan: string;
      isTest?: boolean;
    }) => {
      if (!alertsPrefEnabled) return;
      if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
      if (Notification.permission !== 'granted') return;
      try {
        const title = payload.isTest
          ? `Test Alert · Red Zone: ${payload.zoneName}`
          : `Trigger Zone Alert: ${payload.zoneName}`;
        const body = payload.avoidancePlan
          ? `${formatDistanceMeters(payload.distanceMeters)} from center. Plan: ${payload.avoidancePlan}`
          : `${formatDistanceMeters(payload.distanceMeters)} from center. Pause, breathe, or step toward a Blue safe zone.`;
        const notification = new Notification(title, {
          body,
          tag: payload.isTest ? 'stillwater-red-zone-test' : `stillwater-red-zone-${payload.zoneId}`,
          requireInteraction: false,
        });
        notification.onclick = () => {
          window.focus();
          notification.close();
        };
      } catch (err) {
        console.error('Browser notification failed:', err);
      }
    },
    [alertsPrefEnabled]
  );

  const checkPositionForRedAlerts = useCallback(
    (coords: { lat: number; lng: number }) => {
      const currentZones = zonesRef.current;
      if (currentZones.length === 0) {
        prevRedIdsRef.current = new Set();
        return;
      }
      const result = evaluateZonesForPosition(coords, currentZones, distanceBetween);
      const nowMs = Date.now();
      const newlyEntered = detectNewlyEnteredRedZones(
        prevRedIdsRef.current,
        result.insideRed,
        lastNotifiedRef.current,
        nowMs
      );
      prevRedIdsRef.current = new Set(result.insideRed.map((e) => e.zone.id));

      if (newlyEntered.length === 0) return;

      const primary = newlyEntered[0];
      for (const entry of newlyEntered) {
        lastNotifiedRef.current[entry.zone.id] = nowMs;
      }

      const nearestBlue = result.nearestBlue;
      setActiveAlert({
        id: `${primary.zone.id}-${nowMs}`,
        zoneName: primary.zone.name,
        distanceMeters: primary.distanceMeters,
        triggerNote: primary.zone.triggerNote,
        avoidancePlan: primary.zone.avoidancePlan,
        nearestBlueName: nearestBlue?.zone.name ?? null,
        nearestBlueDistance: nearestBlue?.distanceMeters ?? null,
        nearestBlueUrl: nearestBlue
          ? `https://www.google.com/maps/dir/?api=1&destination=${nearestBlue.zone.lat},${nearestBlue.zone.lng}`
          : null,
        isTest: false,
      });

      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate([120, 60, 120]);
        } catch {
          // ignore vibration errors
        }
      }

      sendBrowserNotification({
        zoneId: primary.zone.id,
        zoneName: primary.zone.name,
        distanceMeters: primary.distanceMeters,
        avoidancePlan: primary.zone.avoidancePlan,
      });
    },
    [distanceBetween, sendBrowserNotification]
  );

  const handleToggleAlerts = async () => {
    setAlertStatusNote('');
    if (alertsPrefEnabled) {
      writeAlertsPref(false);
      setAlertStatusNote('Browser push alerts muted. In-app warnings still appear on this page.');
      return;
    }

    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      writeAlertsPref(false);
      setPermissionOverride('unsupported');
      setAlertStatusNote('Your browser does not support system push notifications. In-app red-zone alerts remain active.');
      return;
    }

    let perm: NotificationPermission = Notification.permission;
    if (perm === 'default') {
      try {
        perm = await Notification.requestPermission();
      } catch {
        perm = 'denied';
      }
    }
    setPermissionOverride(perm);
    window.dispatchEvent(new CustomEvent(ALERTS_PREF_EVENT));

    if (perm === 'granted') {
      writeAlertsPref(true);
      setAlertStatusNote('Browser notifications enabled for entering Red trigger zones.');
    } else {
      writeAlertsPref(false);
      setAlertStatusNote('Browser notifications are blocked. In-app red-zone alerts will still appear on this page.');
    }
  };

  const handleTestAlert = () => {
    const sampleRed = zones.find((z) => z.zoneType === 'red');
    const sampleBlue = zones.find((z) => z.zoneType === 'blue');
    const zoneName = sampleRed?.name || 'Example Red Zone';
    const avoidancePlan =
      sampleRed?.avoidancePlan || 'Take the outer blue detour, pause for a breath, or message your support contact.';
    setActiveAlert({
      id: `test-${Date.now()}`,
      zoneName,
      distanceMeters: 65,
      triggerNote: sampleRed?.triggerNote || 'Preview of your red-zone proximity warning',
      avoidancePlan,
      nearestBlueName: sampleBlue?.name ?? null,
      nearestBlueDistance: sampleBlue ? 420 : null,
      nearestBlueUrl: sampleBlue
        ? `https://www.google.com/maps/dir/?api=1&destination=${sampleBlue.lat},${sampleBlue.lng}`
        : null,
      isTest: true,
    });
    sendBrowserNotification({
      zoneId: sampleRed?.id || 'test',
      zoneName,
      distanceMeters: 65,
      avoidancePlan,
      isTest: true,
    });
  };

  const handleDetectOnce = () => {
    setLocationNote('');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationNote('Location access is not available in this browser.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        userLocationRef.current = coords;
        setUserPos(coords);
        focusMap(coords, 14);
        checkPositionForRedAlerts(coords);
        setLocationNote('Checked your current position against your saved rings.');
        setLocating(false);
      },
      () => {
        setLocationNote('Location permission denied. You can still place and review zones manually.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleToggleWatch = () => {
    if (isWatching) {
      stopWatching();
      return;
    }
    setLocationNote('');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationNote('Location access is not available in this browser.');
      return;
    }
    setLocating(true);
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const coords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        userLocationRef.current = coords;
        setUserPos(coords);
        checkPositionForRedAlerts(coords);
        setIsWatching(true);
        setLocating(false);
        setLocationNote('Live zone detection is active (stays in your browser only).');
      },
      () => {
        setLocationNote('Could not start live location detection. Check browser location permissions.');
        setIsWatching(false);
        setLocating(false);
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 12000 }
    );
    watchIdRef.current = id;
  };

  const runSearch = useCallback(
    async (queryInput: string) => {
      const cleanQuery = queryInput.trim();
      if (!cleanQuery) {
        setSearchError('Enter a place type, city, or neighborhood to search.');
        return;
      }
      if (!placesLib?.Place) {
        setSearchError('Google Places is still loading. Please try again in a moment.');
        return;
      }

      const requestId = ++requestIdRef.current;
      setIsSearching(true);
      setSearchError('');
      setHasSearched(true);
      setActiveTab('places');

      try {
        const bias =
          userLocationRef.current ??
          (map?.getCenter()
            ? { lat: map.getCenter()!.lat(), lng: map.getCenter()!.lng() }
            : DEFAULT_CENTER);

        const request: Parameters<typeof placesLib.Place.searchByText>[0] = {
          textQuery: cleanQuery,
          fields: ['id', 'displayName', 'formattedAddress', 'location', 'rating', 'googleMapsURI'],
          locationBias: {
            center: { lat: bias.lat, lng: bias.lng },
            radius: 15000,
          },
          maxResultCount: 12,
        };

        const response = await placesLib.Place.searchByText(request);
        if (requestId !== requestIdRef.current) return;

        const rawPlaces = response.places ?? [];
        const mapped: PlaceResultItem[] = [];
        for (const p of rawPlaces) {
          if (!p.location) continue;
          mapped.push({
            id: p.id || `${p.location.lat()}-${p.location.lng()}`,
            displayName: p.displayName || 'Unnamed place',
            formattedAddress: p.formattedAddress || '',
            location: { lat: p.location.lat(), lng: p.location.lng() },
            rating: typeof p.rating === 'number' ? p.rating : null,
            googleMapsURI: typeof p.googleMapsURI === 'string' ? p.googleMapsURI : null,
          });
        }

        setPlaces(mapped);
        setSelectedPlaceId(mapped[0]?.id ?? null);
        if (mapped[0]) {
          focusMap(mapped[0].location, 13);
        }
      } catch (err) {
        if (requestId !== requestIdRef.current) return;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          setSearchError('Search limit reached right now. Please try again later.');
        } else {
          console.error('Place.searchByText failed:', err);
          setSearchError('Unable to load places right now. Please try again.');
        }
      } finally {
        if (requestId === requestIdRef.current) {
          setIsSearching(false);
        }
      }
    },
    [map, placesLib, focusMap]
  );

  const handleSelectCategory = (cat: SearchCategory) => {
    setSelectedCategory(cat.id);
    setSearchText(cat.query);
    void runSearch(cat.query);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch(searchText);
  };

  const handleSelectPlace = (place: PlaceResultItem) => {
    setSelectedPlaceId(place.id);
    focusMap(place.location, 14);
  };

  const handleAddZoneFromPlace = (place: PlaceResultItem) => {
    startDraftAt(place.location, place.displayName, 'blue');
  };

  const nearestBlueDirectionsUrl =
    evaluation?.nearestBlue
      ? `https://www.google.com/maps/dir/?api=1&destination=${evaluation.nearestBlue.zone.lat},${evaluation.nearestBlue.zone.lng}`
      : null;

  return (
    <div className="stack-lg">
      <section className="card stack-md">
        <div className="row-between" style={{ gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div className="stack-sm" style={{ gap: 6, maxWidth: 680 }}>
            <span className="eyebrow">Environment &amp; Trigger Rings</span>
            <h1
              className="font-serif"
              style={{ fontSize: 'clamp(1.75rem, 3vw, 2.3rem)', lineHeight: 1.15 }}
            >
              Safe zones, caution buffers &amp; trigger radar
            </h1>
            <p className="field-hint">
              Map your surroundings as color-coded rings — <strong>Blue</strong> (safe anchor),{' '}
              <strong>Yellow</strong> (caution buffer), and <strong>Red</strong> (trigger area).
              Location checks are opt-in and stay strictly in your browser.
            </p>
          </div>

          <div className="row-gap" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={locating}
              onClick={handleDetectOnce}
            >
              <Compass size={15} aria-hidden="true" />
              <span>{locating && !isWatching ? 'Checking…' : 'Detect my zone'}</span>
            </button>
            <button
              type="button"
              className={`btn btn-sm ${isWatching ? 'btn-danger-outline' : 'btn-secondary'}`}
              onClick={handleToggleWatch}
            >
              <Radio size={15} aria-hidden="true" />
              <span>{isWatching ? 'Stop live watch' : 'Live watch'}</span>
            </button>
            <button
              type="button"
              className={`btn btn-sm ${alertsPrefEnabled && notifPermission === 'granted' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => {
                void handleToggleAlerts();
              }}
              title="Enable or mute browser proximity notifications when entering a Red trigger zone"
            >
              {alertsPrefEnabled && notifPermission === 'granted' ? (
                <BellRing size={15} aria-hidden="true" />
              ) : notifPermission === 'denied' ? (
                <BellOff size={15} aria-hidden="true" />
              ) : (
                <Bell size={15} aria-hidden="true" />
              )}
              <span>
                {alertsPrefEnabled && notifPermission === 'granted'
                  ? 'Alerts ON'
                  : notifPermission === 'denied'
                    ? 'In-app only'
                    : 'Enable alerts'}
              </span>
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleTestAlert}
              title="Preview how a Red trigger zone alert looks"
            >
              Test alert
            </button>
          </div>
        </div>

        {alertStatusNote && (
          <p className="field-hint" style={{ fontSize: '0.82rem' }} role="status">
            {alertStatusNote}
          </p>
        )}

        {/* Zone ring legend & concentric toggle */}
        <div className="zone-legend-bar">
          <div className="row-gap" style={{ gap: 12, flexWrap: 'wrap' }}>
            {ZONE_TYPES.map((type) => (
              <span key={type} className={`zone-badge zone-badge-${type}`}>
                <span className={`zone-dot zone-dot-${type}`} aria-hidden="true" />
                {ZONE_META[type].label}
              </span>
            ))}
          </div>
          <button
            type="button"
            className={`sos-method-pill${showConcentricRings ? ' active' : ''}`}
            onClick={() => setShowConcentricRings((prev) => !prev)}
          >
            <Layers size={13} aria-hidden="true" />
            <span>{showConcentricRings ? 'Concentric rings ON' : 'Concentric rings OFF'}</span>
          </button>
        </div>

        {/* Live environment detection banner */}
        {evaluation && (
          <div
            className={`zone-status-banner zone-status-${evaluation.activeLevel}`}
            role="status"
            aria-live="polite"
          >
            {evaluation.activeLevel === 'red' && (
              <div className="stack-sm" style={{ gap: 6 }}>
                <div className="row-gap" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <AlertTriangle size={18} aria-hidden="true" />
                  <strong>
                    Inside Red trigger zone: {evaluation.insideRed[0]?.zone.name} (
                    {formatDistanceMeters(evaluation.insideRed[0]?.distanceMeters ?? 0)} from center)
                  </strong>
                </div>
                {evaluation.insideRed[0]?.zone.triggerNote && (
                  <p style={{ fontSize: '0.86rem' }}>
                    <strong>Trigger:</strong> {evaluation.insideRed[0].zone.triggerNote}
                  </p>
                )}
                {evaluation.insideRed[0]?.zone.avoidancePlan ? (
                  <p style={{ fontSize: '0.86rem' }}>
                    <strong>Your exit plan:</strong> {evaluation.insideRed[0].zone.avoidancePlan}
                  </p>
                ) : (
                  <p style={{ fontSize: '0.86rem' }}>
                    Pause, take a slow breath using the <strong>Breathe</strong> button above, or
                    send a direct alert from <strong>SOS</strong>.
                  </p>
                )}
                {nearestBlueDirectionsUrl && evaluation.nearestBlue && (
                  <div className="row-gap" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <a
                      href={nearestBlueDirectionsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-secondary btn-sm"
                    >
                      <Navigation size={13} aria-hidden="true" />
                      <span>
                        Route to safe zone: {evaluation.nearestBlue.zone.name} (
                        {formatDistanceMeters(evaluation.nearestBlue.distanceMeters)})
                      </span>
                    </a>
                  </div>
                )}
              </div>
            )}

            {evaluation.activeLevel === 'yellow' && (
              <div className="stack-sm" style={{ gap: 4 }}>
                <div className="row-gap" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <AlertTriangle size={17} aria-hidden="true" />
                  <strong>
                    {evaluation.insideYellow[0]
                      ? `Yellow caution zone: ${evaluation.insideYellow[0].zone.name}`
                      : `Caution buffer near trigger zone: ${evaluation.yellowBuffers[0]?.zone.name}`}
                  </strong>
                </div>
                <p style={{ fontSize: '0.84rem' }}>
                  {evaluation.insideYellow[0]?.zone.avoidancePlan ||
                    evaluation.yellowBuffers[0]?.zone.avoidancePlan ||
                    'Slow down before moving closer. Check HALT (Hungry, Angry, Lonely, Tired) and stay on the outer blue route.'}
                </p>
              </div>
            )}

            {evaluation.activeLevel === 'blue' && (
              <div className="row-gap" style={{ gap: 8, flexWrap: 'wrap' }}>
                <ShieldCheck size={17} aria-hidden="true" />
                <span>
                  You are inside your <strong>Blue safe zone</strong>:{' '}
                  <strong>{evaluation.insideBlue[0]?.zone.name}</strong>.
                </span>
              </div>
            )}

            {evaluation.activeLevel === 'clear' && (
              <div className="row-gap" style={{ gap: 12, flexWrap: 'wrap', fontSize: '0.86rem' }}>
                <ShieldCheck size={16} aria-hidden="true" />
                <span>Outside all saved trigger rings.</span>
                {evaluation.nearestRed && (
                  <span className="field-hint">
                    Nearest Red: <strong>{evaluation.nearestRed.zone.name}</strong> (
                    {formatDistanceMeters(evaluation.nearestRed.distanceMeters)})
                  </span>
                )}
                {evaluation.nearestBlue && (
                  <span className="field-hint">
                    Nearest Blue: <strong>{evaluation.nearestBlue.zone.name}</strong> (
                    {formatDistanceMeters(evaluation.nearestBlue.distanceMeters)})
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {locationNote && (
          <p className="field-hint" style={{ fontSize: '0.82rem' }}>
            {locationNote}
          </p>
        )}

        <MapApiStatusNotice />
        {zonesError && (
          <p className="callout callout-danger" role="alert" style={{ fontSize: '0.86rem' }}>
            {zonesError}
          </p>
        )}

        {/* Mode toggle + action bar */}
        <div className="row-between" style={{ gap: 10, flexWrap: 'wrap' }}>
          <div className="row-gap" style={{ gap: 8 }}>
            <button
              type="button"
              className={`sos-method-pill${activeTab === 'zones' ? ' active' : ''}`}
              onClick={() => setActiveTab('zones')}
            >
              My rings ({zones.length})
            </button>
            <button
              type="button"
              className={`sos-method-pill${activeTab === 'places' ? ' active' : ''}`}
              onClick={() => setActiveTab('places')}
            >
              Search places ({places.length})
            </button>
          </div>

          <button
            type="button"
            className={`btn btn-sm ${placingOnMap ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => {
              setDraft(null);
              setPlacingOnMap((prev) => !prev);
              setActiveTab('zones');
            }}
          >
            {placingOnMap ? <X size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
            <span>{placingOnMap ? 'Cancel map tap' : 'Place ring on map'}</span>
          </button>
        </div>

        {placingOnMap && (
          <div className="callout callout-sage" style={{ fontSize: '0.85rem' }}>
            Tap anywhere on the map below to place the center of your new safety or trigger ring.
          </div>
        )}

        {activeTab === 'places' && (
          <div className="stack-sm">
            <form onSubmit={handleSearchSubmit} className="maps-search-row">
              <div className="maps-search-input-wrap">
                <Search size={16} className="maps-search-icon" aria-hidden="true" />
                <input
                  type="text"
                  className="input maps-search-input"
                  placeholder="Search meetings, cafes, bars to avoid, parks, or a city"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  maxLength={160}
                  aria-label="Search places"
                />
              </div>
              <button type="submit" className="btn btn-primary" disabled={isSearching || !placesLib}>
                <Search size={15} aria-hidden="true" />
                <span>{isSearching ? 'Searching…' : 'Search'}</span>
              </button>
            </form>

            <div className="row-gap" style={{ gap: 8, flexWrap: 'wrap' }}>
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={`sos-method-pill${selectedCategory === cat.id ? ' active' : ''}`}
                  onClick={() => handleSelectCategory(cat)}
                  disabled={isSearching || !placesLib}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {searchError && (
              <p className="callout callout-danger" role="alert" style={{ fontSize: '0.86rem' }}>
                {searchError}
              </p>
            )}
          </div>
        )}
      </section>

      <div className="maps-layout">
        <div className={`card maps-canvas-card${placingOnMap ? ' placing-cursor' : ''}`}>
          <GoogleMap
            defaultCenter={DEFAULT_CENTER}
            defaultZoom={DEFAULT_ZOOM}
            mapId="DEMO_MAP_ID"
            gestureHandling="greedy"
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            style={{ width: '100%', height: '100%' }}
            onClick={handleMapClick}
          >
            <MapCameraSync
              targetCenter={cameraTarget}
              targetZoom={cameraZoom}
              triggerKey={cameraTrigger}
            />

            {/* Saved zone rings + optional concentric yellow/blue buffers around red trigger zones */}
            {zones.map((zone) => {
              const meta = ZONE_META[zone.zoneType];
              const isSelected = zone.id === selectedZoneId;
              const center = { lat: zone.lat, lng: zone.lng };
              return (
                <span key={`ring-${zone.id}`}>
                  {zone.zoneType === 'red' && showConcentricRings && (
                    <>
                      <ZoneCircleOverlay
                        center={center}
                        radius={zone.radiusMeters * RED_CONCENTRIC_BLUE_MULTIPLIER}
                        strokeColor={ZONE_META.blue.strokeColor}
                        fillColor={ZONE_META.blue.fillColor}
                        strokeOpacity={0.45}
                        fillOpacity={0.07}
                        strokeWeight={1.5}
                        zIndex={1}
                      />
                      <ZoneCircleOverlay
                        center={center}
                        radius={zone.radiusMeters * RED_CONCENTRIC_YELLOW_MULTIPLIER}
                        strokeColor={ZONE_META.yellow.strokeColor}
                        fillColor={ZONE_META.yellow.fillColor}
                        strokeOpacity={0.65}
                        fillOpacity={0.13}
                        strokeWeight={1.8}
                        zIndex={2}
                      />
                    </>
                  )}
                  <ZoneCircleOverlay
                    center={center}
                    radius={zone.radiusMeters}
                    strokeColor={meta.strokeColor}
                    fillColor={meta.fillColor}
                    strokeOpacity={isSelected ? 0.95 : 0.78}
                    fillOpacity={isSelected ? 0.34 : 0.22}
                    strokeWeight={isSelected ? 3 : 2}
                    zIndex={zone.zoneType === 'red' ? 6 : zone.zoneType === 'yellow' ? 5 : 4}
                    clickable={!placingOnMap && !draft}
                    onClick={() => setSelectedZoneId(zone.id)}
                  />
                  <ZoneMarker
                    zone={zone}
                    isSelected={isSelected}
                    onSelect={setSelectedZoneId}
                    onClose={() => setSelectedZoneId(null)}
                    onEdit={openEditZone}
                  />
                </span>
              );
            })}

            {/* Live draft preview ring while creating or editing */}
            {draft && draftCenter && (
              <>
                {draft.zoneType === 'red' && showConcentricRings && (
                  <>
                    <ZoneCircleOverlay
                      center={draftCenter}
                      radius={draft.radiusMeters * RED_CONCENTRIC_BLUE_MULTIPLIER}
                      strokeColor={ZONE_META.blue.strokeColor}
                      fillColor={ZONE_META.blue.fillColor}
                      strokeOpacity={0.45}
                      fillOpacity={0.08}
                      strokeWeight={1.5}
                      zIndex={8}
                    />
                    <ZoneCircleOverlay
                      center={draftCenter}
                      radius={draft.radiusMeters * RED_CONCENTRIC_YELLOW_MULTIPLIER}
                      strokeColor={ZONE_META.yellow.strokeColor}
                      fillColor={ZONE_META.yellow.fillColor}
                      strokeOpacity={0.7}
                      fillOpacity={0.14}
                      strokeWeight={2}
                      zIndex={9}
                    />
                  </>
                )}
                <ZoneCircleOverlay
                  center={draftCenter}
                  radius={draft.radiusMeters}
                  strokeColor={ZONE_META[draft.zoneType].strokeColor}
                  fillColor={ZONE_META[draft.zoneType].fillColor}
                  strokeOpacity={0.95}
                  fillOpacity={0.3}
                  strokeWeight={3}
                  zIndex={10}
                />
                <AdvancedMarker position={draftCenter} title="Selected ring center">
                  <Pin
                    background={ZONE_META[draft.zoneType].pinBackground}
                    borderColor={ZONE_META[draft.zoneType].pinBorder}
                    glyphColor="#ffffff"
                    scale={1.2}
                  />
                </AdvancedMarker>
              </>
            )}

            {/* User live location dot */}
            {userPos && (
              <AdvancedMarker position={userPos} title="Your current position" zIndex={50}>
                <div className="zone-user-dot" aria-label="Your current position" />
              </AdvancedMarker>
            )}

            {/* Google Places search markers */}
            {activeTab === 'places' &&
              places.map((place) => (
                <PlaceMarker
                  key={place.id}
                  place={place}
                  isSelected={place.id === selectedPlaceId}
                  onSelect={setSelectedPlaceId}
                  onClose={() => setSelectedPlaceId(null)}
                  onCreateZone={handleAddZoneFromPlace}
                />
              ))}
          </GoogleMap>
        </div>

        <aside className="card maps-results-card stack-sm" aria-label="Zones and places panel">
          {draft ? (
            <form onSubmit={handleSaveZone} className="stack-sm maps-results-list">
              <div className="row-between">
                <h2 className="font-serif" style={{ fontSize: '1.22rem' }}>
                  {draft.editingId ? 'Edit zone ring' : 'New zone ring'}
                </h2>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 28, height: 28 }}
                  onClick={() => setDraft(null)}
                  aria-label="Cancel zone editor"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>

              <span className="field-hint" style={{ fontSize: '0.78rem' }}>
                Tap the map anytime to move this ring center.
              </span>

              <div className="zone-type-picker">
                {ZONE_TYPES.map((type) => (
                  <button
                    key={type}
                    type="button"
                    className={`zone-type-btn zone-type-${type}${draft.zoneType === type ? ' active' : ''}`}
                    onClick={() => setDraft((prev) => (prev ? { ...prev, zoneType: type } : null))}
                  >
                    <span className={`zone-dot zone-dot-${type}`} aria-hidden="true" />
                    <span>{ZONE_META[type].shortLabel}</span>
                  </button>
                ))}
              </div>

              <label className="stack-sm" style={{ gap: 4 }}>
                <span className="field-label">Zone name</span>
                <input
                  type="text"
                  className="input input-sm"
                  placeholder={
                    draft.zoneType === 'red'
                      ? 'e.g. Old hangout corner'
                      : draft.zoneType === 'yellow'
                        ? 'e.g. Evening bus stop'
                        : 'e.g. Home / Quiet park'
                  }
                  value={draft.name}
                  onChange={(e) => setDraft((prev) => (prev ? { ...prev, name: e.target.value } : null))}
                  maxLength={100}
                  required
                />
              </label>

              <label className="stack-sm" style={{ gap: 4 }}>
                <div className="row-between">
                  <span className="field-label">Inner ring radius</span>
                  <strong style={{ fontSize: '0.82rem' }}>
                    {formatDistanceMeters(draft.radiusMeters)}
                  </strong>
                </div>
                <input
                  type="range"
                  min={50}
                  max={2000}
                  step={50}
                  value={draft.radiusMeters}
                  onChange={(e) =>
                    setDraft((prev) =>
                      prev ? { ...prev, radiusMeters: Number(e.target.value) } : null
                    )
                  }
                />
                {draft.zoneType === 'red' && showConcentricRings && (
                  <span className="field-hint" style={{ fontSize: '0.73rem' }}>
                    Yellow warning ring: {formatDistanceMeters(draft.radiusMeters * RED_CONCENTRIC_YELLOW_MULTIPLIER)} ·
                    Blue outer ring: {formatDistanceMeters(draft.radiusMeters * RED_CONCENTRIC_BLUE_MULTIPLIER)}
                  </span>
                )}
              </label>

              <label className="stack-sm" style={{ gap: 4 }}>
                <span className="field-label">What triggers you here?</span>
                <input
                  type="text"
                  className="input input-sm"
                  placeholder="Optional (e.g. passing by after work when tired)"
                  value={draft.triggerNote}
                  onChange={(e) =>
                    setDraft((prev) => (prev ? { ...prev, triggerNote: e.target.value } : null))
                  }
                  maxLength={300}
                />
              </label>

              <label className="stack-sm" style={{ gap: 4 }}>
                <span className="field-label">How to avoid / exit plan</span>
                <textarea
                  className="textarea"
                  style={{ minHeight: 74, fontSize: '0.86rem' }}
                  placeholder="e.g. Walk two streets west past the park, put on a podcast, or call sponsor before entering."
                  value={draft.avoidancePlan}
                  onChange={(e) =>
                    setDraft((prev) => (prev ? { ...prev, avoidancePlan: e.target.value } : null))
                  }
                  maxLength={400}
                />
              </label>

              <div className="row-gap" style={{ gap: 8, marginTop: 4 }}>
                <button type="submit" className="btn btn-primary btn-sm" disabled={savingZone}>
                  {savingZone ? 'Saving…' : draft.editingId ? 'Save changes' : 'Save ring'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setDraft(null)}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : activeTab === 'zones' ? (
            <>
              <div className="row-between">
                <h2 className="font-serif" style={{ fontSize: '1.25rem' }}>
                  My zone rings ({zones.length})
                </h2>
                <button
                  type="button"
                  className="sos-copy-btn"
                  onClick={() => setPlacingOnMap(true)}
                >
                  <Plus size={12} aria-hidden="true" />
                  <span>Add</span>
                </button>
              </div>

              {zonesLoading ? (
                <div className="callout" style={{ fontSize: '0.86rem' }}>
                  Loading your saved rings…
                </div>
              ) : zones.length === 0 ? (
                <div className="callout stack-sm" style={{ fontSize: '0.86rem' }}>
                  <strong>No rings placed yet</strong>
                  <span className="field-hint">
                    Tap <strong>Place ring on map</strong> and select a spot, or search in{' '}
                    <strong>Search places</strong> to save your first Blue, Yellow, or Red ring.
                  </span>
                </div>
              ) : (
                <div className="maps-results-list">
                  {zones.map((zone) => {
                    const active = zone.id === selectedZoneId;
                    const dist = evaluation?.entries.find((e) => e.zone.id === zone.id)?.distanceMeters;
                    return (
                      <article
                        key={zone.id}
                        className={`maps-place-item zone-card-${zone.zoneType}${active ? ' active' : ''}`}
                        onClick={() => {
                          setSelectedZoneId(zone.id);
                          focusMap({ lat: zone.lat, lng: zone.lng }, 14);
                        }}
                      >
                        <div className="stack-sm" style={{ gap: 4 }}>
                          <div className="row-between" style={{ gap: 6 }}>
                            <span className={`zone-badge zone-badge-${zone.zoneType}`}>
                              <span className={`zone-dot zone-dot-${zone.zoneType}`} aria-hidden="true" />
                              {ZONE_META[zone.zoneType].shortLabel} · {formatDistanceMeters(zone.radiusMeters)}
                            </span>
                            <div className="row-gap" style={{ gap: 4 }}>
                              <button
                                type="button"
                                className="icon-btn"
                                style={{ width: 26, height: 26 }}
                                aria-label={`Edit ${zone.name}`}
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  openEditZone(zone);
                                }}
                              >
                                <Pencil size={12} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                className="icon-btn"
                                style={{ width: 26, height: 26 }}
                                aria-label={`Delete ${zone.name}`}
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  void handleDeleteZone(zone);
                                }}
                              >
                                <Trash2 size={12} aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                          <strong style={{ fontSize: '0.93rem' }}>{zone.name}</strong>
                          {dist !== undefined && (
                            <span className="field-hint" style={{ fontSize: '0.76rem' }}>
                              Distance from you: <strong>{formatDistanceMeters(dist)}</strong>
                            </span>
                          )}
                          {zone.triggerNote && (
                            <span className="field-hint" style={{ fontSize: '0.78rem' }}>
                              Trigger: {zone.triggerNote}
                            </span>
                          )}
                          {zone.avoidancePlan && (
                            <span style={{ fontSize: '0.78rem', color: 'var(--accent)', fontWeight: 600 }}>
                              Avoid: {zone.avoidancePlan}
                            </span>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="row-between">
                <h2 className="font-serif" style={{ fontSize: '1.25rem' }}>
                  Places ({places.length})
                </h2>
                <Sparkles size={15} color="var(--accent)" aria-hidden="true" />
              </div>

              {!hasSearched ? (
                <div className="callout stack-sm" style={{ fontSize: '0.88rem' }}>
                  <strong style={{ fontSize: '0.9rem' }}>Search any environment</strong>
                  <span className="field-hint">
                    Pick a category or type a street/place above, then tap{' '}
                    <strong>Add ring</strong> to mark it as Blue, Yellow, or Red.
                  </span>
                </div>
              ) : isSearching ? (
                <div className="callout" style={{ fontSize: '0.88rem' }}>
                  Searching live Google Maps places…
                </div>
              ) : places.length === 0 ? (
                <div className="callout" style={{ fontSize: '0.88rem' }}>
                  No matching places found in this area. Try broadening your search.
                </div>
              ) : (
                <div className="maps-results-list">
                  {places.map((place) => {
                    const active = place.id === selectedPlaceId;
                    return (
                      <article
                        key={place.id}
                        className={`maps-place-item${active ? ' active' : ''}`}
                        onClick={() => handleSelectPlace(place)}
                      >
                        <div className="row-gap" style={{ gap: 6, alignItems: 'flex-start' }}>
                          <MapPin
                            size={15}
                            color={active ? 'var(--amber)' : 'var(--accent)'}
                            style={{ flexShrink: 0, marginTop: 2 }}
                            aria-hidden="true"
                          />
                          <div className="stack-sm" style={{ gap: 3, minWidth: 0, flex: 1 }}>
                            <strong style={{ fontSize: '0.92rem' }}>{place.displayName}</strong>
                            {place.formattedAddress && (
                              <span className="field-hint" style={{ fontSize: '0.78rem' }}>
                                {place.formattedAddress}
                              </span>
                            )}
                            <div className="row-gap" style={{ gap: 10, marginTop: 2, flexWrap: 'wrap' }}>
                              {place.rating !== null && (
                                <span
                                  className="row-inline-icon"
                                  style={{ fontSize: '0.76rem', color: 'var(--amber)', fontWeight: 700 }}
                                >
                                  <Star size={12} aria-hidden="true" />
                                  <span>{place.rating.toFixed(1)}</span>
                                </span>
                              )}
                              <button
                                type="button"
                                className="sos-copy-btn"
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  handleAddZoneFromPlace(place);
                                }}
                              >
                                <Plus size={11} aria-hidden="true" />
                                <span>Add ring</span>
                              </button>
                              {place.googleMapsURI && (
                                <a
                                  href={place.googleMapsURI}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="maps-ext-link"
                                  onClick={(ev) => ev.stopPropagation()}
                                >
                                  <span>Directions</span>
                                  <ExternalLink size={11} aria-hidden="true" />
                                </a>
                              )}
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}

          <p className="field-hint" style={{ fontSize: '0.72rem', marginTop: 'auto', paddingTop: 8 }}>
            For informational self-awareness only — not for emergency dispatch. Powered by Google
            Maps ·{' '}
            <a
              href="https://cloud.google.com/maps-platform/terms?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'inherit', textDecoration: 'underline' }}
            >
              Terms
            </a>
            .
          </p>
        </aside>
      </div>

      {/* Avoidance Playbook */}
      <section className="card stack-md" aria-label="How to avoid trigger zones">
        <div className="stack-sm" style={{ gap: 4 }}>
          <span className="eyebrow">Avoidance Playbook</span>
          <h2 className="font-serif" style={{ fontSize: '1.45rem' }}>
            How to steer around trigger zones
          </h2>
        </div>
        <div className="zone-strategies-grid">
          {AVOIDANCE_STRATEGIES.map((tip) => (
            <article key={tip.id} className="zone-strategy-card">
              <strong style={{ fontSize: '0.94rem' }}>{tip.title}</strong>
              <p className="field-hint" style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
                {tip.detail}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* Fixed in-app Red Zone Proximity Notification */}
      {activeAlert && (
        <aside
          className="zone-alert-toast"
          role="alert"
          aria-live="assertive"
          aria-label="Red trigger zone proximity warning"
        >
          <div className="zone-alert-toast-head">
            <div className="zone-alert-toast-title">
              <AlertTriangle size={18} aria-hidden="true" />
              <strong>
                {activeAlert.isTest
                  ? `Test Alert · ${activeAlert.zoneName}`
                  : `Entered Red Zone: ${activeAlert.zoneName}`}
              </strong>
            </div>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 26, height: 26, flexShrink: 0 }}
              aria-label="Dismiss proximity alert"
              onClick={() => setActiveAlert(null)}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>

          <p className="field-hint" style={{ fontSize: '0.8rem' }}>
            Approx. <strong>{formatDistanceMeters(activeAlert.distanceMeters)}</strong> from center.
            {activeAlert.triggerNote ? ` Trigger: ${activeAlert.triggerNote}.` : ''}
          </p>

          <p style={{ fontSize: '0.85rem', color: 'var(--ink)' }}>
            <strong>Exit plan:</strong>{' '}
            {activeAlert.avoidancePlan ||
              'Pause, take a slow breath, and move toward your nearest Blue safe zone.'}
          </p>

          <div className="row-gap" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn sos-call-btn-sm"
              onClick={() => {
                window.dispatchEvent(new CustomEvent('stillwater:open-sos'));
              }}
            >
              <PhoneCall size={13} aria-hidden="true" />
              <span>Open SOS</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                window.dispatchEvent(new CustomEvent('stillwater:open-breathing'));
              }}
            >
              <Wind size={13} aria-hidden="true" />
              <span>Breathe</span>
            </button>
            {activeAlert.nearestBlueUrl && activeAlert.nearestBlueName && (
              <a
                href={activeAlert.nearestBlueUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary btn-sm"
              >
                <Navigation size={13} aria-hidden="true" />
                <span>
                  Safe zone ({formatDistanceMeters(activeAlert.nearestBlueDistance ?? 0)})
                </span>
              </a>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}

export function SupportMapView({ apiKey }: { apiKey: string }) {
  if (!apiKey) {
    return (
      <section className="card stack-sm">
        <span className="eyebrow">Environment &amp; Trigger Rings</span>
        <h1 className="font-serif" style={{ fontSize: '1.7rem' }}>
          Google Maps key not available yet
        </h1>
        <p className="field-hint" style={{ color: 'var(--ink-secondary)' }}>
          The Maps API key (<code>VITE_GOOGLE_MAPS_API_KEY</code>) is not loaded in this server
          process yet. Please restart or refresh the app environment and try again.
        </p>
      </section>
    );
  }

  return (
    <APIProvider
      apiKey={apiKey}
      language="en"
      libraries={['places', 'geometry']}
    >
      <SupportMapWorkspace />
    </APIProvider>
  );
}
