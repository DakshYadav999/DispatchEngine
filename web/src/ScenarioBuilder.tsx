import { useState } from "react";
import { LIMITS, PRESETS, PRESET_LABELS, presetConfig, validateConfig, type ScenarioConfig, type Preset } from "./scenarioConfig";

type Props = { config: ScenarioConfig; onApply: (config: ScenarioConfig) => void; onClose: () => void };
export function ScenarioBuilder({ config, onApply, onClose }: Props) {
    const [draft, setDraft] = useState(config);
    const error = validateConfig(draft);
    return (
        <section className="builder-popover" aria-label="Scenario configuration">
            <h2>Configure scenario</h2>
            <label className="field"><span>Preset</span>
                <select value={draft.preset} onChange={e => setDraft(presetConfig(e.target.value as Preset, draft.seed))}>
                    {PRESETS.map(p => <option key={p} value={p}>{PRESET_LABELS[p]}</option>)}
                </select>
            </label>
            <div className="builder-fields">
                {(["drivers", "restaurants", "orders", "seed"] as const).map(key => (
                    <label className="field" key={key}><span>{key}</span>
                        <input type="number" min={key === "seed" ? 0 : 1} max={LIMITS[key]} step={1}
                            value={Number.isNaN(draft[key]) ? "" : draft[key]}
                            onChange={e => setDraft({ ...draft, [key]: e.target.value === "" ? NaN : Number(e.target.value) })} />
                    </label>
                ))}
            </div>
            <div className="seed-tools">
                <button type="button" onClick={() => {
                    const values = new Uint32Array(1);
                    crypto.getRandomValues(values);
                    setDraft(old => ({ ...old, seed: values[0]! & 0x7fffffff }));
                }}>Random seed</button>
                <span className="seed-help" tabIndex={0} aria-label="The same seed and settings reproduce the same scenario."
                    title="The same seed and settings reproduce the same scenario.">ⓘ Seed help
                    <span role="tooltip">The same seed and settings reproduce the same scenario.</span>
                </span>
            </div>
            <p className="note">Preset changes reset the suggested counts. Applying a scenario restarts replay and clears manual orders.</p>
            {error && <p role="alert" className="warning">{error}</p>}
            <div className="buttons">
                <button disabled={error !== null} onClick={() => onApply(draft)}>Apply scenario</button>
                <button onClick={onClose}>Cancel</button>
            </div>
        </section>
    );
}
