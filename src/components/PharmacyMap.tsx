import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { Crosshair, Eye } from 'lucide-react';
import { Pharmacy, RouteInfo } from '../types';

interface PharmacyMapProps {
  pharmacies: Pharmacy[];
  selectedPharmacy: Pharmacy | null;
  userLocation: { lat: number; lng: number } | null;
  routeInfo: RouteInfo | null;
  onSelectPharmacy: (pharmacy: Pharmacy) => void;
}

function createPharmacyIcon(isOnDuty: boolean, isSelected: boolean) {
  const fill = isOnDuty ? '#047857' : '#334155';
  const stroke = isSelected ? '#D9F99D' : '#FFFFFF';
  const size = isSelected ? 40 : 30;
  const ring = isSelected
    ? `<circle cx="19" cy="19" r="17" fill="none" stroke="#047857" stroke-width="2.5" opacity="0.45"/>`
    : '';

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 38 38">
      ${ring}
      <circle cx="19" cy="19" r="13" fill="${fill}" stroke="${stroke}" stroke-width="2.5"/>
      <path d="M19 13v12M13 19h12" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round"/>
    </svg>
  `;

  return L.divIcon({
    html: svg,
    className: 'pharmagarde-marker',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function createUserIcon() {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 26 26">
      <circle cx="13" cy="13" r="11" fill="#1D4ED8" fill-opacity="0.18"/>
      <circle cx="13" cy="13" r="6" fill="#1D4ED8" stroke="#FFFFFF" stroke-width="2.5"/>
    </svg>
  `;
  return L.divIcon({
    html: svg,
    className: 'pharmagarde-user-marker',
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  });
}

export function PharmacyMap({
  pharmacies,
  selectedPharmacy,
  userLocation,
  routeInfo,
  onSelectPharmacy,
}: PharmacyMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [-4.2634, 15.2832],
      zoom: 13,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
      routeLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const markersLayer = markersLayerRef.current;
    if (!map || !markersLayer) return;

    markersLayer.clearLayers();

    pharmacies.forEach((pharmacy) => {
      const isSelected = selectedPharmacy?.id === pharmacy.id;
      const marker = L.marker([pharmacy.latitude, pharmacy.longitude], {
        icon: createPharmacyIcon(pharmacy.isOnDuty, isSelected),
      });

      marker.bindTooltip(
        `${pharmacy.name} · ${pharmacy.isOnDuty ? 'De garde' : pharmacy.dutyHours}`,
        { direction: 'top', offset: [0, -12] }
      );

      marker.on('click', () => {
        onSelectPharmacy(pharmacy);
      });

      marker.addTo(markersLayer);
    });

    if (userLocation) {
      L.marker([userLocation.lat, userLocation.lng], {
        icon: createUserIcon(),
      })
        .bindTooltip('Votre position GPS', { direction: 'top', offset: [0, -10] })
        .addTo(markersLayer);
    }
  }, [pharmacies, selectedPharmacy, userLocation, onSelectPharmacy]);

  useEffect(() => {
    const map = mapRef.current;
    const routeLayer = routeLayerRef.current;
    if (!map || !routeLayer) return;

    routeLayer.clearLayers();

    if (routeInfo && routeInfo.coordinates.length >= 2) {
      const polyline = L.polyline(routeInfo.coordinates, {
        color: '#047857',
        weight: 4,
        opacity: 0.92,
      }).addTo(routeLayer);
      map.fitBounds(polyline.getBounds(), { padding: [48, 48] });
      return;
    }

    if (selectedPharmacy) {
      map.setView([selectedPharmacy.latitude, selectedPharmacy.longitude], 14, {
        animate: true,
      });
    } else if (pharmacies.length > 0) {
      const bounds = L.latLngBounds(pharmacies.map((p) => [p.latitude, p.longitude]));
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 13 });
    }
  }, [selectedPharmacy, routeInfo, pharmacies]);

  const handleFitAll = () => {
    const map = mapRef.current;
    if (!map || pharmacies.length === 0) return;
    const points: Array<[number, number]> = pharmacies.map((p) => [p.latitude, p.longitude]);
    if (userLocation) points.push([userLocation.lat, userLocation.lng]);
    map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 13 });
  };

  const handleFocusUser = () => {
    const map = mapRef.current;
    if (!map || !userLocation) return;
    map.setView([userLocation.lat, userLocation.lng], 13, { animate: true });
  };

  return (
    <div className="relative w-full h-[380px] lg:h-[430px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
      <div ref={containerRef} className="w-full h-full" />

      {/* Functional map controls overlay */}
      <div className="absolute top-3 right-3 z-[400] flex items-center gap-1.5">
        {userLocation && (
          <button
            type="button"
            onClick={handleFocusUser}
            className="px-2.5 py-1.5 text-xs font-medium bg-white/95 text-slate-800 border border-slate-200 rounded-lg shadow-sm hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Crosshair className="w-3.5 h-3.5 text-blue-700" />
            Ma position
          </button>
        )}
        <button
          type="button"
          onClick={handleFitAll}
          className="px-2.5 py-1.5 text-xs font-medium bg-white/95 text-slate-800 border border-slate-200 rounded-lg shadow-sm hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5 text-emerald-700" />
          Vue réseau ({pharmacies.length})
        </button>
      </div>

      {/* Bottom-left compact map legend */}
      <div className="hidden sm:flex absolute bottom-3 left-3 z-[400] items-center gap-3 px-3 py-1.5 bg-white/95 border border-slate-200 rounded-lg text-[11px] font-medium text-slate-700 shadow-sm">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-700 inline-block" />
          De garde
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-slate-700 inline-block" />
          Standard
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-blue-700 inline-block" />
          GPS
        </span>
      </div>
    </div>
  );
}
