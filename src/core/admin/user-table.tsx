"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useEffect, useOptimistic, useRef, useState, type MouseEvent } from "react";
import type { UserRole } from "../db/schema";
import { Icon } from "../ui/icon";
import { CardHeader } from "../ui/page-header";
import { SegmentedControl } from "../ui/segmented-control";
import { UserAvatar } from "../ui/user-avatar";
import { filterUsers, moduleAccessLabel, USER_FILTERS, type AccessCount, type UserFilter } from "./admin-view";

/** 伺服器算好的一列 時間已經寫成字 瀏覽器只做搜尋與篩選 */
export type UserRow = {
  id: string;
  username: string;
  nickname: string | null;
  name: string;
  avatar: string | null;
  role: UserRole;
  roleLabel: string;
  disabled: boolean;
  locked: boolean;
  self: boolean;
  access: AccessCount;
  lastSeen: string;
};

/** 跟面板並排的寬度 比這窄時面板自己佔一頁 */
export const SIDE_BY_SIDE = "(min-width: 64rem)";

export const userHref = (id: string) => `/admin?user=${id}`;

// 從表格點進來的才把焦點移進面板 直接打開網址或重新整理時不搶焦點
let openedFromList = false;

function markOpenedFromList(): void {
  openedFromList = true;
}

export function takeOpenedFromList(): boolean {
  const opened = openedFromList;
  openedFromList = false;
  return opened;
}

/** 一個人一個標籤 停用與鎖定比角色要緊 */
function StateChip({ row }: { row: UserRow }) {
  if (row.disabled) return <span className="chip chip-danger">已停用</span>;
  if (row.locked) return <span className="chip chip-warning">鎖定中</span>;
  return <span className={row.role === "owner" ? "chip chip-brand" : "chip"}>{row.roleLabel}</span>;
}

/** 細長條加上數字 全部能用或都不能用時寫字 */
function AccessMeter({ access }: { access: AccessCount }) {
  const percent = access.total === 0 ? 0 : Math.round((access.allowed / access.total) * 100);
  return (
    <span className="flex items-center gap-2.5">
      <span aria-hidden className="progress-track w-16 shrink-0">
        <span className="progress-fill block" style={{ width: `${percent}%` }} />
      </span>
      <span className="text-ink tabular-nums">{moduleAccessLabel(access)}</span>
    </span>
  );
}

const ROW_HOVER = "hover:bg-[color-mix(in_srgb,currentColor_5%,transparent)]";
const ROW_SELECTED = "bg-[color-mix(in_srgb,var(--brand)_8%,transparent)]";

/**
 * 點一列在網址帶上 user 由伺服器算繪那個人的面板 搜尋與篩選留在這裡
 * 面板關掉時焦點掉了就回到剛才那一列
 */
export function UserTable({ rows, selectedParam }: { rows: UserRow[]; selectedParam: string | null }) {
  const router = useRouter();
  const [filter, setFilter] = useState<UserFilter>("all");
  const [query, setQuery] = useState("");
  const selectedId = rows.some((row) => row.id === selectedParam) ? selectedParam : null;
  const missing = selectedParam !== null && selectedId === null;
  const [shownId, setShownId] = useOptimistic(selectedId);
  const tableRef = useRef<HTMLTableElement>(null);
  const previous = useRef(selectedId);
  const shown = filterUsers(rows, filter, query);

  // 在面板刪掉那個人後網址還帶著他 拿掉 user 不留上一頁的紀錄 焦點留在刪除時落下的使用者區塊
  useEffect(() => {
    if (missing) router.replace("/admin", { scroll: false });
  }, [missing, router]);

  useEffect(() => {
    const before = previous.current;
    previous.current = selectedId;
    if (!before || selectedId) return;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    tableRef.current?.querySelector<HTMLElement>(`[data-user-link="${before}"]`)?.focus();
  }, [selectedId]);

  const open = (event: MouseEvent, id: string) => {
    // 按著 Ctrl 或中鍵的照瀏覽器的做法開新分頁
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    markOpenedFromList();
    startTransition(() => {
      setShownId(id);
      router.push(userHref(id), { scroll: false });
    });
  };

  return (
    <div className="card stack min-w-0 overflow-hidden">
      <CardHeader
        id="admin-users"
        icon={<Icon name="users" />}
        actions={
          <Link href="/admin/logs" className="card-header-link">
            操作紀錄
            <Icon name="chevron-right" className="size-4" />
          </Link>
        }
      >
        使用者
      </CardHeader>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <SegmentedControl label="篩選" options={USER_FILTERS} value={filter} onChange={setFilter} />
        <div className="relative min-w-0 flex-1 basis-56 sm:max-w-sm">
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" />
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} autoComplete="off" enterKeyHint="search" aria-label="搜尋使用者" placeholder="搜尋名稱或帳號" className="input pl-10" />
        </div>
      </div>
      <p role="status" className="sr-only">
        {shown.length === rows.length ? "" : `找到 ${shown.length} 人`}
      </p>
      {/* 抵掉卡片的內距 表格撐滿左右 第一欄的字對齊標題 */}
      <div className="-mx-5 -mb-5 sm:-mx-6 sm:-mb-6">
        <table ref={tableRef} data-user-table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-t border-line bg-[var(--surface-muted)] text-sm">
              <th scope="col" className="py-2.5 pr-3 pl-5 font-semibold text-ink sm:pl-6">
                使用者
              </th>
              <th scope="col" className="px-3 py-2.5 font-semibold text-ink">
                角色
              </th>
              <th scope="col" className="hidden px-3 py-2.5 font-semibold text-ink sm:table-cell">
                可以用的功能
              </th>
              <th scope="col" className="py-2.5 pr-5 pl-3 font-semibold text-ink sm:pr-6">
                最後上線
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => {
              const selected = row.id === shownId;
              return (
                <tr key={row.id} onClick={(event) => open(event, row.id)} className={`cursor-pointer border-t border-line ${selected ? ROW_SELECTED : ROW_HOVER}`}>
                  <td className="py-3 pr-3 pl-5 sm:pl-6">
                    <span className="flex min-w-0 items-center gap-3">
                      <UserAvatar username={row.username} name={row.name} size="sm" avatar={row.avatar} />
                      <span className="flex min-w-0 flex-col">
                        <Link href={userHref(row.id)} data-user-link={row.id} aria-current={selected || undefined} onClick={(event) => open(event, row.id)} className="font-semibold break-all text-ink">
                          {row.name}
                          {row.self && "（你）"}
                        </Link>
                        {row.nickname && <span className="text-sm break-all text-ink-soft">{row.username}</span>}
                      </span>
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    <StateChip row={row} />
                  </td>
                  <td className="hidden px-3 py-3 sm:table-cell">
                    <AccessMeter access={row.access} />
                  </td>
                  <td className="py-3 pr-5 pl-3 text-ink tabular-nums sm:pr-6">{row.lastSeen}</td>
                </tr>
              );
            })}
            {shown.length === 0 && (
              <tr className="border-t border-line">
                <td colSpan={4} className="px-5 py-6 text-ink sm:px-6">
                  沒有符合的使用者
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
