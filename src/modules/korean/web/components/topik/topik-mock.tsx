"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { formatTaipeiDateTime } from "@/core/time";
import { BackLink } from "@/core/ui/back-link";
import { useClientValue } from "@/core/ui/client-value";
import { Dialog, useDialog } from "@/core/ui/dialog";
import { Icon } from "@/core/ui/icon";
import { InfoTip } from "@/core/ui/info-tip";
import type { TopikItem } from "../../../lib/topik";
import { SECTION_LABELS, formatClock, remainingMs, type ExamClock, type TopikSection } from "../../../lib/topik-rules";
import { useExamAutosave } from "../../exam-pause";
import { useKoreanVoice } from "../../speech";
import { parseMockSession, rawMockSession, sameExam, writeMockSession, type MockSession } from "../../topik-session";
import { ExamAutosave, ExamTimeLeft, useExamCountdown } from "../exam-clock";
import { OptionList, QuestionStem } from "./topik-parts";
import { TopikResult } from "./topik-result";
import { useTopikMock, type TopikMockControls } from "./use-topik-mock";

/** 一份模擬考 href 是這一份的網址 迷你模擬考帶著種子 回來繼續時用 */
export type MockPaperView = { id: string; title: string; minutes: number; seed: number | null; href: string; items: TopikItem[]; note: string };

/** 作答中每隔一段時間把剩下的時間存起來 當掉時最多差這麼多 */
const SAVE_EVERY_MS = 5000;

/** 開始前說明規則 作答中上方固定倒數與交卷 交卷後存檔再換到成績頁 */
export function TopikMock({ userId, paper }: { userId: string; paper: MockPaperView }) {
  const voice = useKoreanVoice();
  const exam = useTopikMock(userId, paper, voice);
  const raw = useClientValue(() => rawMockSession(userId), null);
  const stored = useMemo(() => parseMockSession(raw), [raw]);
  const { finished, session } = exam;

  if (finished) {
    return <TopikResult title={paper.title} when={formatTaipeiDateTime(finished.at)} items={paper.items} chosen={finished.chosen} best={null} retakeHref={paper.href.split("?")[0]} saving={finished.saving} />;
  }
  if (!session) {
    const resumable = stored && sameExam(stored, paper.id, exam.questionIds) ? stored : null;
    const other = stored && !resumable ? stored : null;
    return <MockIntro paper={paper} resumable={resumable} other={other} voiceMissing={voice.status === "missing"} onStart={exam.begin} />;
  }
  return <MockExam userId={userId} paper={paper} session={session} exam={exam} />;
}

function MockIntro({ paper, resumable, other, voiceMissing, onStart }: { paper: MockPaperView; resumable: MockSession | null; other: MockSession | null; voiceMissing: boolean; onStart: (from: MockSession | null) => void }) {
  const listen = paper.items.filter((item) => item.section === "listen").length;
  const read = paper.items.length - listen;
  return (
    <div className="page-stack gap-6">
      <div className="stack gap-3">
        <div>
          <BackLink href="/korean/topik">TOPIK I 練習</BackLink>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="kr-heading text-2xl sm:text-3xl">{paper.title}</h1>
          <InfoTip label="題目的來源">{paper.note}</InfoTip>
        </div>
      </div>
      <section aria-labelledby="kr-mock-rules" className="card stack kr-topik-intro">
        <h2 id="kr-mock-rules" className="kr-heading text-lg">
          開始前
        </h2>
        <ul className="kr-topik-rules">
          <li>
            聽力 {listen} 題、閱讀 {read} 題，一共 {paper.minutes} 分鐘
          </li>
          <li>聽力每題念兩次，念完就不能重聽，先把音量調好</li>
          <li>沒把握的題目可以標記，交卷前再回頭看</li>
          <li>時間到會自動交卷；離開這一頁時暫停計時，作答存在這台裝置，回來可以繼續</li>
        </ul>
        {voiceMissing && <p className="notice">這台裝置沒有韓文語音，聽力題會聽不到。到系統設定的語言與語音加入韓文，再重新整理。</p>}
        {other && (
          <p className="notice">
            還有一份沒交卷的「{other.title}」，開始這一份會放棄它。
            <Link href={other.href} className="link">
              繼續那一份
            </Link>
          </p>
        )}
        <div className="button-row">
          {resumable ? (
            <>
              <button type="button" className="btn-primary" onClick={() => onStart(resumable)}>
                繼續作答（剩 {formatClock(remainingMs(resumable.clock, 0))}）
              </button>
              <button type="button" className="btn-secondary" onClick={() => onStart(null)}>
                重新開始
              </button>
            </>
          ) : (
            <button type="button" className="btn-primary" onClick={() => onStart(null)}>
              開始
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

type MockExamProps = { userId: string; paper: MockPaperView; session: MockSession; exam: TopikMockControls };

/** 倒數自己每秒重畫 作答畫面只在作答 換題與標記時重畫 時間到自動交卷 */
function ExamTimer({ clock, onSubmit }: { clock: ExamClock; onSubmit: (timeUp: boolean) => void }) {
  const left = useExamCountdown(clock, onSubmit);
  return (
    <span className="kr-topik-timer" role="timer" aria-label="剩下的時間" data-low={left < 5 * 60_000 ? "" : undefined}>
      {formatClock(left)}
    </span>
  );
}

function MockExam({ userId, paper, session, exam }: MockExamProps) {
  const dialog = useDialog();
  const [tab, setTab] = useState<TopikSection | null>(null);
  // 存的時鐘一律是暫停的 作答一改就存 剩下的時間由 ExamAutosave 定時存 離開這一頁時暫停計時
  const { save, timeUp } = useExamAutosave(session, exam.setSession, { userId, write: writeMockSession, submittedRef: exam.submittedRef, onSubmit: exam.submit });
  const item = paper.items[session.current];
  const answered = paper.items.filter((entry) => entry.id in session.chosen).length;
  const sectionItems = (section: TopikSection) => paper.items.map((entry, index) => ({ entry, index })).filter(({ entry }) => entry.section === section);
  const shownTab = tab ?? item.section;

  const go = (index: number) => {
    setTab(null);
    exam.goTo(index);
  };
  const flagged = session.flags.includes(item.id);
  const heard = session.heard.includes(item.setId);
  const playingThis = exam.playing?.setId === item.setId ? exam.playing : null;
  const sectionCount = sectionItems(item.section).length;
  const sectionNo = sectionItems(item.section).findIndex(({ entry }) => entry.id === item.id) + 1;
  const last = session.current === paper.items.length - 1;

  return (
    <div className="page-stack gap-6">
      <div className="kr-topik-examhead">
        <div className="min-w-0">
          <b className="block truncate">{paper.title}</b>
          <span className="text-sm font-semibold tabular-nums">
            {SECTION_LABELS[item.section]}{" "}
            <span className="whitespace-nowrap">
              第 {sectionNo} 題 / {sectionCount}
            </span>
          </span>
        </div>
        <ExamTimer clock={session.clock} onSubmit={timeUp} />
        <ExamAutosave save={save} everyMs={SAVE_EVERY_MS} />
        <button {...dialog.triggerProps} className="btn-secondary btn-sm">
          交卷
        </button>
      </div>
      <div className="kr-lesson">
        <section aria-label={`第 ${item.no} 題`} className="card stack">
          {item.section === "listen" && (
            <div className="kr-listen">
              <button type="button" className="kr-big-play" aria-label={heard ? "已經念完了" : "播放 念兩次"} disabled={heard} onClick={exam.play}>
                <Icon name={playingThis ? "volume-2" : "play"} />
              </button>
              <div role="status">
                <b>第 {item.no} 題</b>
                <p>{playingThis ? `第 ${playingThis.round} 次播放中` : heard ? "已經念完了，不能重聽" : "按下去開始念，念兩次，念完就不能重聽"}</p>
              </div>
            </div>
          )}
          {item.section === "read" && <b>第 {item.no} 題</b>}
          <QuestionStem item={item} />
          <OptionList item={item} chosen={session.chosen[item.id] ?? null} reveal={false} onChoose={(choice) => exam.choose(item.id, choice)} />
          <div className="kr-topik-nav">
            <button type="button" className="btn-secondary" disabled={session.current === 0} onClick={() => go(session.current - 1)}>
              <Icon name="chevron-left" className="size-4" />
              上一題
            </button>
            <button type="button" className="btn-secondary btn-sm kr-topik-flag" aria-pressed={flagged} onClick={() => exam.toggleFlag(item.id)}>
              <Icon name={flagged ? "bookmark-check" : "bookmark"} className="size-4" />
              標記
            </button>
            {last ? (
              <button {...dialog.triggerProps} className="btn-primary">
                交卷
              </button>
            ) : (
              <button type="button" className="btn-primary" onClick={() => go(session.current + 1)}>
                下一題
                <Icon name="chevron-right" className="size-4" />
              </button>
            )}
          </div>
        </section>
        <section aria-labelledby="kr-mock-grid" className="card stack">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="kr-mock-grid" className="kr-heading text-lg">
              題號
            </h2>
            <div role="group" aria-label="科目" className="segmented">
              {(["listen", "read"] as const).map((section) => (
                <button key={section} type="button" className="segmented-option" aria-pressed={shownTab === section} onClick={() => setTab(section)}>
                  {SECTION_LABELS[section]}
                </button>
              ))}
            </div>
          </div>
          <ol className="kr-topik-grid" aria-label={`${SECTION_LABELS[shownTab]}的題號`}>
            {sectionItems(shownTab).map(({ entry, index }) => {
              const done = entry.id in session.chosen;
              const flag = session.flags.includes(entry.id);
              return (
                <li key={entry.id}>
                  <button
                    type="button"
                    className="kr-topik-qn"
                    data-done={done ? "" : undefined}
                    data-flag={flag ? "" : undefined}
                    aria-current={index === session.current ? "step" : undefined}
                    aria-label={`第 ${entry.no} 題${done ? " 已答" : " 未答"}${flag ? " 已標記" : ""}`}
                    onClick={() => go(index)}
                  >
                    {entry.no}
                  </button>
                </li>
              );
            })}
          </ol>
          <p className="font-semibold tabular-nums">
            已答 {answered} 題，標記 {session.flags.length} 題
          </p>
        </section>
      </div>
      <Dialog {...dialog.dialogProps} title="交卷" size="sm">
        <div className="stack">
          <p>{answered < paper.items.length ? `還有 ${paper.items.length - answered} 題沒答。` : "每一題都答了。"}</p>
          {session.flags.length > 0 && <p>標記了 {session.flags.length} 題。</p>}
          <p>
            交卷後就不能再改，剩下的時間是 <ExamTimeLeft clock={session.clock} />。
          </p>
          <div className="button-row justify-end">
            <button type="button" className="btn-secondary" onClick={dialog.close}>
              繼續作答
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                dialog.close();
                exam.submit(false);
              }}
            >
              交卷
            </button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
