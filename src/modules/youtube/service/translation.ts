import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, lt, or, sql } from "drizzle-orm";
import { takeCooldown } from "@/core/cooldown";
import { db } from "@/core/db";
import type { UserRole } from "@/core/db/schema";
import { groupDigits } from "@/core/number";
import { parseVideoId, type GlossaryEntry } from "../lib/parse";
import { youtubeTranslations, type YoutubeTranslation } from "../data/schema";
import {
  AI_TIMEOUT_MS,
  AiError,
  SubtitleParseError,
  fetchKoreanCaptions,
  parseSubtitles,
  pickNextBatch,
  translateBatch,
  type AiConfig,
  type Cue,
} from "../lib/subtitles";
import { currentAi, glossaryOf } from "./ai-settings";
import { videoTitle } from "./channels";
import { ApiKeySetupError, TranslationUserError } from "./errors";
import { videoInfo } from "./visuals";

/** Vercel 免費方案函式時限約 60 秒 留點餘裕 做不完就回進度 畫面會再呼叫一次 */
const DEFAULT_BUDGET_MS = 40_000;
/** 心跳在每次呼叫 AI 前更新 超過 AI 逾時再多 30 秒沒更新 才當成中斷可以接手 */
const LOCK_MS = AI_TIMEOUT_MS + 30_000;
const CONTEXT_LINES = 3;
/** 翻譯共用 接著翻的人要替整份字幕付費 太長多半是傳錯檔案 */
const MAX_UPLOAD_CUES = 5000;
/** 共用的翻譯永久保存 每人上傳要隔一段時間 不能一直塞新的列 */
const UPLOAD_COOLDOWN_SCOPE = "youtube:upload";
const UPLOAD_COOLDOWN_MS = 60_000;

/** 操作翻譯的人 重新翻譯與換字幕要看他是不是發起人或站長 */
type TranslationActor = { id: string; role: UserRole };

/**
 * 重新翻譯與上傳字幕會蓋掉大家看的那一份 只有發起人或站長可以
 * 發起人刪了帳號就只剩站長
 */
export function canManageTranslation(actor: TranslationActor, translation: Pick<YoutubeTranslation, "requestedBy">): boolean {
  return actor.role === "owner" || (translation.requestedBy !== null && translation.requestedBy === actor.id);
}

// 翻譯紀錄

/** 收影片網址或 11 碼 id 看不懂就丟使用者錯誤 */
function videoIdFromInput(input: string): string {
  const id = parseVideoId(input);
  if (!id) throw new TranslationUserError("影片 ID 格式不正確");
  return id;
}

export async function getTranslation(videoId: string): Promise<YoutubeTranslation | undefined> {
  const [row] = await db().select().from(youtubeTranslations).where(eq(youtubeTranslations.videoId, videoId));
  return row;
}

/**
 * 追蹤中頻道的影片 或 YouTube 的 oEmbed 查得到 才算真的影片 順便拿標題
 * 查不到回 null 標題本身可能是 null
 */
async function realVideo(videoId: string): Promise<{ title: string | null } | null> {
  const followed = await videoTitle(videoId);
  if (followed !== null) return { title: followed };
  const info = await videoInfo(videoId);
  return info ? { title: info.title } : null;
}

/** 開始翻譯時讀得到字幕就是真的影片 標題讀不到存 null 不影響翻譯 */
async function titleFor(videoId: string): Promise<string | null> {
  return (await realVideo(videoId))?.title ?? null;
}

/**
 * 觀看者用自己的 Key 續翻的同意只涵蓋他看到的那一份 站長的決定
 * created_at 是這一份開始的時間 重新翻譯與換字幕時換新 進度與重試不換
 */
export function translationInstance(row: Pick<YoutubeTranslation, "id" | "createdAt">): string {
  return `${row.id}-${row.createdAt.getTime()}`;
}

/** 至少比上一份晚 1 毫秒 同一毫秒裡重新開始也看得出換了一份 */
const newRound = sql`greatest(now(), ${youtubeTranslations.createdAt} + interval '1 millisecond')`;

/** 能不能蓋掉已有的翻譯寫成 SQL 條件放進同一個寫入 中間發起人換了也不會蓋錯 */
const manageableBy = (actor: TranslationActor) => (actor.role === "owner" ? undefined : eq(youtubeTranslations.requestedBy, actor.id));

/**
 * 換上新的來源字幕從頭開始 userId 成為發起人
 * 給了 replaceAs 只有發起人或站長能蓋掉
 */
async function resetSource(userId: string, videoId: string, title: string | null, sourceKind: YoutubeTranslation["sourceKind"], cues: Cue[], replaceAs?: TranslationActor): Promise<boolean> {
  const fresh = {
    requestedBy: userId,
    glossary: await glossaryOf(userId),
    status: "queued" as const,
    sourceKind,
    sourceCues: cues,
    translated: cues.map(() => null),
    error: null,
    lockId: null,
    updatedAt: new Date(),
  };
  const insert = db()
    .insert(youtubeTranslations)
    .values({ videoId, title, ...fresh });
  const written = replaceAs
    ? await insert.onConflictDoUpdate({ target: youtubeTranslations.videoId, set: { ...fresh, createdAt: newRound }, setWhere: manageableBy(replaceAs) }).returning({ id: youtubeTranslations.id })
    : await insert.onConflictDoNothing({ target: youtubeTranslations.videoId }).returning({ id: youtubeTranslations.id });
  return written.length > 0;
}

const notManager = (action: string) => new TranslationUserError(`只有發起翻譯的人或站長可以${action}`);

/** instance 是開始後的那一份 觀看者按開始就是同意用自己的 Key 接著翻它 */
export type StartResult = { ok: true; instance: string } | { ok: false; message: string; canUpload: true };

/**
 * 觀看頁按播放或開始翻譯時呼叫 先確認有自己的金鑰再讀韓文字幕
 * 已經有紀錄就沿用 不論誰發起 不重複花錢
 */
export async function startTranslation(userId: string, input: string): Promise<StartResult> {
  const videoId = videoIdFromInput(input);
  await currentAi(userId);
  const existing = await getTranslation(videoId);
  if (existing) return { ok: true, instance: translationInstance(existing) };

  const captions = await fetchKoreanCaptions(videoId);
  if (!captions.ok) return { ok: false, message: captions.message, canUpload: true };

  // 讀字幕的期間別人先開始了就沿用他的
  await resetSource(userId, videoId, await titleFor(videoId), captions.kind, captions.cues);
  const started = await getTranslation(videoId);
  if (!started) throw new TranslationUserError("這支影片還沒開始翻譯");
  return { ok: true, instance: translationInstance(started) };
}

/**
 * 還沒有翻譯時誰都能上傳並成為發起人 已經有了就會蓋掉大家看的 只有發起人或站長可以
 * 翻譯永久保存 新的一列要是真的影片 每人 60 秒一次 檔案格式不對不用掉冷卻
 */
export async function uploadSubtitles(actor: TranslationActor, input: string, content: string, now = new Date()): Promise<void> {
  const videoId = videoIdFromInput(input);
  let cues: Cue[];
  try {
    cues = parseSubtitles(content);
  } catch (error) {
    if (error instanceof SubtitleParseError) throw new TranslationUserError(error.message);
    throw error;
  }
  if (cues.length > MAX_UPLOAD_CUES) {
    throw new TranslationUserError(`字幕最多 ${groupDigits(MAX_UPLOAD_CUES)} 句（這個檔案有 ${groupDigits(cues.length)} 句），請確認是不是這支影片的字幕`);
  }
  const wait = await takeCooldown(UPLOAD_COOLDOWN_SCOPE, actor.id, UPLOAD_COOLDOWN_MS, now);
  if (wait > 0) throw new TranslationUserError(`上傳太頻繁，請 ${wait} 秒後再試`);
  // 已經有翻譯的只是換掉那一列 不會多一列 不必再問 YouTube
  const existing = await getTranslation(videoId);
  const video = existing ? { title: existing.title } : await realVideo(videoId);
  if (!video) throw new TranslationUserError("找不到這支影片，或暫時無法向 YouTube 確認，請確認網址後再試");
  if (!(await resetSource(actor.id, videoId, video.title, "upload", cues, actor))) throw notManager("上傳字幕");
}

/** 失敗後保留已翻好的接著翻 要有自己的 API Key 才能按 之後續翻也用他的 */
export async function retryTranslation(userId: string, input: string): Promise<void> {
  const videoId = videoIdFromInput(input);
  await currentAi(userId);
  await db()
    .update(youtubeTranslations)
    .set({ status: "queued", error: null, lockId: null, updatedAt: new Date() })
    .where(and(eq(youtubeTranslations.videoId, videoId), eq(youtubeTranslations.status, "failed")));
}

/** 清空譯文從頭翻 只有發起人或站長可以 按的人成為新的發起人 專有名詞表換成他當下的設定 */
export async function restartTranslation(actor: TranslationActor, input: string): Promise<void> {
  const videoId = videoIdFromInput(input);
  // 譯文在資料庫裡依當下的 source_cues 重建 先讀再寫的話中間換了字幕長度會對不上
  const emptyTranslation = sql`(select coalesce(jsonb_agg(null::jsonb), '[]'::jsonb) from jsonb_array_elements(${youtubeTranslations.sourceCues}))`;
  const restarted = await db()
    .update(youtubeTranslations)
    .set({
      status: "queued",
      translated: emptyTranslation,
      error: null,
      lockId: null,
      updatedAt: new Date(),
      requestedBy: actor.id,
      glossary: await glossaryOf(actor.id),
      createdAt: newRound,
    })
    .where(and(eq(youtubeTranslations.videoId, videoId), manageableBy(actor)))
    .returning({ id: youtubeTranslations.id });
  // 沒寫入可能是還沒有翻譯沒事可做 也可能不是發起人
  if (restarted.length === 0 && (await getTranslation(videoId))) throw notManager("重新翻譯");
}

export type Progress = {
  status: YoutubeTranslation["status"];
  /** 已翻好的句數 */
  done: number;
  total: number;
  error: string | null;
  translated: (string | null)[];
  /** 別的請求正在處理 這次什麼都沒做 */
  busy?: boolean;
  /** 不是觀看者同意的那一份了 發起人重新翻譯或換了字幕 這次沒有用他的 Key */
  changed?: true;
};

/**
 * 觀看頁要用的欄位 不含翻譯鎖 AI 設定與發起人的名詞表 才能放進共用快取
 * 發起人用來判斷能不能重新翻譯
 */
export type TranslationView = Pick<YoutubeTranslation, "id" | "title" | "status" | "sourceKind" | "sourceCues" | "translated" | "error" | "updatedAt" | "requestedBy"> & {
  /** 觀看者的續翻同意綁在這個值上 */
  instance: string;
};

/** 算進度只要字幕的句數 不必讀整份字幕 */
type ProgressSource = Pick<YoutubeTranslation, "status" | "translated" | "error"> & { total: number };

function progressFrom({ status, translated, error, total }: ProgressSource, busy = false): Progress {
  // 觀看中會從播放位置跳著翻 已翻句數要直接數
  const done = translated.filter((t) => t !== null).length;
  return { status, done, total, error, translated, ...(busy ? { busy } : {}) };
}

export function progressOf(row: Pick<YoutubeTranslation, "status" | "translated" | "sourceCues" | "error">, busy = false): Progress {
  return progressFrom({ ...row, total: row.sourceCues.length }, busy);
}

/**
 * 續翻先看狀態與進度 整份字幕等拿到鎖才讀
 * 觀看中每批都會呼叫一次 字幕很長時省下資料庫的流量
 */
async function translationState(videoId: string) {
  const { id, createdAt, status, error, translated, sourceCues } = youtubeTranslations;
  const [row] = await db()
    .select({ id, createdAt, status, error, translated, total: sql<number>`jsonb_array_length(${sourceCues})`.mapWith(Number) })
    .from(youtubeTranslations)
    .where(eq(youtubeTranslations.videoId, videoId));
  return row;
}

/** 字幕內容的問題換誰的 Key 翻都一樣 所以才把共用的那一列標成失敗 按鈕是重試 */
const CONTENT_HINTS: Partial<Record<AiError["kind"], string>> = {
  bad_output: "（AI 輸出格式不對，可以按「重試」）",
  refused: "，可以換一個模型再按「重試」",
};
/** 觀看者自己的金鑰 額度 頻率或連線問題 翻譯維持排隊中 按鈕是繼續翻譯 */
const VIEWER_HINTS: Partial<Record<AiError["kind"], string>> = {
  rate_limit: "，之後按「繼續翻譯」",
  network: "，請稍後按「繼續翻譯」",
  other: "，可以按「繼續翻譯」",
};

/** 錯誤只回給這次呼叫的人 非預期的原樣往上丟 由 Server Action 回摘要 log 只記種類 */
function viewerError(error: unknown): unknown {
  if (!(error instanceof AiError)) return error;
  const message = error.message + (VIEWER_HINTS[error.kind] ?? "");
  return error.kind === "auth" ? new ApiKeySetupError(message) : new TranslationUserError(message);
}

/** 這次續翻寫回共用那一列的結果 */
type Outcome = Pick<YoutubeTranslation, "status" | "error">;

/** 鎖已經被上傳 重新翻譯 重試或別的請求換掉 這次的結果不能再寫回 */
class LockLostError extends Error {}

type Failure = { kind: "lockLost" } | { kind: "content"; outcome: Outcome } | { kind: "viewer"; error: unknown };

/**
 * 鎖被換掉就以對方為準 字幕內容的問題換誰翻都一樣 才把共用的那一列標成失敗
 * 其他是觀看者自己的問題 錯誤只丟給他
 */
function classifyFailure(error: unknown): Failure {
  if (error instanceof LockLostError) return { kind: "lockLost" };
  if (error instanceof AiError && error.kind in CONTENT_HINTS) return { kind: "content", outcome: { status: "failed", error: error.message + CONTENT_HINTS[error.kind] } };
  return { kind: "viewer", error: viewerError(error) };
}

/** 觀看者同意的不是這一份 沒帶 instance 的呼叫不比對 */
const isOtherInstance = (row: Pick<YoutubeTranslation, "id" | "createdAt">, instance: string | undefined) => instance !== undefined && translationInstance(row) !== instance;

/** 換了一份 回報目前狀態讓觀看頁重新讀取 再問一次要不要用他的 Key */
async function changedProgress(videoId: string, fallback: ProgressSource): Promise<Progress> {
  return { ...progressFrom((await translationState(videoId)) ?? fallback), changed: true };
}

/** 鎖被拿走了 這次沒做事 回報對方寫的狀態 */
async function busyProgress(videoId: string, fallback: ProgressSource): Promise<Progress> {
  return progressFrom((await translationState(videoId)) ?? fallback, true);
}

type TranslationValues = Partial<typeof youtubeTranslations.$inferInsert>;

/** 拿到的翻譯鎖 之後的寫入都要 lock_id 相符 同時更新心跳 */
type HeldLock = {
  /** 拿鎖時連整份字幕一起讀回來 */
  row: YoutubeTranslation;
  /** 寫不進去代表鎖被換掉了 丟 LockLostError */
  keep: (values?: TranslationValues) => Promise<void>;
  /** 放回排隊 下一個人照常接著翻 */
  release: () => Promise<void>;
  /** 寫下結果並放掉鎖 寫不進去回 undefined */
  finish: (outcome: Outcome) => Promise<Outcome | undefined>;
};

/** 排隊中或心跳過期的才拿得到 別人正在翻回 null */
async function acquireLock(videoId: string, ai: AiConfig, started: number, now: () => number): Promise<HeldLock | null> {
  const lockId = randomUUID();
  const [row] = await db()
    .update(youtubeTranslations)
    .set({ status: "running", lockId, provider: ai.provider, model: ai.model, updatedAt: new Date(started) })
    .where(
      and(
        eq(youtubeTranslations.videoId, videoId),
        or(
          eq(youtubeTranslations.status, "queued"),
          and(eq(youtubeTranslations.status, "running"), lt(youtubeTranslations.updatedAt, new Date(started - LOCK_MS))),
        ),
      ),
    )
    .returning();
  if (!row) return null;

  const writeOwned = (values: TranslationValues) =>
    db()
      .update(youtubeTranslations)
      .set({ ...values, updatedAt: new Date(now()) })
      .where(and(eq(youtubeTranslations.id, row.id), eq(youtubeTranslations.lockId, lockId)));
  return {
    row,
    keep: async (values = {}) => {
      const [kept] = await writeOwned(values).returning({ id: youtubeTranslations.id });
      if (!kept) throw new LockLostError();
    },
    release: async () => {
      await writeOwned({ status: "queued", lockId: null });
    },
    finish: async (outcome) => {
      const [saved] = await writeOwned({ ...outcome, lockId: null }).returning({ status: youtubeTranslations.status, error: youtubeTranslations.error });
      return saved;
    },
  };
}

type BatchOptions = {
  ai: AiConfig;
  glossary: GlossaryEntry[];
  positionMs?: number;
  budgetMs: number;
  /** 這次呼叫開始的時間 預算從這裡算 */
  started: number;
  now: () => number;
};

/**
 * 每批寫回並更新 translated 中途出錯時呼叫的人仍拿得到已經寫回的部分
 * 回傳還有沒有沒翻的句子 鎖被換掉時丟 LockLostError
 */
async function translateUntilBudget(lock: HeldLock, translated: (string | null)[], { ai, glossary, positionMs, budgetMs, started, now }: BatchOptions): Promise<boolean> {
  const cues = lock.row.sourceCues;
  let batch = pickNextBatch(cues, translated, positionMs);
  let lastBatchMs = 0;
  for (let finished = 0; batch; finished++) {
    // 第一批一定做 觀看中翻完一批就回傳 字幕馬上出現 下次呼叫也跟得上拖曳
    // 否則預估下一批會超過預算才停 交給下一次呼叫
    if (finished > 0 && (positionMs !== undefined || now() - started + lastBatchMs * 1.2 > budgetMs)) break;

    const { start, end } = batch;
    const batchStarted = now();
    const lines = await translateBatch({
      cues,
      batch,
      ai,
      glossary,
      context: {
        before: cues.slice(Math.max(0, start - CONTEXT_LINES), start).map((c) => c.text),
        after: cues.slice(end, end + CONTEXT_LINES).map((c) => c.text),
      },
      // 一批最多呼叫 AI 兩次 每次之前都更新心跳 鎖被拿走就不再花錢
      beforeCall: () => lock.keep(),
    });
    lastBatchMs = now() - batchStarted;

    lines.forEach((line, i) => (translated[start + i] = line));
    await lock.keep({ translated });
    batch = pickNextBatch(cues, translated, positionMs);
  }
  return batch !== null;
}

type ContinueOptions = {
  budgetMs?: number;
  now?: () => number;
  /** 觀看中的播放位置 單位毫秒 從這裡優先翻 */
  positionMs?: number;
  /** 觀看者同意的那一份 translationInstance 換了一份就不用他的 Key */
  instance?: string;
};

/**
 * 每批寫回 中斷也不會白翻 寫回都要 lock_id 相符
 * 用觀看者的 Key 與發起時的名詞表
 */
export async function continueTranslation(
  userId: string,
  input: string,
  { budgetMs = DEFAULT_BUDGET_MS, now = Date.now, positionMs, instance }: ContinueOptions = {},
): Promise<Progress> {
  const videoId = videoIdFromInput(input);
  const existing = await translationState(videoId);
  if (!existing) throw new TranslationUserError("這支影片還沒開始翻譯");
  if (isOtherInstance(existing, instance)) return changedProgress(videoId, existing);
  if (existing.status === "done" || existing.status === "failed") return progressFrom(existing);

  const { ai, glossary: own } = await currentAi(userId);
  const started = now();
  const lock = await acquireLock(videoId, ai, started, now);
  // 別人正在翻 回報剛才讀到的狀態 不再讀一次
  if (!lock) return progressFrom(existing, true);
  // 拿到鎖之前剛好換了一份 放掉鎖 不花觀看者的錢
  if (isOtherInstance(lock.row, instance)) {
    await lock.release();
    return changedProgress(videoId, existing);
  }

  // 誰接著翻都用發起時的名詞表 譯名才一致 舊程式寫的列沒有快照 用觀看者自己的
  const glossary = lock.row.glossary ?? own;
  const translated = [...lock.row.translated];
  let outcome: Outcome;
  try {
    const unfinished = await translateUntilBudget(lock, translated, { ai, glossary, positionMs, budgetMs, started, now });
    outcome = { status: unfinished ? "queued" : "done", error: null };
  } catch (error) {
    const failure = classifyFailure(error);
    if (failure.kind === "lockLost") return busyProgress(videoId, existing);
    if (failure.kind === "viewer") {
      // 共用的翻譯不能因為某人的金鑰失效或額度用完就失敗 讓其他人看到他的錯誤
      // 所以放掉鎖 下一個人照常接著翻
      await lock.release();
      throw failure.error;
    }
    outcome = failure.outcome;
  }

  // 寫不進去代表剛好被別人換掉 以對方的狀態為準
  // 鎖一直在自己手上 資料庫裡的譯文就是記憶體裡這份 不必整列讀回來
  const saved = await lock.finish(outcome);
  return saved ? progressFrom({ ...saved, translated, total: lock.row.sourceCues.length }) : busyProgress(videoId, existing);
}
