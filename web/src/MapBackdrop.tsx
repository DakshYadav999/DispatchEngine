import { useEffect, useRef } from "react";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { GeoBounds } from "./viewport";
import { TILE_TIMEOUT_MS, shouldFallBack } from "./tileHealth";

type Props = { bounds: GeoBounds; onUnavailable: () => void };
function fit(map: L.Map, b: GeoBounds): void {
    if (!map.getContainer().clientWidth || !map.getContainer().clientHeight) return;
    map.invalidateSize({ animate: false });
    map.fitBounds([[b.south, b.west], [b.north, b.east]], { animate: false, padding: [0, 0] });
}

// Canvas owns navigation. Leaflet renders the same camera bounds underneath it.
export function MapBackdrop({ bounds, onUnavailable }: Props) {
    const el = useRef<HTMLDivElement>(null);
    const map = useRef<L.Map | null>(null);
    const latest = useRef({ bounds, onUnavailable });
    useEffect(() => { latest.current = { bounds, onUnavailable }; }, [bounds, onUnavailable]);
    useEffect(() => {
        if (!el.current) return;
        const instance = L.map(el.current, {
            zoomSnap: 0, zoomControl: false, attributionControl: false,
            dragging: false, scrollWheelZoom: false, doubleClickZoom: false,
            boxZoom: false, keyboard: false, touchZoom: false,
            fadeAnimation: false, zoomAnimation: false, zoom: 12, center: [0, 0]
        });
        map.current = instance;
        fit(instance, latest.current.bounds);
        const options: L.TileLayerOptions & { referrerPolicy?: string } = {
            maxZoom: 19, referrerPolicy: "strict-origin-when-cross-origin"
        };
        const layer = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", options);
        let loaded = 0, failed = 0, reported = false;
        const started = performance.now();
        const check = () => {
            if (!reported && shouldFallBack({ loaded, failed, elapsedMs: performance.now() - started })) {
                reported = true; latest.current.onUnavailable();
            }
        };
        layer.on("tileload", () => { loaded++; check(); });
        layer.on("tileerror", () => { failed++; check(); });
        layer.addTo(instance);
        const timer = window.setTimeout(check, TILE_TIMEOUT_MS + 50);
        const observer = new ResizeObserver(() => fit(instance, latest.current.bounds));
        observer.observe(el.current);
        return () => {
            window.clearTimeout(timer); observer.disconnect(); instance.remove(); map.current = null;
        };
    }, []);
    useEffect(() => { if (map.current) fit(map.current, bounds); }, [bounds]);
    return <div ref={el} className="map-backdrop" aria-hidden="true" />;
}
