'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type * as MapLibreGL from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  BedDouble,
  Compass,
  Layers,
  MapPin,
  Maximize2,
  Minus,
  Moon,
  Plus,
  RotateCcw,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import type { PublicProperty } from '@/types/website';

interface ZillowSplitMapProps {
  properties: PublicProperty[];
  total: number;
  hoveredPropertyId?: number | null;
  isVisible?: boolean;
  selectedArea?: string;
  onSelectArea?: (area: string | null) => void;
}

interface MapZone {
  id: string;
  label: string;
  query: string;
  center: [number, number];
  zoom: number;
  polygon: [number, number][];
}

function makeZoneBox(lng: number, lat: number, dLng: number, dLat: number): [number, number][] {
  return [
    [lng - dLng, lat - dLat * 0.7],
    [lng - dLng * 0.4, lat - dLat],
    [lng + dLng * 0.6, lat - dLat * 0.9],
    [lng + dLng, lat - dLat * 0.2],
    [lng + dLng * 0.85, lat + dLat * 0.75],
    [lng + dLng * 0.1, lat + dLat],
    [lng - dLng * 0.75, lat + dLat * 0.8],
    [lng - dLng, lat + dLat * 0.1],
    [lng - dLng, lat - dLat * 0.7],
  ];
}

const MAP_ZONES: MapZone[] = [
  {
    id: 'alwar',
    label: 'Alwar',
    query: 'Alwar',
    center: [76.6346, 27.553],
    zoom: 11.7,
    polygon: makeZoneBox(76.6346, 27.553, 0.075, 0.055),
  },
  {
    id: 'behror',
    label: 'Behror',
    query: 'Behror',
    center: [76.28, 27.89],
    zoom: 12.0,
    polygon: makeZoneBox(76.28, 27.89, 0.055, 0.04),
  },
  {
    id: 'bhiwadi',
    label: 'Bhiwadi',
    query: 'Bhiwadi',
    center: [76.845, 28.21],
    zoom: 12.0,
    polygon: makeZoneBox(76.845, 28.21, 0.055, 0.04),
  },
  {
    id: 'neemrana',
    label: 'Neemrana',
    query: 'Neemrana',
    center: [76.385, 27.988],
    zoom: 12.0,
    polygon: makeZoneBox(76.385, 27.988, 0.055, 0.04),
  },
  {
    id: 'tapukara',
    label: 'Tapukara',
    query: 'Tapukara',
    center: [76.835, 28.11],
    zoom: 12.2,
    polygon: makeZoneBox(76.835, 28.11, 0.045, 0.035),
  },
  {
    id: 'tijara',
    label: 'Tijara Road',
    query: 'Tijara',
    center: [76.665, 27.585],
    zoom: 12.5,
    polygon: makeZoneBox(76.665, 27.585, 0.032, 0.024),
  },
  {
    id: 'riico',
    label: 'RIICO / MIA',
    query: 'RIICO',
    center: [76.685, 27.535],
    zoom: 12.5,
    polygon: makeZoneBox(76.685, 27.535, 0.032, 0.024),
  },
  {
    id: 'bhiwadi',
    label: 'Bhiwadi',
    query: 'Bhiwadi',
    center: [76.845, 28.21],
    zoom: 12.2,
    polygon: makeZoneBox(76.845, 28.21, 0.045, 0.035),
  },
];

const ALWAR_CENTER: [number, number] = [76.6346, 27.553];

const LOCALITY_COORDS: Record<string, [number, number]> = {
  'tijara road': [76.665, 27.585],
  tijara: [76.665, 27.585],
  tapukara: [76.835, 28.11],
  bhiwadi: [76.845, 28.21],
  neemrana: [76.385, 27.988],
  riico: [76.68, 27.54],
  'matsya industrial area': [76.69, 27.53],
  mia: [76.69, 27.53],
  'scheme no. 3': [76.625, 27.558],
  'scheme 3': [76.625, 27.558],
  'scheme no. 2': [76.622, 27.552],
  'scheme no. 10': [76.618, 27.565],
  'alwar bypass': [76.652, 27.572],
  mannaka: [76.648, 27.595],
  bhagwanpura: [76.61, 27.542],
  behror: [76.28, 27.89],
  jaipur: [75.7873, 26.9124],
  alwar: [76.6346, 27.553],
};

function getPropertyCoords(prop: PublicProperty): [number, number] {
  const latNum = prop.location_lat ? Number(prop.location_lat) : NaN;
  const lngNum = prop.location_long ? Number(prop.location_long) : NaN;
  if (
    Number.isFinite(latNum) &&
    Number.isFinite(lngNum) &&
    latNum > 6 &&
    latNum < 38 &&
    lngNum > 68 &&
    lngNum < 98
  ) {
    return [lngNum, latNum];
  }

  const haystack = `${prop.location || ''} ${prop.sublocality_address || ''} ${prop.nearby_area || ''} ${prop.project_name || ''}`.toLowerCase();
  let base: [number, number] = ALWAR_CENTER;
  for (const [key, coords] of Object.entries(LOCALITY_COORDS)) {
    if (haystack.includes(key)) {
      base = coords;
      break;
    }
  }
  const seed = prop.property_id || 1;
  const angle = ((seed * 137.5) % 360) * (Math.PI / 180);
  const radius = 0.004 + (seed % 7) * 0.0018;
  return [
    Number((base[0] + Math.cos(angle) * radius).toFixed(5)),
    Number((base[1] + Math.sin(angle) * radius).toFixed(5)),
  ];
}

function formatPriceINR(amount?: number | null): string {
  if (!amount || amount <= 0) return 'Price on Request';
  if (amount >= 10_000_000) {
    return `₹${(amount / 10_000_000).toFixed(2).replace(/\.?0+$/, '')} Cr`;
  }
  if (amount >= 100_000) {
    return `₹${(amount / 100_000).toFixed(2).replace(/\.?0+$/, '')} L`;
  }
  return `₹${amount.toLocaleString('en-IN')}`;
}

function getPropImage(prop: PublicProperty): string {
  if (prop.imageUrl) return prop.imageUrl;
  if (prop.imageUrls && prop.imageUrls.length > 0) return prop.imageUrls[0];
  if (prop.images) {
    const first = prop.images.split(',')[0]?.trim();
    if (first) return first;
  }
  return '/images/placeholder-property.jpg';
}

function renderPinInnerHtml(prop: PublicProperty, active: boolean): string {
  const fillTop = active ? '#fff6d6' : '#f3d388';
  const fillLeft = active ? '#e8c474' : '#d4aa4f';
  const fillRight = active ? '#b98b2c' : '#9c7322';
  return `
    <span style="
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      width: ${active ? '46px' : '38px'};
      height: ${active ? '46px' : '38px'};
      border-radius: 9999px;
      background: radial-gradient(circle, rgba(212, 175, 55, ${active ? '0.45' : '0.26'}) 0%, rgba(212, 175, 55, 0) 72%);
      transition: transform 0.2s ease;
    ">
      <svg width="${active ? '32' : '26'}" height="${active ? '32' : '26'}" viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0 4px 8px rgba(0,0,0,0.75));">
        <polygon points="10,12 16,9 22,12 16,15" fill="${fillTop}" />
        <polygon points="10,12 16,15 16,27 10,24" fill="${fillLeft}" />
        <polygon points="16,15 22,12 22,24 16,27" fill="${fillRight}" />
        <polygon points="16,7 24,11 16,15 8,11" fill="${fillTop}" />
        <polygon points="8,11 16,15 16,30 8,26" fill="${fillLeft}" />
        <polygon points="16,15 24,11 24,26 16,30" fill="${fillRight}" />
        <polygon points="22,16 28,19 22,22 16,19" fill="${fillTop}" />
        <polygon points="16,19 22,22 22,30 16,27" fill="${fillLeft}" />
        <polygon points="22,22 28,19 28,27 22,30" fill="${fillRight}" />
      </svg>
    </span>
    <span style="
      margin-top: -2px;
      padding: 2px 7px;
      border-radius: 9999px;
      background: rgba(11, 13, 18, 0.92);
      border: 1px solid rgba(232, 196, 116, ${active ? '0.9' : '0.45'});
      color: ${active ? '#fff3c4' : '#f3d999'};
      font-size: 10px;
      font-weight: 700;
      white-space: nowrap;
      box-shadow: 0 2px 8px rgba(0,0,0,0.6);
    ">${formatPriceINR(prop.expected_price)}</span>
  `;
}

function buildZonesGeoJson(
  selectedZoneId?: string,
  customZone?: { label: string; polygon: [number, number][] } | null
): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = MAP_ZONES.map((z) => ({
    type: 'Feature',
    properties: {
      id: z.id,
      label: z.label,
      query: z.query,
      selected: z.id === selectedZoneId ? 1 : 0,
    },
    geometry: {
      type: 'Polygon',
      coordinates: [z.polygon],
    },
  }));
  if (customZone) {
    features.push({
      type: 'Feature',
      properties: {
        id: 'custom',
        label: customZone.label,
        query: customZone.label,
        selected: 1,
      },
      geometry: {
        type: 'Polygon',
        coordinates: [customZone.polygon],
      },
    });
  }
  return {
    type: 'FeatureCollection',
    features,
  };
}

export const ZillowSplitMap: React.FC<ZillowSplitMapProps> = ({
  properties,
  hoveredPropertyId,
  isVisible = true,
  selectedArea = '',
  onSelectArea,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreGL.Map | null>(null);
  const maplibreglRef = useRef<typeof MapLibreGL | null>(null);
  const markersRef = useRef<
    { id: number; prop: PublicProperty; marker: MapLibreGL.Marker; el: HTMLButtonElement }[]
  >([]);
  const onSelectAreaRef = useRef(onSelectArea);
  onSelectAreaRef.current = onSelectArea;

  const [mapReady, setMapReady] = useState(false);
  const [is3D, setIs3D] = useState(true);
  const [isDark, setIsDark] = useState(false);
  const [selectedProperty, setSelectedProperty] = useState<PublicProperty | null>(null);
  const [detectingArea, setDetectingArea] = useState(false);
  const [customZone, setCustomZone] = useState<{
    label: string;
    polygon: [number, number][];
  } | null>(null);
  const [projectedPoints, setProjectedPoints] = useState<string>('');
  const lastPinClickRef = useRef<number>(0);

  const activeZone = useMemo(() => {
    const q = selectedArea.trim().toLowerCase();
    if (!q) return undefined;
    return MAP_ZONES.find(
      (z) => q === z.id || q.includes(z.query.toLowerCase()) || q.includes(z.label.toLowerCase())
    );
  }, [selectedArea]);

  const mappedProperties = useMemo(
    () =>
      properties.map((p) => ({
        prop: p,
        coords: getPropertyCoords(p),
      })),
    [properties]
  );

  // Initialize MapLibre once
  useEffect(() => {
    let cancelled = false;
    let resizeTimer: number | undefined;
    if (!containerRef.current || mapRef.current) return;

    (async () => {
      const mod = await import('maplibre-gl');
      const ml = (mod as unknown as { default?: typeof MapLibreGL }).default || mod;
      if (cancelled || !containerRef.current) return;
      maplibreglRef.current = ml;

      const osmStyle: MapLibreGL.StyleSpecification = {
        version: 8,
        sources: {
          'osm-tiles': {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
          },
        },
        layers: [
          {
            id: 'osm-layer',
            type: 'raster',
            source: 'osm-tiles',
            minzoom: 0,
            maxzoom: 19,
          },
        ],
      };

      const map = new ml.Map({
        container: containerRef.current,
        style: osmStyle,
        center: ALWAR_CENTER,
        zoom: 11.7,
        pitch: 50,
        bearing: -14,
        scrollZoom: false, // Prevents page scroll from getting trapped inside the map
        attributionControl: false,
      });

      const addZoneLayers = () => {
        if (!map.isStyleLoaded()) return;
        if (map.getSource('zone-boundaries')) return;
        try {
          map.addSource('zone-boundaries', {
            type: 'geojson',
            data: buildZonesGeoJson(),
          });
          map.addLayer({
            id: 'zone-fill',
            type: 'fill',
            source: 'zone-boundaries',
            paint: {
              'fill-color': [
                'case',
                ['==', ['get', 'selected'], 1],
                '#00ff66',
                '#f59e0b',
              ],
              'fill-opacity': [
                'case',
                ['==', ['get', 'selected'], 1],
                0.35,
                0.05,
              ],
            },
          });
          map.addLayer({
            id: 'zone-line',
            type: 'line',
            source: 'zone-boundaries',
            paint: {
              'line-color': [
                'case',
                ['==', ['get', 'selected'], 1],
                '#00ff66',
                '#eab308',
              ],
              'line-width': [
                'case',
                ['==', ['get', 'selected'], 1],
                3.5,
                1,
              ],
              'line-opacity': [
                'case',
                ['==', ['get', 'selected'], 1],
                1,
                0.4,
              ],
            },
          });

          map.on('mouseenter', 'zone-fill', () => {
            map.getCanvas().style.cursor = 'pointer';
          });
          map.on('mouseleave', 'zone-fill', () => {
            map.getCanvas().style.cursor = '';
          });
        } catch {
          // Style may still be transitioning during rapid route switches; retry on next load/styledata event
        }
      };

      map.on('click', async (e) => {
        if (Date.now() - lastPinClickRef.current < 250) return;
        if (map.isStyleLoaded() && map.getLayer('zone-fill')) {
          const zoneHits = map.queryRenderedFeatures(e.point, { layers: ['zone-fill'] });
          if (zoneHits.length > 0) {
            const query = zoneHits[0]?.properties?.query as string | undefined;
            if (query) {
              setCustomZone(null);
              onSelectAreaRef.current?.(query);
              return;
            }
          }
        }

        // Clicked anywhere else on the map: reverse-geocode city/area & filter list
        setDetectingArea(true);
        try {
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${e.lngLat.lat}&lon=${e.lngLat.lng}&zoom=11&polygon_geojson=1`
          );
          if (res.ok) {
            const data = await res.json();
            const addr = data?.address || {};
            const areaName = String(
              addr.city ||
                addr.town ||
                addr.village ||
                addr.suburb ||
                addr.county ||
                addr.state_district ||
                ''
            ).trim();
            if (areaName) {
              const cleanArea = areaName.replace(/\s+(Tehsil|District|Division)$/i, '').trim();
              let poly: [number, number][] = makeZoneBox(e.lngLat.lng, e.lngLat.lat, 0.045, 0.032);
              const gj = data?.geojson;
              if (gj?.type === 'Polygon' && Array.isArray(gj.coordinates?.[0])) {
                poly = gj.coordinates[0];
              } else if (gj?.type === 'MultiPolygon' && Array.isArray(gj.coordinates?.[0]?.[0])) {
                poly = gj.coordinates[0][0];
              }
              setCustomZone({
                label: cleanArea,
                polygon: poly,
              });
              onSelectAreaRef.current?.(cleanArea);
            }
          }
        } catch {
          // ignore transient network errors
        } finally {
          setDetectingArea(false);
        }
      });

      const markReadyIfStyled = () => {
        if (cancelled) return;
        if (map.isStyleLoaded()) {
          addZoneLayers();
          map.resize();
          setMapReady(true);
        }
      };

      map.on('load', markReadyIfStyled);
      map.on('styledata', markReadyIfStyled);

      resizeTimer = window.setTimeout(() => {
        if (!cancelled) {
          map.resize();
          if (map.isStyleLoaded()) {
            addZoneLayers();
            setMapReady(true);
          }
        }
      }, 280);

      mapRef.current = map;
    })();

    return () => {
      cancelled = true;
      if (resizeTimer) window.clearTimeout(resizeTimer);
      markersRef.current.forEach((m) => m.marker.remove());
      markersRef.current = [];
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      setMapReady(false);
    };
  }, []);

  // Resize when mobile toggle reveals map
  useEffect(() => {
    if (isVisible && mapRef.current) {
      const t = setTimeout(() => {
        mapRef.current?.resize();
      }, 80);
      return () => clearTimeout(t);
    }
  }, [isVisible]);

  // Sync 2D/3D pitch
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({ pitch: is3D ? 50 : 0, bearing: is3D ? -14 : 0, duration: 450 });
  }, [is3D]);

  // Highlight selected city/area boundary and fit bounds so full boundary is visible
  useEffect(() => {
    const map = mapRef.current;
    const ml = maplibreglRef.current;
    if (!map || !ml || !mapReady) return;
    if (!selectedArea) {
      setCustomZone(null);
    }

    const syncZoneOverlay = (): boolean => {
      if (!map.isStyleLoaded()) return false;
      try {
        // Ensure zone-boundaries source/layers exist even if style loaded late
        if (!map.getSource('zone-boundaries')) {
          map.addSource('zone-boundaries', {
            type: 'geojson',
            data: buildZonesGeoJson(),
          });
          map.addLayer({
            id: 'zone-fill',
            type: 'fill',
            source: 'zone-boundaries',
            paint: {
              'fill-color': ['case', ['==', ['get', 'selected'], 1], '#00ff66', '#f59e0b'],
              'fill-opacity': ['case', ['==', ['get', 'selected'], 1], 0.32, 0.05],
            },
          });
          map.addLayer({
            id: 'zone-line',
            type: 'line',
            source: 'zone-boundaries',
            paint: {
              'line-color': ['case', ['==', ['get', 'selected'], 1], '#00ff66', '#eab308'],
              'line-width': ['case', ['==', ['get', 'selected'], 1], 3, 1],
              'line-opacity': ['case', ['==', ['get', 'selected'], 1], 1, 0.4],
            },
          });
        }

        const src = map.getSource('zone-boundaries') as MapLibreGL.GeoJSONSource | undefined;
        if (src) {
          src.setData(buildZonesGeoJson(activeZone?.id, activeZone ? null : customZone));
        }
        return true;
      } catch {
        return false;
      }
    };

    let pendingStyleSync = false;
    const onStyleReady = () => {
      if (syncZoneOverlay() && pendingStyleSync) {
        pendingStyleSync = false;
        map.off('load', onStyleReady);
        map.off('styledata', onStyleReady);
      }
    };
    if (!syncZoneOverlay()) {
      pendingStyleSync = true;
      map.on('load', onStyleReady);
      map.on('styledata', onStyleReady);
    }

    const targetPoly = activeZone?.polygon || (selectedArea ? customZone?.polygon : undefined);
    if (activeZone) {
      map.flyTo({
        center: activeZone.center,
        zoom: activeZone.zoom,
        pitch: is3D ? 50 : 0,
        bearing: is3D ? -14 : 0,
        duration: 550,
      });
    } else if (targetPoly && targetPoly.length > 0) {
      const zBounds = new ml.LngLatBounds();
      targetPoly.forEach((pt) => zBounds.extend(pt));
      map.fitBounds(zBounds, {
        padding: 70,
        maxZoom: 12.0,
        duration: 550,
      });
    }

    return () => {
      if (pendingStyleSync) {
        map.off('load', onStyleReady);
        map.off('styledata', onStyleReady);
      }
    };
  }, [activeZone, customZone, selectedArea, mapReady, is3D]);

  // Project active zone polygon to SVG screen coordinates on every map move/zoom/pitch
  useEffect(() => {
    const map = mapRef.current;
    const targetPoly = activeZone?.polygon || (selectedArea ? customZone?.polygon : undefined);
    if (!map || !mapReady || !targetPoly || targetPoly.length === 0) {
      setProjectedPoints('');
      return;
    }

    const updateProjection = () => {
      const pts = targetPoly
        .map(([lng, lat]) => {
          const p = map.project([lng, lat]);
          return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
        })
        .join(' ');
      setProjectedPoints(pts);
    };

    updateProjection();
    map.on('move', updateProjection);
    map.on('zoom', updateProjection);
    map.on('pitch', updateProjection);
    map.on('rotate', updateProjection);
    map.on('resize', updateProjection);

    return () => {
      map.off('move', updateProjection);
      map.off('zoom', updateProjection);
      map.off('pitch', updateProjection);
      map.off('rotate', updateProjection);
      map.off('resize', updateProjection);
    };
  }, [activeZone, customZone, selectedArea, mapReady]);

  // Sync gold 3D building markers
  useEffect(() => {
    const map = mapRef.current;
    const ml = maplibreglRef.current;
    if (!map || !ml || !mapReady) return;

    markersRef.current.forEach((m) => m.marker.remove());
    markersRef.current = [];

    const bounds = new ml.LngLatBounds();

    mappedProperties.forEach(({ prop, coords }) => {
      const active =
        prop.property_id === hoveredPropertyId ||
        prop.property_id === selectedProperty?.property_id;

      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'group relative flex flex-col items-center cursor-pointer focus:outline-none';
      el.title = `${prop.title} — ${formatPriceINR(prop.expected_price)}`;
      el.innerHTML = renderPinInnerHtml(prop, active);

      el.addEventListener('click', (e) => {
        e.stopPropagation();
        lastPinClickRef.current = Date.now();
        setSelectedProperty(prop);
        map.flyTo({ center: coords, zoom: Math.max(map.getZoom(), 14), duration: 450 });
      });

      const marker = new ml.Marker({ element: el, anchor: 'center' })
        .setLngLat(coords)
        .addTo(map);

      markersRef.current.push({ id: prop.property_id, prop, marker, el });
      bounds.extend(coords);
    });

    if (!activeZone) {
      if (mappedProperties.length > 0) {
        map.fitBounds(bounds, { padding: 60, maxZoom: 13.8, duration: 500 });
      } else {
        map.flyTo({ center: ALWAR_CENTER, zoom: 11.7, pitch: is3D ? 50 : 0, duration: 400 });
      }
    }
  }, [mappedProperties, mapReady, activeZone, is3D]);

  // Highlight hovered / selected pin without re-fitting bounds
  useEffect(() => {
    markersRef.current.forEach(({ id, prop, el }) => {
      const active = id === hoveredPropertyId || id === selectedProperty?.property_id;
      el.innerHTML = renderPinInnerHtml(prop, active);
      el.style.zIndex = active ? '30' : '10';
    });
  }, [hoveredPropertyId, selectedProperty]);

  const handleRecenter = () => {
    const map = mapRef.current;
    const ml = maplibreglRef.current;
    if (!map || !ml) return;
    setSelectedProperty(null);
    if (activeZone) {
      map.flyTo({
        center: activeZone.center,
        zoom: activeZone.zoom,
        pitch: is3D ? 50 : 0,
        bearing: is3D ? -14 : 0,
        duration: 450,
      });
    } else if (mappedProperties.length > 0) {
      const bounds = new ml.LngLatBounds();
      mappedProperties.forEach(({ coords }) => bounds.extend(coords));
      map.fitBounds(bounds, { padding: 60, maxZoom: 13.8, duration: 450 });
    } else {
      map.flyTo({
        center: ALWAR_CENTER,
        zoom: 11.7,
        pitch: is3D ? 50 : 0,
        bearing: is3D ? -14 : 0,
        duration: 450,
      });
    }
  };

  return (
    <div
      className={`relative w-full h-full min-h-[420px] overflow-hidden select-none transition-colors ${
        isDark ? 'bg-[#0b0d12] Propira-dark-canvas' : 'bg-slate-100'
      }`}
    >
      <style jsx global>{`
        .Propira-dark-canvas .maplibregl-canvas {
          filter: invert(93%) hue-rotate(180deg) brightness(86%) contrast(96%) saturate(55%);
        }
        .Propira-hide-scrollbar {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }
        .Propira-hide-scrollbar::-webkit-scrollbar {
          display: none;
          width: 0;
          height: 0;
        }
      `}</style>

      <div ref={containerRef} className="w-full h-full min-h-[420px]" />

      {/* Crisp Green Area Boundary SVG Overlay (unaffected by dark-mode canvas filter) */}
      {projectedPoints && (
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none z-[5]"
          aria-hidden="true"
        >
          <polygon
            points={projectedPoints}
            fill="rgba(34, 197, 94, 0.24)"
            stroke="#22c55e"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
        </svg>
      )}

      {/* Top Controls: Luxury Pill + Clickable City/Area Boundary Chips */}
      <div className="absolute top-3 left-3 right-3 z-10 flex flex-col items-center gap-2 pointer-events-none">
        <div className="pointer-events-auto flex items-center flex-nowrap gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-full bg-[#0e1118]/90 backdrop-blur-md border border-amber-400/25 shadow-2xl text-xs text-slate-200 max-w-full overflow-x-auto Propira-hide-scrollbar">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/15 text-amber-300 font-bold whitespace-nowrap">
            <Sparkles className="w-3 h-3" />
            {properties.length} Live Pins
          </span>
          <button
            type="button"
            onClick={() => setIs3D((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold whitespace-nowrap cursor-pointer transition ${
              is3D ? 'bg-white/10 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Layers className="w-3 h-3 text-amber-300" />
            <span>{is3D ? '3D View' : '2D View'}</span>
          </button>
          <button
            type="button"
            onClick={() => setIsDark((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-slate-300 hover:text-white font-semibold whitespace-nowrap cursor-pointer"
          >
            {isDark ? <Sun className="w-3 h-3 text-amber-300" /> : <Moon className="w-3 h-3 text-amber-300" />}
            <span>{isDark ? 'Light' : 'Dark'}</span>
          </button>
          <button
            type="button"
            onClick={handleRecenter}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-slate-300 hover:text-white font-semibold whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset</span>
          </button>
        </div>

        {/* City / Area Selector Pills + Remove Boundary */}
        <div className="pointer-events-auto flex items-center flex-nowrap gap-1.5 max-w-full overflow-x-auto Propira-hide-scrollbar px-1 py-0.5">
          {detectingArea && (
            <span className="px-2.5 py-1 rounded-full bg-amber-500 text-slate-950 text-[11px] font-extrabold shadow-md whitespace-nowrap">
              Detecting area...
            </span>
          )}
          {(activeZone || customZone || selectedArea) && (
            <button
              type="button"
              onClick={() => {
                setCustomZone(null);
                onSelectArea?.(null);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold shadow-md whitespace-nowrap cursor-pointer"
            >
              <span>Remove Boundary{selectedArea ? `: ${selectedArea}` : ''}</span>
              <X className="w-3 h-3" />
            </button>
          )}
          {MAP_ZONES.map((z) => {
            const isActive = activeZone?.id === z.id;
            return (
              <button
                key={z.id}
                type="button"
                onClick={() => {
                  setCustomZone(null);
                  onSelectArea?.(isActive ? null : z.query);
                }}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold shadow-md border transition whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-emerald-500 text-white border-emerald-300'
                    : 'bg-[#0e1118]/85 text-slate-200 border-white/15 hover:border-amber-400/60 hover:text-amber-300'
                }`}
              >
                {z.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom-Right Zoom & 2D/3D Controls */}
      <div className="absolute bottom-4 right-3 z-10 flex flex-col rounded-xl bg-[#0e1118]/90 backdrop-blur-md border border-white/15 shadow-xl overflow-hidden text-slate-200">
        <button
          type="button"
          aria-label="Re-center map"
          onClick={handleRecenter}
          className="p-2 hover:bg-white/10 border-b border-white/10 cursor-pointer"
        >
          <Compass className="w-4 h-4 text-amber-300" />
        </button>
        <button
          type="button"
          onClick={() => setIs3D((v) => !v)}
          className="px-2 py-1.5 text-[10px] font-extrabold text-amber-300 hover:bg-white/10 border-b border-white/10 cursor-pointer"
        >
          {is3D ? '2D' : '3D'}
        </button>
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => mapRef.current?.zoomIn({ duration: 250 })}
          className="p-2 hover:bg-white/10 border-b border-white/10 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => mapRef.current?.zoomOut({ duration: 250 })}
          className="p-2 hover:bg-white/10 cursor-pointer"
        >
          <Minus className="w-4 h-4" />
        </button>
      </div>

      {/* Scroll & Click Hint */}
      <div className="hidden lg:flex items-center gap-1.5 absolute bottom-4 left-3 z-10 px-2.5 py-1 rounded-lg bg-[#0e1118]/80 backdrop-blur-xs border border-white/10 text-[10px] font-semibold text-slate-300 shadow-xs pointer-events-none">
        <span>Click any city/area to filter • Use + / - to zoom</span>
      </div>

      {/* Selected Pin Preview Card */}
      {selectedProperty && (
        <div className="absolute bottom-14 left-3 right-14 sm:right-auto sm:w-80 z-20 bg-[#111520]/95 backdrop-blur-md rounded-2xl border border-amber-400/30 shadow-2xl overflow-hidden animate-fade-up text-white">
          <button
            type="button"
            aria-label="Close property preview"
            onClick={() => setSelectedProperty(null)}
            className="absolute top-2 right-2 z-10 w-7 h-7 rounded-full bg-black/50 hover:bg-black/80 text-white flex items-center justify-center shadow-sm cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
          <Link href={`/properties/${selectedProperty.slug}`} className="flex gap-3 p-2.5 hover:bg-white/5 transition">
            <img
              src={getPropImage(selectedProperty)}
              alt={selectedProperty.title}
              className="w-24 h-20 rounded-xl object-cover shrink-0 bg-slate-800"
            />
            <div className="min-w-0 flex-1 flex flex-col justify-between py-0.5">
              <div>
                <p className="text-sm font-extrabold text-amber-300 truncate">
                  {formatPriceINR(selectedProperty.expected_price)}
                </p>
                <p className="text-xs font-bold text-white truncate mt-0.5">
                  {selectedProperty.title}
                </p>
                <p className="text-[11px] text-slate-300 truncate flex items-center gap-1 mt-0.5">
                  <MapPin className="w-3 h-3 text-amber-400 shrink-0" />
                  <span className="truncate">
                    {selectedProperty.sublocality_address || selectedProperty.location || 'Alwar'}
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-2.5 text-[10px] font-semibold text-slate-300 mt-1">
                {selectedProperty.noof_bhk > 0 && (
                  <span className="inline-flex items-center gap-0.5">
                    <BedDouble className="w-3 h-3 text-amber-300" /> {selectedProperty.noof_bhk} BHK
                  </span>
                )}
                {selectedProperty.area && (
                  <span className="inline-flex items-center gap-0.5">
                    <Maximize2 className="w-3 h-3 text-amber-300" /> {selectedProperty.area} {selectedProperty.area_unit_label}
                  </span>
                )}
              </div>
            </div>
          </Link>
        </div>
      )}
    </div>
  );
};
