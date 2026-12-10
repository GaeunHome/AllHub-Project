type Timed = { start: number; end: number };

type Spans = { maxEnd: Float64Array; maxEndIndex: Int32Array };

/**
 * 到每一句為止最晚的結束時間與是哪一句 往前找時前面都結束了就能停
 * 同一份字幕只算一次
 */
const spansCache = new WeakMap<readonly Timed[], Spans>();

function spansOf(cues: readonly Timed[]): Spans {
  const cached = spansCache.get(cues);
  if (cached) return cached;
  const maxEnd = new Float64Array(cues.length);
  const maxEndIndex = new Int32Array(cues.length);
  for (let i = 0; i < cues.length; i++) {
    const previous = i > 0 ? maxEnd[i - 1] : -Infinity;
    // 長度 0 的句子從來不顯示 不能當成空檔前最後顯示的那句
    const later = cues[i].end > cues[i].start && cues[i].end >= previous;
    maxEnd[i] = later ? cues[i].end : previous;
    maxEndIndex[i] = later ? i : i > 0 ? maxEndIndex[i - 1] : -1;
  }
  const spans = { maxEnd, maxEndIndex };
  spansCache.set(cues, spans);
  return spans;
}

/** 開始時間不晚於 ms 的最後一句 二分搜尋 */
function lastStartedIndex(cues: readonly Timed[], ms: number): number {
  let low = 0;
  let high = cues.length - 1;
  let last = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (cues[mid].start <= ms) {
      last = mid;
      low = mid + 1;
    } else high = mid - 1;
  }
  return last;
}

type FindOptions = {
  /** 空檔不超過這個長度時繼續顯示上一句 換句時字幕框才不會閃一下 */
  bridgeGapMs?: number;
};

/**
 * cue 要依開始時間排序 含開始不含結束 重疊時取開始最晚而且仍涵蓋的那句
 * 沒有回 -1 播放器每一幀都會呼叫 所以用二分搜尋
 */
export function findCueIndex(cues: readonly Timed[], ms: number, { bridgeGapMs = 0 }: FindOptions = {}): number {
  const last = lastStartedIndex(cues, ms);
  if (last < 0) return -1;

  const { maxEnd, maxEndIndex } = spansOf(cues);
  for (let i = last; i >= 0 && maxEnd[i] > ms; i--) {
    if (ms < cues[i].end) return i;
  }

  // 沒有句子涵蓋 ms 時 最晚結束的那句跟下一句的空檔夠短就接起來
  const next = cues[last + 1];
  if (next && maxEndIndex[last] >= 0 && next.start - maxEnd[last] <= bridgeGapMs) return maxEndIndex[last];
  return -1;
}

/** 查單字要的那一句 正在顯示的那句 暫停在兩句之間時是最後開始的那句 還沒播到第一句時回 -1 */
export function heardCueIndex(cues: readonly Timed[], ms: number): number {
  const shown = findCueIndex(cues, ms);
  return shown >= 0 ? shown : lastStartedIndex(cues, ms);
}
