// 同步腳本放在 HTML 的 script 標籤裡 值裡有 </script> 會提早結束標籤
// 所以 < 寫成 \u003c JS 讀到的值不變

/** 把值寫成內嵌腳本裡的 JS 字面值 */
export function scriptValue(value: string | readonly string[] | Readonly<Record<string, string>>): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
