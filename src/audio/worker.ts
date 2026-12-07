// Computes the samples off the main thread (the crowd alone takes about a second).
import { SAMPLE_KEYS, generate } from './synth';

for (const key of SAMPLE_KEYS) {
  const sample = generate(key);
  self.postMessage({ key, sample }, { transfer: sample.channels.map((c) => c.buffer) });
}
