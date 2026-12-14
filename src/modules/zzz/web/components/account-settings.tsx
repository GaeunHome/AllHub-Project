import { ActionButton } from "@/core/ui/action-button";
import { Icon } from "@/core/ui/icon";
import { removeAccountAction, setThresholdAction } from "../actions";
import type { ZzzAccountView } from "../../service/accounts";
import { AccountActionForm } from "./account-action-form";

/** 電量提醒的門檻與移除帳號 不常用 收在帳號設定裡 */
export function AccountSettings({ account }: { account: ZzzAccountView }) {
  return (
    <details className="disclosure text-sm">
      <summary>
        <Icon name="settings" className="size-4" />
        帳號設定
      </summary>
      <div className="stack">
        <div className="flex flex-wrap items-start gap-2">
          <AccountActionForm action={setThresholdAction} accountId={account.id} label="設定電量提醒門檻" pendingLabel="儲存中…" icon="bell">
            <input
              type="number"
              name="threshold"
              min={0}
              max={1000}
              aria-label="電量提醒門檻"
              defaultValue={account.batteryAlertThreshold ?? ""}
              placeholder="預設：上限 − 20"
              className="input w-44"
            />
          </AccountActionForm>
        </div>
        <p className="text-ink">電量快到門檻時通知你，每兩小時檢查一次；門檻設得比上限高等於關掉提醒。</p>
        <div>
          <ActionButton
            action={removeAccountAction}
            fields={{ accountId: account.id }}
            confirmMessage={`確定移除「${account.nickname ?? account.uid}」？之後要重新連結才會再出現。`}
            pendingLabel={
              <>
                <Icon name="trash-2" className="size-4" />
                移除中…
              </>
            }
            className="btn-danger"
          >
            <Icon name="trash-2" className="size-4" />
            移除這個帳號
          </ActionButton>
        </div>
      </div>
    </details>
  );
}
