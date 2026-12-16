import Link from "next/link";
import { DRAG_SCROLL } from "@/core/ui/drag-scroll";
import { serverLabel } from "../../lib/roles";
import { accountHref } from "../../lib/urls";
import type { ZzzAccountView } from "../../service/accounts";

/** 連結兩個以上的帳號時用伺服器與暱稱切換 只有一個時不顯示 hrefOf 讓子頁切換後留在同一頁 */
export function AccountTabs({ accounts, selectedId, hrefOf = accountHref }: { accounts: ZzzAccountView[]; selectedId: number; hrefOf?: (accountId: number) => string }) {
  if (accounts.length < 2) return null;
  return (
    <nav {...DRAG_SCROLL} aria-label="切換帳號" className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1">
      {accounts.map((account) => (
        <Link key={account.id} href={hrefOf(account.id)} scroll={false} aria-current={account.id === selectedId ? "page" : undefined} className="nav-pill">
          <span>{serverLabel(account.region)}</span>
          <span>{account.nickname ?? account.uid}</span>
        </Link>
      ))}
    </nav>
  );
}
