import { describe, expect, it, vi } from "vitest";
import { localAvailability, localRecognition, startListening, type RecognitionCtor } from "../recognition";

// 規劃的〈語音辨識評分〉 只在保證裝置上辨識的瀏覽器提供 不退回雲端 用功能偵測 不看 UA

function fakeCtor({ status = "available", local = true, honorsLocal = true }: { status?: string | Error; local?: boolean; honorsLocal?: boolean } = {}) {
  const started: (MediaStreamTrack | undefined)[] = [];
  const created: Record<string, unknown>[] = [];
  class Fake {
    lang = "";
    continuous = false;
    interimResults = true;
    maxAlternatives = 3;
    onresult = null;
    onerror = null;
    onend = null;
    constructor() {
      created.push(this as unknown as Record<string, unknown>);
    }
    start(track?: MediaStreamTrack) {
      started.push(track);
    }
    stop() {}
    abort() {}
    static available = vi.fn(async () => {
      if (status instanceof Error) throw status;
      return status;
    });
    static install = vi.fn(async () => true);
  }
  if (local) {
    Object.defineProperty(Fake.prototype, "processLocally", {
      get(this: { local?: boolean }) {
        return Boolean(this.local);
      },
      set(this: { local?: boolean }, value: boolean) {
        if (honorsLocal) this.local = value;
      },
    });
  }
  return { ctor: Fake as unknown as RecognitionCtor, started, created };
}

describe("偵測裝置上的語音辨識", () => {
  it("沒有 SpeechRecognition 的瀏覽器（Firefox Android 這類）不出現", () => {
    expect(localRecognition({})).toBeNull();
  });

  it("只有舊的 webkitSpeechRecognition、沒有 available 與 processLocally（Safari、舊版 Chrome，聲音可能送雲端）不出現", () => {
    function Old() {}
    expect(localRecognition({ webkitSpeechRecognition: Old })).toBeNull();
  });

  it("有 available 與 install 但不能要求只在裝置上辨識（沒有 processLocally）不出現", () => {
    expect(localRecognition({ SpeechRecognition: fakeCtor({ local: false }).ctor })).toBeNull();
  });

  it("三個都有（Chrome 139 起的 webkit 前綴也算）才提供", () => {
    const { ctor } = fakeCtor();

    expect(localRecognition({ SpeechRecognition: ctor })).toBe(ctor);
    expect(localRecognition({ webkitSpeechRecognition: ctor })).toBe(ctor);
  });

  it("問韓文能不能在裝置上辨識：一定帶 processLocally，回 unavailable 或問不到都當作不能", async () => {
    const { ctor } = fakeCtor({ status: "downloadable" });

    expect(await localAvailability(ctor)).toBe("downloadable");
    expect(ctor.available).toHaveBeenCalledWith({ langs: ["ko-KR"], processLocally: true });
    expect(await localAvailability(fakeCtor({ status: "unavailable" }).ctor)).toBe("unavailable");
    expect(await localAvailability(fakeCtor({ status: "something-new" }).ctor)).toBe("unavailable");
    expect(await localAvailability(fakeCtor({ status: new Error("x") }).ctor)).toBe("unavailable");
  });
});

describe("開始辨識", () => {
  it("設成韓文、只在裝置上辨識，用錄音的麥克風", () => {
    const { ctor, started, created } = fakeCtor();
    const track = { kind: "audio" } as MediaStreamTrack;

    expect(startListening(ctor, track)).not.toBeNull();
    expect(created[0]).toMatchObject({ lang: "ko-KR", processLocally: true });
    expect(started).toEqual([track]);
  });

  it("processLocally 設不上去就不辨識：不會退回雲端", () => {
    const { ctor, started } = fakeCtor({ honorsLocal: false });

    expect(startListening(ctor, null)).toBeNull();
    expect(started).toEqual([]);
  });
});
