// One-shot SFX generator for Table Turn: TimeUpChime, RoundTick, ScorePop.
// Fully local synthesis (no network, no sign-in).
const fs = require('fs');
const path = require('path');

const ENGINE = '~/.claude/plugins/cache/ls-extensions/ls-clad/1.1.0/skills/build-sfx/tools';
const audio = require(ENGINE);
const SR = audio.SAMPLE_RATE;

const PROJECT_ASSETS_SFX = '<project>/Assets/GeneratedSFX';
fs.mkdirSync(PROJECT_ASSETS_SFX, { recursive: true });

function fit(src, seconds) {
    const out = new Float32Array(Math.floor(seconds * SR));
    out.set(src.subarray(0, Math.min(src.length, out.length)));
    return out;
}

// Two-note bell chime, second note a fourth higher. Mono (played spatially),
// so no reverb/pan/chorus (those promote to stereo). uiNotify was the closest
// preset but is 1.4 s and stereo via its reverb step.
function timeUpChime() {
    const dur = 0.7;
    const shape = (b, rate) => { for (let i = 0; i < b.length; i++) b[i] *= Math.exp(-rate * i / SR); return b; };
    const n1 = shape(audio.synth_voices.bell(79, 0.5, 100, 240), 4.5); // G5
    const n2 = shape(audio.synth_voices.bell(84, 0.5, 96, 240), 5.5);  // C6
    const out = new Float32Array(Math.floor(dur * SR));
    const add = (src, atSec, g) => {
        const off = Math.floor(atSec * SR);
        const n = Math.min(src.length, out.length - off);
        for (let i = 0; i < n; i++) out[off + i] += src[i] * g;
    };
    add(n1, 0, 0.6);
    add(n2, 0.17, 0.6);
    const fx = audio.mix_bus.applyFx(out, { hpf: 200, gain: 0.85 });
    audio.fadeOut(fx, 0.12);
    return fx;
}

// Soft wooden click: tiny filtered click + short inharmonic-ish tonal body.
function roundTick() {
    const hit = audio.transient_designer.designImpact({
        attack: { kind: 'click', durationMs: 4, lpHz: 3200, hpHz: 500, gain: 0.35 },
        body:   { kind: 'tonal', freq: 520, partials: 3, decay: 0.045, hpHz: 150, lpHz: 3000, gain: 0.7 },
        totalDuration: 0.1,
    });
    const out = fit(hit, 0.1);
    audio.fadeOut(out, 0.008);
    return out;
}

// Bubble pop preset, padded to the requested length.
function scorePop() {
    const out = fit(audio.sfx_presets.uiPop({ pitch: 2 }), 0.12);
    audio.fadeOut(out, 0.006);
    return out;
}

const jobs = [
    { name: 'TimeUpChime', render: timeUpChime, ceiling: 0.9 },
    { name: 'RoundTick',   render: roundTick,   ceiling: 0.5 },  // quiet by design
    { name: 'ScorePop',    render: scorePop,    ceiling: 0.7 },  // soft
];

const report = [];
for (const j of jobs) {
    const buf = j.render();
    if (buf.left) throw new Error(j.name + ' rendered stereo, expected mono');
    audio.mix_bus.masterChain(buf, { normalize: 'peak', peakCeiling: j.ceiling });
    const file = path.join(PROJECT_ASSETS_SFX, j.name + '.wav');
    audio.WavBuilder.write(buf, file);

    // Read back from disk and measure.
    const w = fs.readFileSync(file);
    const channels = w.readUInt16LE(22), rate = w.readUInt32LE(24), bits = w.readUInt16LE(34);
    const dataSize = w.readUInt32LE(40);
    const n = dataSize / 2;
    let peak = 0, sumSq = 0, nan = false;
    for (let i = 0; i < n; i++) {
        const s = w.readInt16LE(44 + i * 2) / 32768;
        if (Number.isNaN(s)) nan = true;
        if (Math.abs(s) > peak) peak = Math.abs(s);
        sumSq += s * s;
    }
    const last = Math.abs(w.readInt16LE(44 + (n - 1) * 2) / 32768);
    report.push({
        name: j.name, path: file, bytes: w.length, channels, rate, bits,
        duration_s: +(n / channels / rate).toFixed(3),
        peak_db: +(20 * Math.log10(peak)).toFixed(2),
        rms_db: +(10 * Math.log10(sumSq / n)).toFixed(2),
        last_sample: +last.toFixed(5), nan,
    });
}
console.log(JSON.stringify(report, null, 2));
