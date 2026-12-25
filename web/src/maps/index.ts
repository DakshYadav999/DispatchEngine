import { parseWorld, type LoadedWorld } from "@dispatchlab/engine";

// Every `*.network.json` file in this folder becomes a selectable world. With no files here the list is
// empty and the app simply offers the built-in test maps, so the site still builds and runs.
const files = import.meta.glob("./*.network.json", { eager: true, import: "default" }) as Record<string, unknown>;

const LABELS: Record<string, string> = {
    ashiyana: "Ashiyana Colony, Moradabad"
};

export const availableWorlds: LoadedWorld[] = Object.keys(files)
    .sort()
    .flatMap((path) => {
        const id = path.replace(/^.*\//, "").replace(/\.network\.json$/, "");
        try {
            return [parseWorld(files[path], id, LABELS[id] ?? id)];
        } catch (error) {
            // a broken data file must never take the whole app down
            console.error(`Skipping ${path}:`, error);
            return [];
        }
    });
