import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, resolve } from "node:path";
import { convertOsm } from "./osm/convert.js";
import { parseOsm } from "./osm/parseOsm.js";

// Offline conversion: OpenStreetMap XML -> the road network the simulation uses.
// Usage: npx tsx experiments/src/importOsm.ts data/ashiyana.osm [--out file.json] [--report file.txt] [--margin metres]
// It makes no network requests.

function option(name: string): string | undefined {
    const i = process.argv.indexOf(`--${name}`);
    return i === -1 ? undefined : process.argv[i + 1];
}

function fail(message: string): never {
    console.error(message);
    process.exit(1);
}

const input = process.argv[2];
if (input === undefined || input.startsWith("--")) {
    fail("Usage: npx tsx experiments/src/importOsm.ts <file.osm> [--out file.json] [--report file.txt] [--margin metres]");
}

const inputPath = resolve(input);
const stem = inputPath.slice(0, inputPath.length - extname(inputPath).length);
const outPath = resolve(option("out") ?? `${stem}.network.json`);
const reportPath = resolve(option("report") ?? `${stem}.report.txt`);
const marginText = option("margin");
const margin = marginText === undefined ? 20 : Number(marginText);
if (!Number.isFinite(margin) || margin < 0) fail("--margin must be a number of metres, 0 or more");

try {
    const bytes = readFileSync(inputPath);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const result = convertOsm(parseOsm(bytes.toString("utf8")), {
        sourceName: basename(inputPath),
        sourceSha256: sha256,
        margin
    });
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, JSON.stringify(result.document));
    writeFileSync(reportPath, `${result.report}\n`);
    console.log(result.report);
    console.log(`\nwrote ${outPath}\nwrote ${reportPath}`);
} catch (error) {
    fail(`Conversion failed: ${error instanceof Error ? error.message : String(error)}`);
}
