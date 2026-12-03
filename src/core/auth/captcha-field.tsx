"use client";

import { useId, useState } from "react";
import { Icon } from "../ui/icon";
import { CAPTCHA_FIELD } from "./messages";

/**
 * src 由伺服器算繪時帶上時間參數
 * 送出後 resetSignal 會換 或按換一張 都重新載入圖 伺服器也一起換 cookie
 */
export function CaptchaField({ src, resetSignal }: { src: string; resetSignal: unknown }) {
  const id = useId();
  const [version, setVersion] = useState(0);
  const [seenSignal, setSeenSignal] = useState(resetSignal);
  // 送出後伺服器已清掉這張的 cookie 算繪時就換新圖 不必等 effect
  if (seenSignal !== resetSignal) {
    setSeenSignal(resetSignal);
    setVersion((current) => current + 1);
  }
  const imageSrc = version === 0 ? src : `${src}&r=${version}`;

  return (
    <div className="field">
      {/* 換一張放在標籤這一行的右邊 正好在圖的上面 輸入框那一行才不擠 */}
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="field-label">
          驗證碼
        </label>
        <button type="button" onClick={() => setVersion((current) => current + 1)} className="field-action">
          <Icon name="refresh-cw" className="size-3.5" />
          換一張
        </button>
      </div>
      <div className="flex items-center gap-2">
        {/* 換圖時一起清掉剛才打的字 */}
        <input key={version} id={id} name={CAPTCHA_FIELD} required autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={10} className="input" />
        {/* eslint-disable-next-line @next/next/no-img-element -- 每次都要向伺服器拿新的圖與 cookie，不能經 next/image 最佳化或快取 */}
        <img src={imageSrc} alt="驗證碼圖片" width={170} height={60} className="h-11 w-auto shrink-0 rounded-lg border border-line-strong" />
      </div>
    </div>
  );
}
