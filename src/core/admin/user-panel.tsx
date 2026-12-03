import Link from "next/link";
import type { ReactNode } from "react";
import { ROLE_LABELS } from "../db/schema";
import type { ModuleInfo } from "../module";
import { AUDIT_RETENTION_DAYS } from "../retention";
import { formatTaipeiDateTime, formatTaipeiHourMinute, formatTaipeiMonthDay } from "../time";
import { ActionButton } from "../ui/action-button";
import { BackLink } from "../ui/back-link";
import { Fact, FactList } from "../ui/fact-list";
import { Icon } from "../ui/icon";
import { InfoTip } from "../ui/info-tip";
import { UserAvatar } from "../ui/user-avatar";
import { deleteUserAction, setUserDisabledAction, unlockUserAction } from "./actions";
import { auditHref } from "./audit-query";
import { ModuleSwitch } from "./module-switch";
import { ResetLinkButton } from "./reset-link-button";
import type { AuditLogRow, ManagedUser } from "./service";
import { UserPanelFrame } from "./user-panel-frame";

/** 面板裡最近的操作列幾筆 更多的到操作紀錄頁看 */
export const RECENT_AUDIT_LIMIT = 5;

type PanelModule = Pick<ModuleInfo, "id" | "name" | "icon" | "accent">;

export type UserPanelProps = {
  user: ManagedUser;
  name: string;
  self: boolean;
  lockedUntil: Date | null;
  lastSeen: string;
  modules: PanelModule[];
  denied: ReadonlySet<string>;
  recent: AuditLogRow[];
  moduleNames: ReadonlyMap<string, string>;
};

/** 停用等於凍結 排程與通知暫停 資料與訂閱保留 恢復後要重新登入 */
const disableConfirmMessage = (username: string) =>
  `確定停用「${username}」？停用後他會立刻被登出、不能再登入，排程與通知也會暫停；資料與追蹤的訂閱都會保留，恢復後要重新登入。`;

const deleteConfirmMessage = (username: string) => `確定刪除帳號「${username}」？刪除後無法復原，他建立的邀請連結也會一起刪除。`;

// 面板很窄 帳號的動作一個按鈕一行
const PANEL_BUTTON = "btn-secondary w-full";

function PanelSection({ title, actions, children }: { title: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="card-row flex flex-col gap-3 py-4">
      <header className="flex min-h-9 items-center justify-between gap-3">
        <h3 className="flex items-center gap-1 font-semibold text-ink">{title}</h3>
        {actions}
      </header>
      {children}
    </section>
  );
}

/**
 * 一個面板做完一個人的事 自己那一列照舊不給停用 刪除與重設密碼
 * 停用自己就沒人能恢復 刪除與改密碼要到帳號頁輸入密碼 站長被鎖時也進不了這一頁
 */
export function UserPanel({ user, name, self, lockedUntil, lastSeen, modules, denied, recent, moduleNames }: UserPanelProps) {
  const owner = user.role === "owner";
  return (
    <UserPanelFrame label={`${name}的面板`} className="stack min-w-0 lg:sticky lg:top-20">
      {/* 窄螢幕的面板自己佔一頁 寬螢幕在表格旁邊用右上角的關閉 */}
      <div className="lg:hidden">
        <BackLink href="/admin">回到清單</BackLink>
      </div>
      <div className="card flex flex-col divide-y divide-line p-0">
        <header className="card-row flex items-start gap-4 py-5">
          <UserAvatar username={user.username} name={name} size="md" avatar={user.avatar} />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <h2 className="text-lg font-semibold break-all text-ink">
              {name}
              {self && "（你）"}
            </h2>
            <p className="flex flex-wrap items-center gap-2">
              <span className={owner ? "chip chip-brand" : "chip"}>{ROLE_LABELS[user.role]}</span>
              {user.disabledAt && <span className="chip chip-danger">已停用</span>}
              {user.nickname && <span className="break-all text-ink-soft">{user.username}</span>}
            </p>
          </div>
          <Link href="/admin" scroll={false} aria-label="關閉面板" className="icon-button -mt-1 -mr-2 max-lg:hidden">
            <Icon name="x" className="size-5" />
          </Link>
        </header>

        <PanelSection title={<>可以用的功能{owner && <InfoTip label="站長的功能">站長一律全部能用，不能關掉</InfoTip>}</>}>
          <ul aria-label="可以用的功能" className="flex flex-col">
            {modules.map((module) => {
              const label = `${name}：${module.name}`;
              const moduleName = (
                <>
                  <Icon src={module.icon} className="size-5 shrink-0 text-accent" />
                  <span className="min-w-0 flex-1 break-words text-ink">{module.name}</span>
                </>
              );
              return (
                <li key={module.id} data-accent={module.accent}>
                  {owner ? (
                    <label className="flex min-h-11 items-center gap-3">
                      {moduleName}
                      <input type="checkbox" role="switch" aria-label={label} checked disabled className="switch" />
                    </label>
                  ) : (
                    <ModuleSwitch userId={user.id} moduleId={module.id} allowed={!denied.has(module.id)} label={label}>
                      {moduleName}
                    </ModuleSwitch>
                  )}
                </li>
              );
            })}
          </ul>
        </PanelSection>

        <PanelSection title="帳號">
          <FactList>
            <Fact label="建立於">{formatTaipeiDateTime(user.createdAt)}</Fact>
            {user.disabledAt && <Fact label="停用於">{formatTaipeiDateTime(user.disabledAt)}</Fact>}
            <Fact label="最後上線">{lastSeen}</Fact>
            {lockedUntil && (
              <Fact label="登入">
                <span className="chip chip-warning">{`鎖定中，到 ${formatTaipeiHourMinute(lockedUntil)}`}</span>
              </Fact>
            )}
          </FactList>
          {!self && (
            <div className="flex flex-col gap-2">
              {lockedUntil && (
                <ActionButton action={unlockUserAction} fields={{ userId: user.id }} pendingLabel="解除中…" formClassName="flex" className={PANEL_BUTTON}>
                  <Icon name="key-round" className="size-4" />
                  解除鎖定
                </ActionButton>
              )}
              {/* 停用的帳號不能重設密碼 恢復後才出現 */}
              {!user.disabledAt && <ResetLinkButton userId={user.id} username={user.username} className={PANEL_BUTTON} />}
              <ActionButton
                // 停用要先確認 恢復不用 換按鈕時整個表單換掉 焦點才會交給面板 不會掉到 body
                key={user.disabledAt ? "restore" : "disable"}
                action={setUserDisabledAction}
                fields={{ userId: user.id, disabled: user.disabledAt ? "false" : "true" }}
                confirmMessage={user.disabledAt ? undefined : disableConfirmMessage(user.username)}
                formClassName="flex"
                className={PANEL_BUTTON}
              >
                <Icon name={user.disabledAt ? "refresh-cw" : "lock"} className="size-4" />
                {user.disabledAt ? "恢復帳號" : "停用帳號"}
              </ActionButton>
            </div>
          )}
        </PanelSection>

        <PanelSection
          title="最近的操作"
          actions={
            <Link href={auditHref({ page: 1 }, { actor: user.username })} className="card-header-link">
              全部紀錄
              <Icon name="chevron-right" className="size-4" />
            </Link>
          }
        >
          {recent.length === 0 ? (
            <p className="text-ink">最近 {AUDIT_RETENTION_DAYS} 天沒有操作紀錄</p>
          ) : (
            <ul aria-label="最近的操作" className="flex flex-col gap-2.5">
              {recent.map((row) => (
                <li key={row.id} className="flex items-baseline justify-between gap-3">
                  <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-medium break-words text-ink">{`${moduleNames.get(row.module) ?? row.module}：${row.action}`}</span>
                    {row.outcome === "failure" && <span className="chip chip-danger">失敗</span>}
                  </span>
                  <span className="shrink-0 text-sm text-ink-soft tabular-nums">{`${formatTaipeiMonthDay(row.createdAt)} ${formatTaipeiHourMinute(row.createdAt)}`}</span>
                </li>
              ))}
            </ul>
          )}
        </PanelSection>

        {!self && (
          <div className="card-row py-4">
            <ActionButton action={deleteUserAction} fields={{ userId: user.id }} confirmMessage={deleteConfirmMessage(user.username)} pendingLabel="刪除中…" className="btn-danger">
              <Icon name="trash-2" className="size-4" />
              刪除帳號與資料
            </ActionButton>
          </div>
        )}
      </div>
    </UserPanelFrame>
  );
}
