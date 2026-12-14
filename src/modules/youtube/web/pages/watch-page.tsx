import { notFound } from "next/navigation";
import { Suspense } from "react";
import { deniedModules, requireModule } from "@/core/auth";
import type { ModuleInfo } from "@/core/module";
import { BackLink } from "@/core/ui/back-link";
import { PageTheme } from "@/core/ui/page-theme";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { parseVideoId } from "../../lib/parse";
import { cachedFollowedVideo, cachedMissingApiKeyMessage, cachedTranslation } from "../../service/cached";
import { canManageTranslation, progressOf } from "../../service/translation";
import { PlayerSizeSync } from "../components/player-size-sync";
import { UpNext, UpNextSkeleton } from "../components/up-next";
import { WatchClient } from "../components/watch-client";
import { WatchChannel, WatchChannelFallback, WatchTitle, WatchTitleText } from "../components/watch-heading";

// 查單字用韓文學習的詞庫 模組之間不 import 只照 core 的模組權限決定要不要顯示
// canUseModule 在模組裡只能帶自己的 id 所以讀這個人被關掉的模組
const WORD_LOOKUP_MODULE = "korean";

/** 翻譯共用 誰打開都看得到 接著翻用自己的 API Key 重新翻譯與換字幕只有發起人或站長 */
export async function WatchLoader({ params, info }: { params: Promise<{ videoId: string }>; info: ModuleInfo }) {
  const user = await requireModule("youtube");
  const videoId = parseVideoId((await params).videoId);
  if (!videoId) notFound();

  // 翻譯與模組權限互不相關 一起讀 金鑰與追蹤的影片要看翻譯才知道讀不讀 下一輪再一起讀
  const [translation, denied] = await Promise.all([cachedTranslation(videoId), deniedModules(user)]);
  const [apiKeyMissing, followed] = await Promise.all([
    // 已經翻完的影片用不到金鑰 不必提示
    translation?.status === "done" ? null : cachedMissingApiKeyMessage(user.id),
    translation?.title == null ? cachedFollowedVideo(user.id, videoId) : null,
  ]);
  const title = translation?.title ?? followed?.title ?? videoId;
  const canLookup = !denied.has(WORD_LOOKUP_MODULE);

  return (
    <WatchClient
      videoId={videoId}
      // 標題與頻道頭像要向 YouTube 讀 各自放進 Suspense 播放器不必等它們
      title={
        <Suspense fallback={<WatchTitleText title={title} />}>
          <WatchTitle videoId={videoId} title={title} />
        </Suspense>
      }
      channel={
        <Suspense fallback={<WatchChannelFallback icon={info.icon} />}>
          <WatchChannel videoId={videoId} />
        </Suspense>
      }
      // 伺服器端的翻譯狀態變了 翻譯面板就依這個值重新掛載 從新狀態開始
      translationKey={`${translation?.id ?? "none"}-${translation?.updatedAt.getTime() ?? 0}`}
      translation={translation ? { ...progressOf(translation), cues: translation.sourceCues, sourceKind: translation.sourceKind, instance: translation.instance } : null}
      apiKeyMissing={apiKeyMissing}
      // 還沒有翻譯時誰都能開始或上傳 已經有了就只有發起人或站長能蓋掉
      canManage={translation ? canManageTranslation(user, translation) : true}
      // 別人發起的翻譯不自動用觀看者的 API Key 接著翻 要他自己按 站長也一樣
      startedByViewer={translation?.requestedBy === user.id}
      canLookup={canLookup}
      settingsHref={`${info.href}/settings`}
    />
  );
}

/** 跟載入完成的版面一樣 有播放器 標題 頻道列與說明欄 */
function WatchSkeleton() {
  return (
    // 外層跟 WatchClient 一樣 劇院模式時一起拆開 標題排到下一列
    <div className="stack min-w-0">
      {/* 跟播放器用同一個 player-slot 劇院模式或手機上大小與位置都一樣 換成播放器時不會跳 */}
      <Skeleton className="player-slot rounded-2xl max-sm:rounded-none" />
      <LoadingState className="stack min-w-0">
        <Skeleton className="h-7 w-3/4" />
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
          <div className="flex min-w-0 flex-1 basis-48 items-center gap-3">
            <Skeleton className="size-12 shrink-0 rounded-full" />
            <Skeleton className="h-4 w-32" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-11 w-28 rounded-full" />
            <Skeleton className="h-11 w-32 rounded-full" />
          </div>
        </div>
        <Skeleton className="h-28 w-full rounded-xl" />
      </LoadingState>
    </div>
  );
}

// web 不能 import 模組根目錄 info 由 src/app 傳進來
// 照 YouTube 寬螢幕右側是接下來播放 手機排在下面
export function WatchPage({ params, info }: { params: Promise<{ videoId: string }>; info: ModuleInfo }) {
  return (
    <PageTheme accent={info.accent} className="theme-youtube flex flex-col gap-4">
      <BackLink href={info.href}>{info.name}</BackLink>
      {/* 播放器優先 寬度依視窗高度封頂 最少佔一半 高度預留標題與頻道列 視窗矮時膠囊換行要多留一列 */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-y-4 xl:grid-cols-[minmax(0,max(50%,calc((100dvh-20.25rem)*16/9)))_minmax(22rem,1fr)] xl:[@media(min-height:54rem)]:grid-cols-[minmax(0,max(50%,calc((100dvh-17rem)*16/9)))_minmax(22rem,1fr)]">
        {/* 劇院模式存在瀏覽器 整頁載入時在播放器與骨架之前先標好 第一次繪製就是劇院模式 */}
        <PlayerSizeSync />
        <Suspense fallback={<WatchSkeleton />}>
          <WatchLoader params={params} info={info} />
        </Suspense>
        <Suspense fallback={<UpNextSkeleton />}>
          <UpNext params={params} />
        </Suspense>
      </div>
    </PageTheme>
  );
}
