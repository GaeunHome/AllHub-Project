import { connection } from "next/server";
import { Suspense } from "react";
import { requireOwner } from "../auth";
import { cachedAnnouncements } from "../announcements/cached";
import { inviteStatus } from "../auth/invites";
import { displayNameOf } from "../auth/nickname";
import { LAST_SEEN_INTERVAL_MS } from "../auth/users";
import { ROLE_LABELS } from "../db/schema";
import type { ModuleInfo, SearchParams } from "../module";
import { formatRelativeTime } from "../time";
import { FOCUS_FRAME } from "../ui/focus-frame";
import { Icon } from "../ui/icon";
import { CardHeader, PageHeader } from "../ui/page-header";
import { ListSkeleton, LoadingState, Skeleton } from "../ui/skeleton";
import { AdminNotices, HealthTiles } from "./admin-overview";
import { moduleAccessCount, nearestExpiryDays } from "./admin-view";
import { AnnouncementList, NewAnnouncementButton } from "./announcement-list";
import { auditModuleNames } from "./audit-query";
import { cachedInvites, cachedUsers } from "./cached";
import { CreateInvite } from "./create-invite-form";
import { InviteList } from "./invite-list";
import { listLastSeen, listLockedUsers, listModuleDenials, listRecentAuditLogs, type ModuleDenial } from "./service";
import { loadStatusViews, type StatusPageProps } from "./status-page";
import { RECENT_AUDIT_LIMIT, UserPanel } from "./user-panel";
import { UserTable, type UserRow } from "./user-table";

type AdminPageProps = StatusPageProps & { searchParams: SearchParams };

// 手機上打開一個人的面板時 面板自己佔一頁 其他區塊先藏起來
// :has 只比對這一頁裡面 Activity 藏起來的別頁不受影響
const HIDDEN_WITH_PANEL = "max-lg:group-has-[[data-user-panel]]/admin:hidden";

/** 導覽列只是藏起入口 讀資料與 Server Action 都會用 requireOwner 再確認 */
export function AdminPage({ modules, tasks, cronLabels, searchParams }: AdminPageProps) {
  return (
    <div className="group/admin page-stack">
      <div className={HIDDEN_WITH_PANEL}>
        <PageHeader
          title="管理"
          actions={
            // 按鈕等確認是站長才出現 成員打開這一頁時先出現的外框只有標題
            <Suspense fallback={null}>
              <AdminActions modules={modules} />
            </Suspense>
          }
        />
      </div>

      <div className={HIDDEN_WITH_PANEL}>
        <Suspense fallback={<OverviewSkeleton />}>
          <AdminOverview modules={modules} tasks={tasks} cronLabels={cronLabels} />
        </Suspense>
      </div>

      {/* 刪掉一個人後面板不見 焦點落在使用者這一區 */}
      <section aria-labelledby="admin-users" {...FOCUS_FRAME} className="min-w-0">
        <Suspense fallback={<UsersSkeleton />}>
          <UserConsole modules={modules} searchParams={searchParams} />
        </Suspense>
      </section>

      {/* 寬螢幕兩欄等寬 邀請清單每列才不會擠成三行 */}
      <div className={`grid gap-8 xl:grid-cols-2 xl:items-start ${HIDDEN_WITH_PANEL}`}>
        {/* 撤銷後那一列收進已失效 焦點落在這張卡片 */}
        <section aria-labelledby="admin-invites" {...FOCUS_FRAME} className="card stack min-w-0">
          <CardHeader id="admin-invites" icon={<Icon name="link" />}>
            邀請連結
          </CardHeader>
          <Suspense fallback={<ListSkeleton rows={2} label="載入邀請連結…" />}>
            <InviteSection modules={modules} />
          </Suspense>
        </section>

        {/* 刪掉最後一則後清單不見 焦點落在這張卡片 */}
        <section aria-labelledby="admin-announcements" {...FOCUS_FRAME} className="card stack min-w-0">
          <CardHeader id="admin-announcements" icon={<Icon name="megaphone" />}>
            公告
          </CardHeader>
          <Suspense fallback={<ListSkeleton rows={2} label="載入公告…" />}>
            <AnnouncementSection />
          </Suspense>
        </section>
      </div>
    </div>
  );
}

/** 頁首的兩個按鈕 打開的視窗跟原本卡片裡的是同一個 */
export async function AdminActions({ modules }: { modules: ModuleInfo[] }) {
  await requireOwner();
  return (
    <>
      <NewAnnouncementButton />
      <CreateInvite modules={modules} />
    </>
  );
}

/** 最上面一排系統健康 有問題時下面多一條提示 */
export async function AdminOverview(props: StatusPageProps) {
  const owner = await requireOwner();
  // 鎖定與邀請是否到期要用這次請求的時間算 預先讀取時不能先算好
  await connection();
  const now = new Date();
  const [{ services, crons }, users, invites, locked] = await Promise.all([loadStatusViews(props, now), cachedUsers(), cachedInvites(), listLockedUsers(now)]);
  const names = new Map(users.map((user) => [user.id, displayNameOf(user)]));
  // 站長被鎖時進不了這一頁 自己的不列
  const lockedOthers = locked.filter((user) => user.id !== owner.id).map((user) => ({ ...user, name: names.get(user.id) ?? "帳號" }));
  const active = invites.filter((invite) => inviteStatus(invite, now) === "active");
  return (
    // 在提示列解除鎖定後那一件不見 焦點落在這一區
    <div {...FOCUS_FRAME} className="stack">
      <HealthTiles services={services} crons={crons} users={users.length} locked={lockedOthers.length} invites={active.length} expiryDays={nearestExpiryDays(active.map((invite) => invite.expiresAt), now)} />
      <AdminNotices services={services} crons={crons} locked={lockedOthers} />
    </div>
  );
}

/** 每小時才記一次 不到一小時的寫幾分鐘前不準 */
function lastSeenText(seen: Date | undefined, now: Date): string {
  if (!seen) return "還沒有上線紀錄";
  if (now.getTime() - seen.getTime() < LAST_SEEN_INTERVAL_MS) return "1 小時內";
  return formatRelativeTime(seen, now);
}

function deniedByUser(denials: ModuleDenial[]): Map<string, string[]> {
  const byUser = new Map<string, string[]>();
  for (const { userId, moduleId } of denials) byUser.set(userId, [...(byUser.get(userId) ?? []), moduleId]);
  return byUser;
}

/**
 * 使用者表格與網址上 user 那個人的面板 一次讀完
 * 最後上線 鎖定與權限每次直接讀 使用者清單的快取不會因為它們而失效
 */
export async function UserConsole({ modules, searchParams }: { modules: ModuleInfo[]; searchParams: SearchParams }) {
  const owner = await requireOwner();
  // 鎖定是否到期要用這次請求的時間算 預先讀取時不能先算好
  await connection();
  const now = new Date();
  const [users, locked, lastSeen, denials, params] = await Promise.all([cachedUsers(), listLockedUsers(now), listLastSeen(), listModuleDenials(), searchParams]);
  // 站長被鎖時進不了這一頁 所以也不必解除自己的鎖定
  const lockedUntil = new Map(locked.filter((user) => user.id !== owner.id).map((user) => [user.id, user.lockedUntil]));
  const denied = deniedByUser(denials);
  const moduleIds = modules.map((module) => module.id);
  const rows: UserRow[] = users.map((user) => ({
    id: user.id,
    username: user.username,
    nickname: user.nickname,
    name: displayNameOf(user),
    avatar: user.avatar,
    role: user.role,
    roleLabel: ROLE_LABELS[user.role],
    disabled: user.disabledAt !== null,
    locked: lockedUntil.has(user.id),
    self: user.id === owner.id,
    access: moduleAccessCount(user.role, denied.get(user.id) ?? [], moduleIds),
    lastSeen: lastSeenText(lastSeen.get(user.id), now),
  }));
  // 網址誰都能改 只認清單裡的人 刪掉的人當成沒選 表格會把網址上的 user 拿掉
  const wanted = typeof params.user === "string" ? params.user : null;
  const selected = users.find((user) => user.id === wanted) ?? null;
  const recent = selected ? await listRecentAuditLogs(selected.id, RECENT_AUDIT_LIMIT) : [];

  return (
    <div className={selected ? "grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] 2xl:grid-cols-[minmax(0,1fr)_26rem]" : undefined}>
      <div className={selected ? "min-w-0 max-lg:hidden" : "min-w-0"}>
        <UserTable rows={rows} selectedParam={wanted} />
      </div>
      {selected && (
        <UserPanel
          key={selected.id}
          user={selected}
          name={displayNameOf(selected)}
          self={selected.id === owner.id}
          lockedUntil={lockedUntil.get(selected.id) ?? null}
          lastSeen={lastSeenText(lastSeen.get(selected.id), now)}
          modules={modules}
          denied={new Set(denied.get(selected.id))}
          recent={recent}
          moduleNames={auditModuleNames(modules)}
        />
      )}
    </div>
  );
}

export async function InviteSection({ modules }: { modules: ModuleInfo[] }) {
  await requireOwner();
  // 有效或過期要用這次請求的時間算 預先讀取時不能先算好
  await connection();
  return <InviteList invites={await cachedInvites()} now={new Date()} modules={modules} />;
}

export async function AnnouncementSection() {
  await requireOwner();
  // 有沒有結束要用這次請求的時間算 預先讀取時不能先算好
  await connection();
  return <AnnouncementList rows={await cachedAnnouncements()} now={new Date()} />;
}

function OverviewSkeleton() {
  return (
    <LoadingState label="載入系統健康…" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {Array.from({ length: 4 }, (_, i) => (
        <Skeleton key={i} className="h-[6.5rem] rounded-2xl" />
      ))}
    </LoadingState>
  );
}

function UsersSkeleton() {
  return (
    <div className="card stack">
      <CardHeader id="admin-users" icon={<Icon name="users" />}>
        使用者
      </CardHeader>
      <ListSkeleton rows={3} label="載入使用者…" />
    </div>
  );
}
