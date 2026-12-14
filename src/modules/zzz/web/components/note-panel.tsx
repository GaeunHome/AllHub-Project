import { requireModule } from "@/core/auth";
import { Icon } from "@/core/ui/icon";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { batteryFullAt, batteryFullText, percentOf } from "../../lib/battery";
import { cookieFlagOf, type ZzzNote } from "../../lib/responses";
import type { ZzzAccountView } from "../../service/accounts";
import { cachedNote } from "../../service/cached";
import { refreshLoginAfter, syncCookieFlagAfter } from "../cookie-flag";
import { noteItems } from "../note-view";
import { ZzzTitle } from "./zzz-visuals";

/**
 * 即時便箋 電量最大 下面是每天與每週的項目
 * cookie 失效標記只看這一塊 登入過期而且有 stoken 時交給換新
 */
export async function NotePanel({ account }: { account: ZzzAccountView }) {
  const user = await requireModule("zzz");
  const result = await cachedNote(user.id, account.id);
  if (!result.ok && result.loginExpired) refreshLoginAfter(user.id, account.id, result);
  else syncCookieFlagAfter(user.id, account, cookieFlagOf(result));

  return (
    <section aria-labelledby="zzz-note-title" className="zzz-panel">
      <ZzzTitle id="zzz-note-title">即時便箋</ZzzTitle>
      {result.ok ? (
        <NoteBody note={result.note} fetchedAt={result.fetchedAt} now={new Date()} />
      ) : (
        <p className="notice">
          <Icon name="circle-alert" />
          {result.message}
        </p>
      )}
    </section>
  );
}

export function NoteBody({ note, fetchedAt, now }: { note: ZzzNote; fetchedAt: Date; now: Date }) {
  const fullText = batteryFullText(note, batteryFullAt(note, fetchedAt, now), now);
  return (
    <>
      <div className="zzz-battery">
        <p className="flex items-baseline gap-1.5">
          <span className="sr-only">電量</span>
          <span className="zzz-big">{note.battery ?? "—"}</span>
          <span className="zzz-big-max">/{note.batteryMax ?? "—"}</span>
        </p>
        <div className="zzz-battery-bar" role="img" aria-label={`電量 ${percentOf(note.battery, note.batteryMax)}%`}>
          <div className="zzz-battery-fill" style={{ width: `${percentOf(note.battery, note.batteryMax)}%` }} />
        </div>
        {fullText && (
          <p className="flex items-center gap-1.5 font-semibold text-ink">
            <Icon name="battery-charging" className="size-4 text-zzz-yellow" />
            {fullText}
          </p>
        )}
      </div>
      <ul className="zzz-checklist">
        {noteItems(note).map((item) => (
          <li key={item.label} className="zzz-check">
            <span className="text-ink">{item.label}</span>
            <span className="flex flex-col items-end">
              <span className="zzz-check-state" data-state={item.state ?? undefined}>
                {item.state === "done" && <Icon name="circle-check" className="size-4" />}
                {item.state === "pending" && <Icon name="circle-alert" className="size-4" />}
                {item.value}
              </span>
              {item.detail && <span className="text-sm text-ink-soft">{item.detail}</span>}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function NotePanelSkeleton() {
  return (
    <LoadingState label="載入即時便箋…" className="zzz-panel">
      <Skeleton className="h-7 w-32" />
      <Skeleton className="h-12 w-40" />
      <Skeleton className="h-7 w-full" />
      <Skeleton className="h-48 w-full" />
    </LoadingState>
  );
}
