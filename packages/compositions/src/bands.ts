const MIN_HZ = 60;
const MAX_HZ = 11_000;

/** Groups linear FFT bins into `bars` logarithmic bands and maps their level (dB) to 0..1. */
export function logBands(spectrum: number[], sampleRate: number, bars: number): number[] {
  const hzPerBin = sampleRate / 2 / spectrum.length;
  const at = (i: number) => (MIN_HZ * (MAX_HZ / MIN_HZ) ** (i / bars)) / hzPerBin;
  const level = (bin: number) => {
    const i = Math.min(spectrum.length - 1, Math.floor(bin));
    const next = Math.min(spectrum.length - 1, i + 1);
    return spectrum[i]! + (spectrum[next]! - spectrum[i]!) * (bin - i);
  };
  return Array.from({ length: bars }, (_, b) => {
    const lo = at(b);
    const hi = at(b + 1);
    // Low bands are narrower than one FFT bin: interpolate there, take the peak elsewhere.
    let peak = level((lo + hi) / 2);
    for (let i = Math.ceil(lo); i < hi && i < spectrum.length; i++) peak = Math.max(peak, spectrum[i]!);
    // Music gets quieter towards the treble; a gentle tilt keeps the right side of the band alive.
    const db = 20 * Math.log10(Math.max(peak, 1e-6)) + (b / bars) * 14;
    return Math.max(0, Math.min(1, (db + 62) / 58)) ** 1.5;
  });
}
