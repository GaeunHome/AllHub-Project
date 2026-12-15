"use client";

import { useId } from "react";
import { InfoTip } from "@/core/ui/info-tip";
import { useToast } from "@/core/ui/toast";
import { compareSpoken } from "../../../lib/shadowing-rules";
import { asrPref, type LocalRecognition } from "../../recognition";

const recognitionShown = (status: LocalRecognition["status"]) => status === "available" || status === "downloadable" || status === "downloading";

/** 只在保證裝置上辨識的瀏覽器出現 預設關 存在這台裝置 放在右欄 */
export function RecognitionSwitch({ recognition }: { recognition: LocalRecognition }) {
  const toast = useToast();
  const statusId = useId();
  const on = asrPref.useValue();
  const { status } = recognition;
  if (!recognitionShown(status)) return null;

  const toggle = async () => {
    if (on) {
      asrPref.save(false);
      return;
    }
    asrPref.save(true);
    // 第一次要下載語言包 瀏覽器規定要在使用者按下去時開始
    if (status === "downloadable" && !(await recognition.install())) toast.warning("語言包下載失敗", "請稍後再打開一次");
  };

  const text = !on ? (status === "available" ? "關著，只用耳朵比對" : "關著，打開時要先下載韓文的辨識語言包（幾十到幾百 MB）") : status === "available" ? "開著，錄音時在這台裝置上一起辨識" : status === "downloading" ? "韓文語言包下載中，好了才會辨識" : "要先下載韓文語言包，關掉再打開一次";

  return (
    <div className="kr-asr">
      <button type="button" role="switch" aria-checked={on} aria-describedby={statusId} className="kr-asr-switch" onClick={() => void toggle()}>
        <span aria-hidden="true" className="switch-visual" />
        <b>語音辨識</b>
      </button>
      <InfoTip label="語音辨識">只在這台裝置上辨識 不送到雲端 結果也不存檔</InfoTip>
      <p id={statusId} className="kr-asr-status">
        {text}
      </p>
    </div>
  );
}

/** 辨識開著而且錄完時 在主卡寫哪些字沒對上 */
export function RecognitionResult({ recognition, on, heard, target }: { recognition: LocalRecognition; on: boolean; heard: { text: string; error: string | null } | null; target: string }) {
  if (!recognitionShown(recognition.status) || !on || !heard) return null;
  const result = !heard.error && heard.text ? compareSpoken(target, heard.text) : null;
  return (
    <div role="status" className="stack gap-1.5">
      {result ? (
        <>
          <p lang="ko" className="kr-diff">
            {result.parts.map((part, i) =>
              part.miss ? (
                <span key={i} className="kr-miss">
                  {part.text}
                </span>
              ) : (
                <span key={i}>{part.text}</span>
              ),
            )}
          </p>
          <p>
            {result.missed.length === 0 ? (
              "每個字都對上了"
            ) : (
              <>
                沒對上的字：<span lang="ko">{result.missed.join("、")}</span>
              </>
            )}
          </p>
        </>
      ) : (
        <p>這次沒有辨識出來，再錄一次試試</p>
      )}
    </div>
  );
}
