import { requireModule } from "@/core/auth";
import { NoticeItem } from "@/core/ui/notice-strip";
import { accountHref } from "../../lib/urls";
import type { ZzzAccountView } from "../../service/accounts";
import { cachedAccounts, cachedNote } from "../../service/cached";
import { accountNotice } from "../home-view";

/** 跟即時便箋讀同一份快取 不會多問 HoYoLAB */
export async function ZzzNotices() {
  const user = await requireModule("zzz");
  const accounts = await cachedAccounts(user.id);
  return Promise.all(accounts.map((account) => noticeOf(user.id, account)));
}

async function noticeOf(userId: string, account: ZzzAccountView) {
  const notice = accountNotice(account, await cachedNote(userId, account.id));
  return notice && <NoticeItem key={account.id} tone={notice.tone} title={notice.title} detail={notice.detail} href={accountHref(account.id)} />;
}
