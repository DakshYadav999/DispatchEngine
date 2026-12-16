export type TileStats = { loaded: number; failed: number; elapsedMs: number };

export const TILE_TIMEOUT_MS = 8000;

// Decide whether the map has clearly stopped working. Slow or partial loading is not a failure.
export function shouldFallBack(s: TileStats): boolean {
    if (s.loaded > 0) {
        // some tiles arrived: only give up when failures clearly dominate
        return s.failed >= 12 && s.failed > 2 * s.loaded;
    }
    if (s.failed >= 4) return true; // nothing loaded and several requests failed
    return s.elapsedMs >= TILE_TIMEOUT_MS; // nothing at all after a long wait
}