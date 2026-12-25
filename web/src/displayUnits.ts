// The real-road demo assumes one simulated tick is one minute. This is a
// presentation convention, not a measured travel-time calibration.
export const WORLD_SECONDS_PER_TICK = 60;

export function formatSeconds(seconds: number): string {
    if (!Number.isFinite(seconds) || seconds < 0) return "n/a";
    const rounded = Math.round(seconds);
    const minutes = Math.floor(rounded / 60);
    const remainder = rounded % 60;
    if (minutes === 0) return String(remainder) + " sec";
    if (remainder === 0) return String(minutes) + " min";
    return String(minutes) + " min " + String(remainder) + " sec";
}

export function formatDuration(ticks: number, secondsPerTick?: number): string {
    return secondsPerTick === undefined
        ? ticks.toFixed(1) + " ticks"
        : formatSeconds(ticks * secondsPerTick);
}
