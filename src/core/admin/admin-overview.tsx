import Link from "next/link";
import type { ReactNode } from "react";
import { formatTaipeiHourMinute } from "../time";
import { ActionButton } from "../ui/action-button";
import { Icon } from "../ui/icon";
import { NoticeItem, NoticeStrip } from "../ui/notice-strip";
import { StatusChip } from "../ui/status-chip";
import { unlockUserAction } from "./actions";
import { issueTone, statusTile } from "./admin-view";
import type { CronView, ServiceView } from "./status-view";

const STATUS_HREF = "/admin/status";
/** 一次壞很多個時提示列不拉得太長 其他的合成一件 到系統狀態頁看 */
const STATUS_NOTICE_LIMIT = 4;

type TileProps = { label: string; value: ReactNode; chip?: ReactNode; note?: string | null; href?: string };

// 手機兩欄的格子很窄 標籤放到數字下面 同一排的數字才會對齊
function Tile({ label, value, chip, note, href }: TileProps) {
  const body = (
    <>
      <span className="font-semibold text-ink">{label}</span>
      {chip && <span className="order-last flex sm:order-none sm:justify-self-end">{chip}</span>}
      <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1 sm:col-span-2">
        <span className="text-2xl font-bold text-ink tabular-nums">{value}</span>
        {note && <span className="text-sm text-ink-soft">{note}</span>}
      </span>
    </>
  );
  const box = "card grid flex-1 content-start items-center gap-2 sm:grid-cols-[minmax(0,1fr)_auto]";
  return (
    <li className="flex min-w-0">
      {href ? (
        <Link href={href} className={`${box} transition-colors hover:border-[var(--line-strong)]`}>
          {body}
        </Link>
      ) : (
        <div className={box}>{body}</div>
      )}
    </li>
  );
}

function StatusTile({ label, views }: { label: string; views: readonly { state: string }[] }) {
  const { normal, total, problems, tone } = statusTile(views);
  return <Tile label={label} href={STATUS_HREF} value={`${normal} / ${total}`} chip={<StatusChip badge={{ tone, label: problems === 0 ? "正常" : `${problems} 個有問題` }} />} />;
}

const expiryNote = (days: number | null) => (days === null ? null : days <= 0 ? "最近一個今天到期" : days === 1 ? "最近一個明天到期" : `最近一個 ${days} 天後到期`);

type HealthTilesProps = { services: ServiceView[]; crons: CronView[]; users: number; locked: number; invites: number; expiryDays: number | null };

/** 使用者選的 最上面一排四格 排程與外部服務點了到系統狀態頁 */
export function HealthTiles({ services, crons, users, locked, invites, expiryDays }: HealthTilesProps) {
  return (
    <ul aria-label="系統健康" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <StatusTile label="排程" views={crons} />
      <StatusTile label="外部服務" views={services} />
      <Tile label="使用者" value={users} chip={locked > 0 && <StatusChip badge={{ tone: "warning", label: `${locked} 個鎖定中` }} />} />
      <Tile label="有效邀請" value={invites} note={expiryNote(expiryDays)} />
    </ul>
  );
}

export type LockedNotice = { id: string; name: string; lockedUntil: Date };

type Problem = { key: string; tone: "danger" | "warning"; title: string; detail: string | null };

function problemOf(view: { state: string }, problem: Omit<Problem, "tone">): Problem[] {
  const tone = issueTone(view);
  return tone ? [{ ...problem, tone }] : [];
}

function cronDetail(view: CronView): string | null {
  if (view.state === "stale") return view.overdue ?? "太久沒跑";
  return view.summary;
}

/** 有問題時才出現 外部服務與排程到系統狀態頁看詳情 被鎖的帳號直接解除 */
export function AdminNotices({ services, crons, locked }: { services: ServiceView[]; crons: CronView[]; locked: LockedNotice[] }) {
  const problems = [
    ...services.flatMap((view) => problemOf(view, { key: `service:${view.id}`, title: view.label, detail: view.error })),
    ...crons.flatMap((view) => problemOf(view, { key: `cron:${view.task}`, title: view.label, detail: cronDetail(view) })),
  ];
  if (problems.length === 0 && locked.length === 0) return null;
  const shown = problems.slice(0, STATUS_NOTICE_LIMIT);
  const rest = problems.length - shown.length;
  const details = (
    <Link href={STATUS_HREF} className="btn-secondary btn-sm">
      看詳情
    </Link>
  );
  return (
    <NoticeStrip label="要注意">
      {shown.map((problem) => (
        <NoticeItem key={problem.key} tone={problem.tone} title={problem.title} detail={problem.detail} action={details} />
      ))}
      {rest > 0 && <NoticeItem tone="danger" title={`還有 ${rest} 個問題`} action={details} />}
      {locked.map((user) => (
        <NoticeItem
          key={user.id}
          tone="warning"
          title={user.name}
          detail={`鎖定中，到 ${formatTaipeiHourMinute(user.lockedUntil)}`}
          action={
            <ActionButton action={unlockUserAction} fields={{ userId: user.id }} pendingLabel="解除中…" className="btn-secondary btn-sm">
              <Icon name="key-round" className="size-3.5" />
              解除鎖定
            </ActionButton>
          }
        />
      ))}
    </NoticeStrip>
  );
}
