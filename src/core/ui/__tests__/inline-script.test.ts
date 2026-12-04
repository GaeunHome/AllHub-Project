import { describe, expect, it } from "vitest";
import { htmlFlagScript } from "../html-flag";
import { scriptValue } from "../inline-script";

describe("內嵌同步腳本裡的值", () => {
  it("值裡有 </script> 時不會提早結束 script 標籤，JS 讀到的值照舊", () => {
    const value = "</script><script>alert(1)</script><!--";

    expect(scriptValue(value)).not.toContain("<");
    expect(JSON.parse(scriptValue(value))).toBe(value);
    expect(JSON.parse(scriptValue(["a</script>", "b"]))).toEqual(["a</script>", "b"]);
  });

  it("html 屬性的同步腳本：key、值與屬性名稱都不會結束標籤", () => {
    expect(htmlFlagScript("k</script>", "v</script>", "data-x</script>")).not.toContain("</script");
  });
});
