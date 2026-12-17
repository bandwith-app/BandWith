/**
 * Local transcription experiment for a musician's own audio.
 * Input: mono float PCM at 11025 Hz, and confirmed boundaries in milliseconds.
 * Output: hypotheses for review. No player, network, storage or Song writes.
 */
export const RATE = 11025;
export const LIMIT_SECONDS = 60;
export type TriadInput = { samples: Float32Array; sampleRate: number; edgesMs: number[] };
export type Candidate = {
  fromMs: number;
  toMs: number;
  state: 'quiet' | 'uncertain' | 'candidate';
  token: string | null;
  /** Spectral evidence gap, not a probability. */
  margin: number;
};

const names = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
// Analyse a range of guitar and keyboard fundamentals in standard tuning.
const bins = Array.from({ length: 45 }, (_, k) => {
  const midi = 40 + k;
  const hz = 440 * 2 ** ((midi - 69) / 12);
  return { pc: midi % 12, coeff: 2 * Math.cos(2 * Math.PI * hz / RATE) };
});

function inspect(samples: Float32Array, fromMs: number, toMs: number): Candidate {
  const start = Math.round(fromMs * RATE / 1000);
  const end = Math.round(toMs * RATE / 1000);
  const n = Math.min(end - start, Math.round(0.46 * RATE));
  const base = start + Math.floor((end - start - n) / 2);
  const frame = new Float64Array(n);
  let power = 0;
  for (let t = 0; t < n; t++) {
    const x = samples[base + t];
    power += x * x;
    frame[t] = x * (0.5 - 0.5 * Math.cos(2 * Math.PI * t / (n - 1)));
  }
  const empty = { fromMs, toMs, token: null, margin: 0 };
  if (power / n < 1e-7) return { ...empty, state: 'quiet' };
  // Goertzel filters at MIDI frequencies. Suppress much weaker neighbours.
  const spectrum = bins.map(({ coeff }) => {
    let prev = 0, older = 0;
    for (let t = 0; t < n; t++) {
      const next = frame[t] + coeff * prev - older;
      older = prev;
      prev = next;
    }
    return Math.sqrt(Math.max(0, prev * prev + older * older - coeff * prev * older)) * 4 / n;
  });
  const high = Math.max(...spectrum);
  if (high < 0.18 * Math.sqrt(power / n)) return { ...empty, state: 'uncertain' };
  const chroma = new Float64Array(12);
  let sum = 0;
  spectrum.forEach((x, i) => {
    // Keep near-ties one semitone apart so a conflicting third costs confidence.
    const neighbor = Math.max(spectrum[i - 1] ?? 0, spectrum[i + 1] ?? 0);
    if (x < high * 0.08 || x < neighbor * 0.76) return;
    chroma[bins[i].pc] += x;
    sum += x;
  });
  if (!sum) return { ...empty, state: 'uncertain' };
  let top = -1, second = -1, weakest = 0, token = '';
  for (let root = 0; root < 12; root++) {
    for (const third of [3, 4]) {
      const a = chroma[root], b = chroma[(root + third) % 12], c = chroma[(root + 7) % 12];
      const score = (a + b + c) / sum;
      if (score > top) {
        second = top;
        top = score;
        weakest = Math.min(a, b, c) / sum;
        token = names[root] + (third === 3 ? '-' : '');
      } else second = Math.max(second, score);
    }
  }
  const margin = top - second;
  // Deliberately conservative, uncalibrated thresholds. Never fill gaps by default.
  if (top < 0.69 || weakest < 0.085 || margin < 0.075) {
    return { ...empty, state: 'uncertain', margin };
  }
  return { fromMs, toMs, state: 'candidate', token, margin };
}

export function analyzeTriads(input: TriadInput): Candidate[] {
  const { samples, sampleRate, edgesMs } = input;
  if (sampleRate !== RATE || !(samples instanceof Float32Array) ||
      samples.length < 1 || samples.length > RATE * LIMIT_SECONDS) throw new RangeError('invalid_pcm');
  if (!Array.isArray(edgesMs) || edgesMs.length < 2 || edgesMs.length > 241) throw new RangeError('invalid_edges');
  for (const x of samples) if (!Number.isFinite(x)) throw new RangeError('invalid_pcm');
  for (let i = 0; i < edgesMs.length; i++) {
    const at = edgesMs[i];
    if (!Number.isFinite(at) || at < 0 || Math.round(at * RATE / 1000) > samples.length ||
        (i > 0 && (at - edgesMs[i - 1] < 249.9 || at - edgesMs[i - 1] > 1500.1))) {
      throw new RangeError('invalid_edges');
    }
  }
  return edgesMs.slice(1).map((to, i) => inspect(samples, edgesMs[i], to));
}
