import { useEffect, useRef } from "react";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import { VISIBLE_WORLD, WORLD } from "./drawState";
import { gridToLatLng, type GeoSetup } from "./geo";

type Props = { geo: GeoSetup };

// A locked map. It cannot be panned or zoomed, so it always shows exactly the area the canvas draws.
export function MapBackdrop({ geo }: Props) {
    const ref = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        const el = ref.current;
        if (el === null) return;

        const southWest = gridToLatLng({ x: VISIBLE_WORLD.minX, y: VISIBLE_WORLD.maxY }, WORLD, geo);
        const northEast = gridToLatLng({ x: VISIBLE_WORLD.maxX, y: VISIBLE_WORLD.minY }, WORLD, geo);
        const bounds = L.latLngBounds(
            [southWest.lat, southWest.lng],
            [northEast.lat, northEast.lng]
        );

        const map = L.map(el, {
            zoomSnap: 0, // allow a fractional zoom so the bounds fit the box exactly
            zoomControl: false,
            attributionControl: false, // the credit is drawn by the page, above the canvas
            dragging: false,
            scrollWheelZoom: false,
            doubleClickZoom: false,
            boxZoom: false,
            keyboard: false,
            touchZoom: false,
            fadeAnimation: false,
            zoomAnimation: false
        });

        const layerOptions: L.TileLayerOptions & { referrerPolicy?: string } = {
            maxZoom: 19,
            referrerPolicy: "strict-origin-when-cross-origin"
        };
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", layerOptions).addTo(map);

        const fit = (): void => {
            map.invalidateSize({ animate: false });
            map.fitBounds(bounds, { animate: false, padding: [0, 0] });
        };
        const observer = new ResizeObserver(() => {
            if (el.clientWidth > 0 && el.clientHeight > 0) fit();
        });
        observer.observe(el);

        return () => {
            observer.disconnect();
            map.remove();
        };
    }, [geo]);

    return <div ref={ref} className="map-backdrop" aria-hidden="true" />;
}