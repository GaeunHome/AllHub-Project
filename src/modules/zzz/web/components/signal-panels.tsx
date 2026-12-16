import Link from "next/link";
import { externalAssetUrl } from "@/core/external-url";
import { Avatar } from "@/core/ui/avatar";
import { Icon } from "@/core/ui/icon";
import type { ChannelSummary, SignalTickets } from "../../lib/signals";
import { signalsHref } from "../../lib/urls";
import { groupByVersion, lostCount, nearPity, percentOf } from "../signals-view";

const TICKETS = [
  ["encrypted", "加密母帶"],
  ["master", "原裝母帶"],
  ["boopon", "邦布券"],
] as const;

/** 手上的調頻券 讀不到的寫橫線 */
export function TicketStrip({ tickets }: { tickets: SignalTickets }) {
  return (
    <dl className="zzz-tickets">
      {TICKETS.map(([key, label]) => (
        <div key={key} className="zzz-ticket">
          <dt className="font-semibold text-ink">{label}</dt>
          <dd className="zzz-ticket-count">{tickets[key] ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 已墊幾抽的長條 快到保底換顏色 */
export function PityBar({ summary }: { summary: ChannelSummary }) {
  return (
    <span className="zzz-pity-track" data-near={nearPity(summary) || undefined}>
      <span className="zzz-pity-fill" style={{ width: percentOf(summary.pity, summary.channel.hardPity) }} />
    </span>
  );
}

/** 每個頻段一張 也是切換頻段的連結 */
export function ChannelTabs({ accountId, summaries, selectedId }: { accountId: number; summaries: readonly ChannelSummary[]; selectedId: number }) {
  return (
    <nav aria-label="頻段" className="zzz-channels">
      {summaries.map((row) => (
        <Link key={row.channel.id} href={signalsHref(accountId, row.channel.id)} scroll={false} aria-current={row.channel.id === selectedId ? "page" : undefined} className="zzz-channel">
          <span className="font-semibold text-ink">{row.channel.label}</span>
          <span className="text-lg font-black text-ink tabular-nums">已墊 {row.pity} 抽</span>
          <PityBar summary={row} />
        </Link>
      ))}
    </nav>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline gap-2">
      <dt className="text-ink">{label}</dt>
      <dd className="text-lg font-bold text-ink tabular-nums">{value}</dd>
    </div>
  );
}

/** 選中的頻段 保底進度與 S 級 依版本新到舊 */
export function ChannelDetail({ summary }: { summary: ChannelSummary }) {
  const { channel, pity, remaining, sCount, average, unlisted } = summary;
  const groups = groupByVersion(summary.sRanks);
  return (
    <section aria-labelledby="zzz-signal-detail" className="zzz-panel">
      <h3 id="zzz-signal-detail" className="sr-only">
        {channel.label}
      </h3>
      <div className="flex flex-wrap items-baseline gap-x-8 gap-y-3">
        <p className="zzz-big">已墊 {pity} 抽</p>
        <dl className="flex flex-wrap gap-x-6 gap-y-2 sm:ml-auto">
          <Stat label="離保底" value={`${remaining} 抽`} />
          <Stat label="S 級" value={`${sCount} 個`} />
          <Stat label="平均" value={average === null ? "—" : `${average} 抽`} />
          {channel.limited && <Stat label="歪" value={`${lostCount(summary)} 次`} />}
        </dl>
      </div>
      <div className="flex items-center gap-3">
        <PityBar summary={summary} />
        <span className="shrink-0 text-sm font-semibold text-ink-soft tabular-nums">
          {pity} / {channel.hardPity}
        </span>
      </div>
      {unlisted > 0 && (
        <p className="notice">
          <Icon name="info" />
          還有 {unlisted} 個 S 級官方沒有提供紀錄
        </p>
      )}
      {groups.length === 0 && unlisted === 0 && <p className="text-ink">這個頻段還沒有抽到 S 級</p>}
      {groups.map(({ version, ranks }) => (
        <div key={version ?? "?"} className="stack">
          <h4 className="zzz-version">{version ?? "不明"} 版本</h4>
          <ul className="flex flex-col">
            {ranks.map((rank, i) => (
              <li key={i} className="zzz-srank">
                <Avatar src={externalAssetUrl(rank.icon)} name={rank.name} size="md" className="zzz-srank-avatar" />
                <span className="zzz-srank-name">
                  <span className="min-w-0 font-semibold break-words text-ink">{rank.name}</span>
                  {rank.lost && <span className="chip chip-warning shrink-0">歪</span>}
                </span>
                <span className="zzz-pity-track zzz-srank-bar">
                  <span className="zzz-pity-fill" style={{ width: percentOf(rank.pulls, channel.hardPity) }} />
                </span>
                <span className="zzz-srank-pulls">{rank.pulls} 抽</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
