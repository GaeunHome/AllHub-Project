import { describe, expect, it } from "vitest";
import { voicedSpan, waveBars } from "../waveform";

const RATE = 8000;
const silence = (seconds: number) => new Array<number>(Math.round(seconds * RATE)).fill(0);
const tone = (seconds: number, amplitude: number) => Array.from({ length: Math.round(seconds * RATE) }, (_, i) => amplitude * Math.sin((2 * Math.PI * 440 * i) / RATE));

describe("錄音的波形", () => {
  it("每一段取最大的振幅（正負都算），除以整段最大的", () => {
    expect(waveBars([0, 0.5, -1, 0.25], 2)).toEqual([0.5, 1]);
  });

  it("全是靜音時每一條都是 0，不會除以 0", () => {
    expect(waveBars([0, 0, 0, 0], 4)).toEqual([0, 0, 0, 0]);
  });
});

describe("去掉頭尾靜音後的長度（跟示範比語速）", () => {
  it("前後各 0.5 秒靜音、中間 1 秒的聲音：從 0.5 秒到 1.5 秒", () => {
    const span = voicedSpan([...silence(0.5), ...tone(1, 0.5), ...silence(0.5)], RATE);

    expect(span?.start).toBeCloseTo(0.5, 2);
    expect(span?.end).toBeCloseTo(1.5, 2);
  });

  it("背景有很小的雜音也不算進去：雜音是聲音的 1/20", () => {
    const span = voicedSpan([...tone(0.5, 0.02), ...tone(1, 0.4), ...tone(0.5, 0.02)], RATE);

    expect(span?.start).toBeCloseTo(0.5, 2);
    expect(span?.end).toBeCloseTo(1.5, 2);
  });

  it("整段都沒有聲音是 null", () => {
    expect(voicedSpan(silence(1), RATE)).toBeNull();
  });
});
