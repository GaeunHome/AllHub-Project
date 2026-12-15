import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { requireModule } from "@/core/auth";
import type { ModuleInfo, SearchParams } from "@/core/module";
import { BackLink } from "@/core/ui/back-link";
import { FOCUS_FRAME } from "@/core/ui/focus-frame";
import { InfoTip } from "@/core/ui/info-tip";
import { PageTheme } from "@/core/ui/page-theme";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { DOUBLE_FINALS, FINAL_SOUNDS, FINALS, HANGUL_TABLE, composeSyllable, finalSound, sayJamo, type Jamo } from "../../lib/hangul";
import { FinalSounds, JamoTiles, type JamoTile } from "../components/hangul/jamo-tiles";
import { SyllableBuilder, SyllableSplitter } from "../components/hangul/syllable-workshop";

// 字母表本身不算進度 分頁放在網址上 重新整理或分享都停在同一頁

const TABS = [
  { id: "consonants", label: `子音 ${HANGUL_TABLE.consonants.length + HANGUL_TABLE.doubleConsonants.length}` },
  { id: "vowels", label: `母音 ${HANGUL_TABLE.vowels.length + HANGUL_TABLE.compoundVowels.length}` },
  { id: "finals", label: "收音" },
  { id: "build", label: "組字" },
] as const;
type Tab = (typeof TABS)[number]["id"];

const tabOf = (value: string | string[] | undefined): Tab => TABS.find((tab) => tab.id === value)?.id ?? "consonants";

const tiles = (items: Jamo[]): JamoTile[] => items.map((item) => ({ ...item, say: sayJamo(item.jamo) }));

/** 七種聲音各自包含的寫法 單一的在前 雙收音在後 點了念 아 加上那個收音 */
const FINAL_ROWS = FINAL_SOUNDS.map((sound) => ({
  sound,
  say: composeSyllable({ initial: "ㅇ", medial: "ㅏ", final: sound })!,
  spellings: FINALS.filter((final) => final && finalSound(final) === sound && !(DOUBLE_FINALS as readonly string[]).includes(final)),
}));
const DOUBLE_ROWS = FINAL_SOUNDS.map((sound) => ({
  sound,
  say: composeSyllable({ initial: "ㅇ", medial: "ㅏ", final: sound })!,
  spellings: DOUBLE_FINALS.filter((final) => finalSound(final) === sound),
})).filter((row) => row.spellings.length > 0);

export function KoreanHangulPage({ info, searchParams }: { info: ModuleInfo; searchParams: SearchParams }) {
  return (
    <PageTheme accent={info.accent} className="theme-korean">
      <div {...FOCUS_FRAME} className="page-stack">
        <Suspense fallback={<HangulSkeleton />}>
          <HangulBody searchParams={searchParams} />
        </Suspense>
      </div>
    </PageTheme>
  );
}

async function HangulBody({ searchParams }: { searchParams: SearchParams }) {
  await requireModule("korean");
  const tab = tabOf((await searchParams).tab);
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="stack gap-2">
          <div>
            <BackLink href="/korean">韓文學習</BackLink>
          </div>
          <h1 className="kr-heading text-2xl sm:text-3xl">韓文字母表</h1>
        </div>
        <nav aria-label="字母表的分頁" className="kr-tabs">
          <div className="segmented">
            {TABS.map((item) => (
              <Link key={item.id} href={item.id === "consonants" ? "/korean/hangul" : `/korean/hangul?tab=${item.id}`} replace scroll={false} aria-current={item.id === tab ? "page" : undefined} className="segmented-option">
                {item.label}
              </Link>
            ))}
          </div>
        </nav>
      </div>
      {tab === "consonants" && (
        <>
          <Section title="基本子音 14" tip="點一個字母念出來 子音配 ㅏ 念 例如 ㄱ 念 가">
            <JamoTiles tiles={tiles(HANGUL_TABLE.consonants)} label="基本子音" />
          </Section>
          <Section title="雙子音 5" tip="把平音寫兩次 喉嚨繃緊不吐氣">
            <JamoTiles tiles={tiles(HANGUL_TABLE.doubleConsonants)} label="雙子音" />
          </Section>
        </>
      )}
      {tab === "vowels" && (
        <>
          <Section title="基本母音 10" tip="單獨寫母音時前面放不發音的 ㅇ 例如 ㅏ 寫成 아">
            <JamoTiles tiles={tiles(HANGUL_TABLE.vowels)} label="基本母音" />
          </Section>
          <Section title="複合母音 11" tip="ㅐ 和 ㅔ 現在大多念得一樣">
            <JamoTiles tiles={tiles(HANGUL_TABLE.compoundVowels)} label="複合母音" />
          </Section>
        </>
      )}
      {tab === "finals" && (
        <div className="kr-lesson">
          <section aria-labelledby="kr-finals" className="card stack">
            <h2 id="kr-finals" className="kr-heading flex items-center gap-2 text-lg">
              收音只有 7 種聲音
              <InfoTip label="收音的說明">收音不管怎麼寫 都念成這 7 個代表音 點了聽聽看</InfoTip>
            </h2>
            <FinalSounds rows={FINAL_ROWS} />
          </section>
          <section aria-labelledby="kr-double-finals" className="card stack">
            <h2 id="kr-double-finals" className="kr-heading flex items-center gap-2 text-lg">
              雙收音
              <InfoTip label="雙收音的說明">後面沒有接母音時只念一個 ㄺ ㄻ ㄿ 念右邊 其他念左邊</InfoTip>
            </h2>
            <FinalSounds rows={DOUBLE_ROWS} />
          </section>
        </div>
      )}
      {tab === "build" && (
        <div className="kr-lesson">
          <SyllableBuilder />
          <SyllableSplitter />
        </div>
      )}
    </>
  );
}

function Section({ title, tip, children }: { title: string; tip: string; children: ReactNode }) {
  return (
    <section className="stack gap-3">
      <h2 className="kr-heading flex items-center gap-2 text-lg">
        {title}
        <InfoTip label={`${title}的說明`}>{tip}</InfoTip>
      </h2>
      {children}
    </section>
  );
}

function HangulSkeleton() {
  return (
    <LoadingState label="載入字母表…" className="page-stack">
      <Skeleton className="h-16 w-full rounded-2xl" />
      <Skeleton className="h-64 w-full rounded-2xl" />
    </LoadingState>
  );
}
