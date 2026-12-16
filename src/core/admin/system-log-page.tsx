import Link from "next/link";
import { Suspense } from "react";
import { requireOwner } from "../auth";
import { LOG_LEVELS, type LogLevel } from "../db/schema";
import { listLogs, type LogQuery, type LogRow } from "../logs/store";
import type { ModuleInfo, SearchParams } from "../module";
import { LOG_RETENTION_DAYS } from "../retention";
import { formatTaipeiDateTime } from "../time";
import { EmptyState } from "../ui/empty-state";
import { Icon } from "../ui/icon";
import { InfoTip } from "../ui/info-tip";
import { PageBanner } from "../ui/page-banner";
import { ListSkeleton } from "../ui/skeleton";
import { auditModuleNames } from "./audit-query";

type SystemLogPageProps = { modules: ModuleInfo[]; searchParams: SearchParams };
type Params = Awaited<SearchParams>;

const LEVEL_LABELS: Record<LogLevel, string> = { error: "錯誤", warn: "警告" };
// log 開頭方括號裡的 core 的部分 模組的用 info.ts 的名稱
const CORE_SCOPES: Record<string, string> = { push: "手機通知", cron: "排程", status: "系統狀態", audit: "操作紀錄", notifications: "通知", announcements: "公告" };
const SCOPE_PATTERN = /^[a-z0-9][a-z0-9:-]{0,31}$/;

const single = (value: Params[string]) => (typeof value === "string" ? value.trim() : "");
const isLevel = (value: string): value is LogLevel => (LOG_LEVELS as readonly string[]).includes(value);

/** 網址誰都能改 認不得的條件當成沒有篩選 */
export function parseLogQuery(params: Params): LogQuery {
  const scope = single(params.scope);
  const level = single(params.level);
  return { ...(SCOPE_PATTERN.test(scope) ? { scope } : {}), ...(isLevel(level) ? { level } : {}) };
}

function scopeNames(modules: readonly ModuleInfo[]): Map<string, string> {
  return new Map([...auditModuleNames(modules), ...Object.entries(CORE_SCOPES)]);
}

/** 導覽列沒有入口 從系統狀態頁進來 讀資料前一樣用 requireOwner 再確認 */
export function SystemLogPage(props: SystemLogPageProps) {
  return (
    <div className="page-stack">
      <PageBanner
        image="/images/scenes/banner-admin.svg"
        icon={<Icon name="circle-alert" />}
        title={
          <span className="inline-flex items-center gap-1">
            錯誤與警告
            <InfoTip label="錯誤與警告的說明">保留 {LOG_RETENTION_DAYS} 天，同一小時同一則合併計次，不記密碼與 cookie</InfoTip>
          </span>
        }
        actions={
          <Link href="/admin/status" className="scene-button">
            回系統狀態
          </Link>
        }
      />
      <Suspense fallback={<ListSkeleton rows={6} label="載入錯誤與警告…" />}>
        <SystemLogSection {...props} />
      </Suspense>
    </div>
  );
}

export async function SystemLogSection({ modules, searchParams }: SystemLogPageProps) {
  await requireOwner();
  const query = parseLogQuery(await searchParams);
  const rows = await listLogs(query);
  const names = scopeNames(modules);
  return (
    <>
      <LogFilters query={query} names={names} />
      {rows.length === 0 ? <EmptyState icon="circle-alert" title={`最近 ${LOG_RETENTION_DAYS} 天沒有錯誤與警告`} /> : <LogTable rows={rows} names={names} />}
    </>
  );
}

function LogFilters({ query, names }: { query: LogQuery; names: Map<string, string> }) {
  return (
    <form method="get" action="/admin/system-logs" className="card grid gap-4 sm:grid-cols-2 xl:grid-cols-[repeat(2,minmax(0,1fr))_auto] xl:items-end">
      <label className="field">
        <span className="field-label">功能</span>
        <select name="scope" defaultValue={query.scope ?? ""} className="input">
          <option value="">全部</option>
          {[...names].map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span className="field-label">等級</span>
        <select name="level" defaultValue={query.level ?? ""} className="input">
          <option value="">全部</option>
          {LOG_LEVELS.map((level) => (
            <option key={level} value={level}>
              {LEVEL_LABELS[level]}
            </option>
          ))}
        </select>
      </label>
      <div className="button-row">
        <button className="btn-primary">篩選</button>
        <Link href="/admin/system-logs" className="btn-ghost">
          清除
        </Link>
      </div>
    </form>
  );
}

// 跟系統狀態頁同一種清單 手機上每一列改成兩行 不用橫向捲動
function LogTable({ rows, names }: { rows: LogRow[]; names: Map<string, string> }) {
  return (
    <div className="card p-0">
      <table className="status-table">
        <thead>
          <tr>
            <th scope="col">功能</th>
            <th scope="col">內容</th>
            <th scope="col">次數</th>
            <th scope="col">最後一次</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <th scope="row" className="status-name">
                <span className="flex items-center gap-2.5">
                  <span aria-hidden="true" className={`status-dot status-dot-md ${row.level === "error" ? "status-dot-danger" : "status-dot-warning"}`} />
                  <span className="font-medium text-ink">{names.get(row.scope) ?? row.scope}</span>
                </span>
              </th>
              <td className="status-result">
                <span className="block font-medium text-ink">{LEVEL_LABELS[row.level]}</span>
                <span className="block break-words text-ink">{row.message}</span>
              </td>
              <td className="status-took">{row.count} 次</td>
              <td className="status-when">{formatTaipeiDateTime(row.lastAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
