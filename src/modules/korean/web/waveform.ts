// 跟讀的波形與長度 錄音在瀏覽器裡解碼後算 不送任何地方

/** 每一段取最大的振幅 除以整段最大的 換成 0 到 1 全是靜音時都是 0 */
export function waveBars(samples: ArrayLike<number>, count: number): number[] {
  const size = Math.max(1, Math.ceil(samples.length / count));
  const peaks = Array.from({ length: count }, (_, bar) => {
    let peak = 0;
    for (let i = bar * size; i < Math.min(samples.length, (bar + 1) * size); i++) peak = Math.max(peak, Math.abs(samples[i]));
    return peak;
  });
  const top = Math.max(...peaks);
  return peaks.map((peak) => (top === 0 ? 0 : peak / top));
}

/** 每 20 毫秒算一次音量 */
const FRAME_SECONDS = 0.02;
/** 整段最大音量的這個比例以上算有聲音 背景的雜音才不會算進去 */
const VOICE_RATIO = 0.15;
/** 整段都比這個小就是沒錄到聲音 */
const SILENCE_RMS = 0.005;

/** 去掉頭尾的靜音 回傳有聲音的那一段在第幾秒 跟示範比語速用 */
export function voicedSpan(samples: ArrayLike<number>, sampleRate: number): { start: number; end: number } | null {
  const frame = Math.max(1, Math.round(sampleRate * FRAME_SECONDS));
  const levels: number[] = [];
  for (let at = 0; at < samples.length; at += frame) {
    let sum = 0;
    const end = Math.min(samples.length, at + frame);
    for (let i = at; i < end; i++) sum += samples[i] * samples[i];
    levels.push(Math.sqrt(sum / (end - at)));
  }
  const loudest = Math.max(0, ...levels);
  if (loudest < SILENCE_RMS) return null;
  const voiced = (level: number) => level >= loudest * VOICE_RATIO;
  const first = levels.findIndex(voiced);
  const last = levels.findLastIndex(voiced);
  return { start: (first * frame) / sampleRate, end: Math.min(samples.length, (last + 1) * frame) / sampleRate };
}
