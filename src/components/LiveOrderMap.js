'use client';

import { useEffect, useRef, useState } from 'react';

function coordinates(location) {
  if (!Number.isFinite(location?.latitude) || !Number.isFinite(location?.longitude)) return null;
  return [location.latitude, location.longitude];
}

export default function LiveOrderMap({ delivery, riders = [], assignedRider, onSelectDelivery }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);
  const leafletRef = useRef(null);
  const onSelectRef = useRef(onSelectDelivery);
  const fittedRef = useRef(false);
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    onSelectRef.current = onSelectDelivery;
  }, [onSelectDelivery]);

  useEffect(() => {
    let disposed = false;
    import('leaflet').then(({ default: L }) => {
      if (disposed || !containerRef.current) return;
      leafletRef.current = L;
      const map = L.map(containerRef.current, { scrollWheelZoom: false }).setView([30.3753, 69.3451], 5);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19
      }).addTo(map);
      mapRef.current = map;
      layerRef.current = L.layerGroup().addTo(map);
      setMapReady(true);
      map.on('click', (event) => {
        onSelectRef.current?.({ latitude: event.latlng.lat, longitude: event.latlng.lng });
      });
    });

    return () => {
      disposed = true;
      mapRef.current?.remove();
      mapRef.current = null;
      layerRef.current = null;
      leafletRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    const layer = layerRef.current;
    if (!map || !L || !layer) return;

    layer.clearLayers();
    const markers = [];
    const addMarker = (position, color, label) => {
      if (!position) return;
      const marker = L.circleMarker(position, {
        radius: 9,
        color,
        fillColor: color,
        fillOpacity: 0.95,
        weight: 3
      }).addTo(layer);
      const tooltip = document.createElement('span');
      tooltip.textContent = label;
      marker.bindTooltip(tooltip);
      markers.push(marker);
    };

    const deliveryPosition = coordinates(delivery);
    addMarker(deliveryPosition, '#e11d48', 'Delivery location');
    const riderPosition = coordinates(assignedRider);
    if (riderPosition) {
      addMarker(riderPosition, '#2563eb', 'Assigned rider');
    } else {
      riders.forEach((rider) => {
        const position = coordinates({ latitude: rider.currentLatitude, longitude: rider.currentLongitude });
        addMarker(position, '#059669', rider.name);
      });
    }

    if (!fittedRef.current && markers.length > 0) {
      const bounds = L.latLngBounds(markers.map((marker) => marker.getLatLng()));
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
      if (markers.length === 1 && map.getZoom() > 14) map.setZoom(14);
      fittedRef.current = true;
    }
  }, [delivery, riders, assignedRider, mapReady]);

  return (
    <div
      ref={containerRef}
      className="h-72 w-full overflow-hidden rounded-lg border border-slate-200 sm:h-96"
      aria-label="Interactive OpenStreetMap showing delivery location and available riders"
    />
  );
}
