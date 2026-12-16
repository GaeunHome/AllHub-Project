import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { toasts } from "@/dev/toast-stub";
import { escapeRegExp, textOf } from "@/dev/test-helpers";
import type { FormState } from "../form-message";
import { declarationOf, readStylesheet, stylesheetRules } from "@/dev/stylesheet";

vi.mock("../toast", () => import("@/dev/toast-stub"));

const { AUTOFOCUS_UNLESS_TOUCH, Dialog, DialogButton, dialogFormAction, isBackdropClick, keyboardInsets, returnFocusTarget, showDialog, useDialog, useDialogForm } = await import("../dialog");
const { keepFocusInFrame } = await import("../focus-frame");

const amountInput = createElement("input", { name: "amount" });
type DialogProps = Parameters<typeof Dialog>[0];
type DialogButtonProps = Parameters<typeof DialogButton>[0];
/** 內容照 JSX 寫法放在第三個參數 props 型別卻要求 children 所以先轉型 */
const renderDialog = (props: Omit<DialogProps, "children">, child: ReactNode = amountInput) => renderToStaticMarkup(createElement(Dialog, props as DialogProps, child));

describe("彈出視窗（core/ui/dialog）", () => {
  it("關著時只有 dialog 外框，內容還沒算繪（表單每次打開都是新的）", () => {
    const markup = renderDialog({ open: false, onClose: vi.fn(), title: "記一筆" });

    expect(markup).toMatch(/^<dialog[^>]*class="dialog dialog-md[^"]*"/);
    expect(markup).not.toContain("open");
    expect(markup).not.toContain('name="amount"');
  });

  it("開著時：標題列有標題與關閉的 X（type=button、正方形），dialog 以標題命名；內容在可捲動的本文裡", () => {
    const markup = renderDialog({ open: true, onClose: vi.fn(), title: "記一筆", size: "sm", className: "sr-dialog" });

    const dialog = markup.match(/^<dialog[^>]*>/)![0];
    expect(dialog).toContain("dialog-sm");
    expect(dialog).toContain("sr-dialog");
    const labelledBy = dialog.match(/aria-labelledby="([^"]+)"/)![1];
    expect(markup).toMatch(new RegExp(`<h2[^>]*id="${labelledBy}"[^>]*>記一筆</h2>`));
    const close = markup.match(/<button[^>]*aria-label="關閉"[^>]*>/)![0];
    expect(close).toContain('type="button"');
    expect(close).toContain("btn-icon");
    expect(markup).toMatch(/<div class="dialog-body[^"]*">.*name="amount"/);
    expect(markup.indexOf("dialog-header")).toBeLessThan(markup.indexOf("dialog-body"));
  });

  it("describedBy：打開時報讀器連同標題一起念的說明（內容跟視窗一起出現，live region 來不及念）", () => {
    const markup = renderDialog({ open: true, onClose: vi.fn(), title: "邀請連結已建立", describedBy: "summary warning" }, createElement("p", { id: "summary" }, "已建立邀請連結"));

    expect(markup).toMatch(/^<dialog[^>]*aria-describedby="summary warning"/);
    expect(renderDialog({ open: true, onClose: vi.fn(), title: "記一筆" })).not.toContain("aria-describedby");
  });

  it("沒有標題時不畫標題列：內容自己帶標題與關閉按鈕，用 labelledBy 指定名稱", () => {
    const markup = renderDialog({ open: true, onClose: vi.fn(), labelledBy: "detail-title", bare: true }, createElement("h3", { id: "detail-title" }, "姬子"));

    expect(markup).toMatch(/^<dialog[^>]*aria-labelledby="detail-title"/);
    expect(markup).not.toContain("dialog-header");
    expect(markup).not.toContain('aria-label="關閉"');
    expect(textOf(markup)).toBe("姬子");
  });
});

describe("打開與關閉（showDialog）", () => {
  const fakeDialog = (open = false) => {
    const field = { focus: vi.fn() };
    const dialog = {
      open,
      showModal: vi.fn(() => {
        dialog.open = true;
      }),
      close: vi.fn(() => {
        dialog.open = false;
      }),
      querySelector: vi.fn((selector: string) => (selector === "[data-autofocus]" ? field : null)),
    };
    return { dialog, field };
  };

  it("用 showModal 打開（焦點鎖在裡面、背景不能點），再把焦點交給標了 data-autofocus 的欄位", () => {
    const { dialog, field } = fakeDialog();

    showDialog(dialog as unknown as HTMLDialogElement);

    expect(dialog.showModal).toHaveBeenCalledOnce();
    expect(field.focus).toHaveBeenCalledOnce();
  });

  it("已經開著時不再呼叫 showModal（會丟錯），焦點也不搶", () => {
    const { dialog, field } = fakeDialog(true);

    showDialog(dialog as unknown as HTMLDialogElement);

    expect(dialog.showModal).not.toHaveBeenCalled();
    expect(field.focus).not.toHaveBeenCalled();
  });

  it("回傳的函式會關掉視窗：收起、卸載或頁面被 Activity 藏起來時都要關，開著的 modal 會讓整份文件不能操作", () => {
    const { dialog } = fakeDialog();

    const cleanup = showDialog(dialog as unknown as HTMLDialogElement);
    cleanup();

    expect(dialog.close).toHaveBeenCalledOnce();
    expect(dialog.open).toBe(false);
  });
});

/** 假的 window 與 visualViewport 預設是 390×844 的手機 鍵盤還沒出來 */
function fakeWindow({ coarse = true, visualViewport = true } = {}) {
  const listeners = new Map<string, Set<() => void>>();
  const viewport = {
    height: 844,
    offsetTop: 0,
    scale: 1,
    addEventListener: vi.fn((name: string, listener: () => void) => void (listeners.get(name) ?? listeners.set(name, new Set()).get(name)!).add(listener)),
    removeEventListener: vi.fn((name: string, listener: () => void) => void listeners.get(name)?.delete(listener)),
  };
  const win = {
    innerHeight: 844,
    visualViewport: visualViewport ? viewport : undefined,
    matchMedia: vi.fn((query: string) => ({ matches: query === "(pointer: coarse)" && coarse })),
  };
  /** iOS 的鍵盤升起或捲動 只改 visualViewport */
  const move = (changes: Partial<typeof viewport>) => {
    Object.assign(viewport, changes);
    for (const name of ["resize", "scroll"]) for (const listener of listeners.get(name) ?? []) listener();
  };
  const listening = () => [...listeners.values()].reduce((total, set) => total + set.size, 0);
  return { win, move, listening };
}

/** 有 style 的假 dialog 記下寫進去的 CSS 變數 */
function styledDialog(field: { focus: () => void; dataset?: Record<string, string> } = { focus: vi.fn() }, win?: object) {
  const vars = new Map<string, string>();
  const dialog = {
    open: false,
    showModal: vi.fn(() => {
      dialog.open = true;
    }),
    close: vi.fn(() => {
      dialog.open = false;
    }),
    querySelector: vi.fn((selector: string) => (selector === "[data-autofocus]" ? field : null)),
    ownerDocument: { defaultView: win },
    style: { setProperty: vi.fn((name: string, value: string) => void vars.set(name, value)), removeProperty: vi.fn((name: string) => void vars.delete(name)) },
  };
  return { dialog, vars, field };
}

describe("鍵盤擋住底部的視窗（iOS 的 visualViewport）", () => {
  it.each([
    ["鍵盤還沒出來", { height: 844, offsetTop: 0, scale: 1 }, 844, { top: 0, bottom: 0 }],
    ["iPhone 的鍵盤升起 336px：視窗的下緣要抬到鍵盤上面", { height: 508, offsetTop: 0, scale: 1 }, 844, { top: 0, bottom: 336 }],
    ["Safari 把畫面往下捲了 120px 讓欄位露出來：上下都要跟著", { height: 508, offsetTop: 120, scale: 1 }, 844, { top: 120, bottom: 216 }],
    ["Android Chrome（resizes-content）：版面本身就縮小了，不用再抬", { height: 508, offsetTop: 0, scale: 1 }, 508, { top: 0, bottom: 0 }],
    ["兩指放大畫面時不跟著動：只是在看細節，視窗不要跳來跳去", { height: 422, offsetTop: 200, scale: 2 }, 844, { top: 0, bottom: 0 }],
  ])("%s", (_name, viewport, layoutHeight, expected) => {
    expect(keyboardInsets(viewport, layoutHeight)).toEqual(expected);
  });

  it("打開時開始跟著鍵盤：寫進 --dialog-top 與 --dialog-keyboard，鍵盤升起、畫面捲動時更新", () => {
    const { win, move } = fakeWindow();
    const { dialog, vars } = styledDialog(undefined, win);

    showDialog(dialog as unknown as HTMLDialogElement);
    expect(Object.fromEntries(vars)).toEqual({ "--dialog-top": "0px", "--dialog-keyboard": "0px" });

    move({ height: 508 });
    expect(Object.fromEntries(vars)).toEqual({ "--dialog-top": "0px", "--dialog-keyboard": "336px" });

    move({ offsetTop: 120 });
    expect(Object.fromEntries(vars)).toEqual({ "--dialog-top": "120px", "--dialog-keyboard": "216px" });
  });

  it("關掉時不再聽 visualViewport，也拿掉變數：下一次打開從頭量", () => {
    const { win, listening } = fakeWindow();
    const { dialog, vars } = styledDialog(undefined, win);

    const cleanup = showDialog(dialog as unknown as HTMLDialogElement);
    expect(listening()).toBeGreaterThan(0);
    cleanup();

    expect(listening()).toBe(0);
    expect(vars.size).toBe(0);
  });

  it("沒有 visualViewport 的瀏覽器照常打開，不寫變數", () => {
    const { win } = fakeWindow({ visualViewport: false });
    const { dialog, vars } = styledDialog(undefined, win);

    showDialog(dialog as unknown as HTMLDialogElement);

    expect(dialog.showModal).toHaveBeenCalledOnce();
    expect(vars.size).toBe(0);
  });
});

describe("一打開就聚焦搜尋框的視窗（data-autofocus=\"unless-touch\"）", () => {
  it("觸控裝置上不聚焦：鍵盤一出來就蓋掉半個視窗（捷運路網圖），要打字再點搜尋框", () => {
    const { win } = fakeWindow({ coarse: true });
    const { dialog, field } = styledDialog({ focus: vi.fn(), dataset: { autofocus: AUTOFOCUS_UNLESS_TOUCH["data-autofocus"] } }, win);

    showDialog(dialog as unknown as HTMLDialogElement);

    expect(dialog.showModal).toHaveBeenCalledOnce();
    expect(field.focus).not.toHaveBeenCalled();
  });

  it("有滑鼠的電腦照舊聚焦，打開就能打字", () => {
    const { win } = fakeWindow({ coarse: false });
    const { dialog, field } = styledDialog({ focus: vi.fn(), dataset: { autofocus: AUTOFOCUS_UNLESS_TOUCH["data-autofocus"] } }, win);

    showDialog(dialog as unknown as HTMLDialogElement);

    expect(field.focus).toHaveBeenCalledOnce();
  });

  it("一般的 data-autofocus（表單的第一個欄位）觸控裝置上照舊聚焦，鍵盤擋住的部分由 visualViewport 讓開", () => {
    const { win } = fakeWindow({ coarse: true });
    const { dialog, field } = styledDialog({ focus: vi.fn(), dataset: { autofocus: "" } }, win);

    showDialog(dialog as unknown as HTMLDialogElement);

    expect(field.focus).toHaveBeenCalledOnce();
  });
});

describe("按鈕＋彈出視窗（DialogButton、useDialog）", () => {
  it("按鈕不會送出表單，標明會打開對話框、目前關著並指向那個 dialog；內容點了才出現", () => {
    const markup = renderToStaticMarkup(createElement(DialogButton, { label: "臨時存款", title: "臨時存款", buttonClassName: "btn-secondary" } as DialogButtonProps, createElement("input", { name: "note" })));

    const button = markup.match(/<button[^>]*>/)![0];
    expect(button).toContain('type="button"');
    expect(button).toContain('aria-haspopup="dialog"');
    expect(button).toContain('aria-expanded="false"');
    expect(button).toContain('class="btn-secondary"');
    const controls = button.match(/aria-controls="([^"]+)"/)![1];
    expect(markup).toMatch(new RegExp(`<dialog[^>]*id="${controls}"`));
    expect(markup).not.toContain('name="note"');
  });

  it("內容是函式時，視窗關著就不呼叫（點了才算繪）", () => {
    const children = vi.fn(() => createElement("input", { name: "note" }));

    // 函式內容只能從 JSX 的 children 傳
    // createElement 的第三個參數型別只收 ReactNode 所以轉型
    renderToStaticMarkup(createElement(DialogButton, { label: "臨時存款", title: "臨時存款" } as DialogButtonProps, children as unknown as ReactNode));

    expect(children).not.toHaveBeenCalled();
  });

  it("useDialog：自己排版時，按鈕與 Dialog 各展開一組屬性，兩邊用同一個 id 對起來", () => {
    function Probe() {
      const dialog = useDialog();
      return createElement(
        "div",
        null,
        createElement("button", { ...dialog.triggerProps, className: "btn-secondary" }, "記一筆"),
        createElement(Dialog, { ...dialog.dialogProps, title: "記一筆" } as DialogProps, amountInput),
      );
    }

    const markup = renderToStaticMarkup(createElement(Probe));

    const button = markup.match(/<button[^>]*>/)![0];
    expect(button).toContain('type="button"');
    expect(button).toContain('aria-haspopup="dialog"');
    expect(button).toContain('aria-expanded="false"');
    const controls = button.match(/aria-controls="([^"]+)"/)![1];
    expect(markup).toMatch(new RegExp(`<dialog[^>]*id="${controls}"`));
    expect(markup).not.toContain('name="amount"');
  });

  it("打開視窗的按鈕在成功後跟著不見（例如填了帳單後換成已繳）：焦點交給最近的外框，不掉到 body", () => {
    let trigger: ReturnType<typeof useDialog>["triggerProps"] | undefined;
    function Probe() {
      trigger = useDialog().triggerProps;
      return null;
    }

    renderToStaticMarkup(createElement(Probe));

    expect(trigger!.ref).toBe(keepFocusInFrame);
  });
});

describe("視窗裡的表單成功後（useDialog 的 done）", () => {
  /** 算繪一次 拿到 useDialog 回傳的 done */
  function doneOf() {
    let done: ReturnType<typeof useDialog>["done"] | undefined;
    function Probe() {
      done = useDialog().done;
      return null;
    }
    renderToStaticMarkup(createElement(Probe));
    return done!;
  }

  it("關掉視窗，成功的訊息用提示視窗，不留在按鈕旁邊或頁面上", () => {
    doneOf()("已記錄：餐飲 $120");

    expect(toasts).toEqual([{ tone: "success", title: "已記錄：餐飲 $120" }]);
  });

  it("沒有訊息：只關掉視窗，不跳提示", () => {
    doneOf()();

    expect(toasts).toEqual([]);
  });
});

describe("視窗裡的表單（useDialogForm）", () => {
  it("給 <form> 的是 onSubmit 與 ref，不是 action：React 的 <form action> 送完一定清空欄位，失敗時打的字會不見", () => {
    function Probe() {
      const form = useDialogForm(vi.fn(), vi.fn());
      return createElement("form", { ...form.formProps, className: "stack" }, createElement("input", { name: "amount" }));
    }

    const markup = renderToStaticMarkup(createElement(Probe));

    expect(markup).toBe('<form class="stack"><input name="amount"/></form>');
  });
});

describe("視窗裡的表單送出後（dialogFormAction）", () => {
  type LinkState = FormState & { accountId?: number; roles?: string[] };
  /** 回傳固定結果的 Server Action 替身 */
  const returning = <S extends FormState>(result: S) => vi.fn<(previous: S, formData: FormData) => Promise<S>>(async () => result);

  it("失敗：不呼叫 onDone（視窗留著、保留打的字），結果原樣交給表單顯示錯誤", async () => {
    const onDone = vi.fn();
    const action = returning<FormState>({ error: "金額要是 1 到 1 億的整數" });

    const result = await dialogFormAction(action, onDone)({}, new FormData());

    expect(result).toEqual({ error: "金額要是 1 到 1 億的整數" });
    expect(onDone).not.toHaveBeenCalled();
  });

  it("成功：帶著訊息呼叫 onDone（關掉視窗、訊息交給提示視窗）", async () => {
    const onDone = vi.fn();
    const formData = new FormData();
    const action = returning<FormState>({ message: "已記錄 $3,000" });

    const result = await dialogFormAction(action, onDone)({ error: "上一次的錯誤" }, formData);

    expect(action).toHaveBeenCalledWith({ error: "上一次的錯誤" }, formData);
    expect(result).toEqual({ message: "已記錄 $3,000" });
    expect(onDone).toHaveBeenCalledExactlyOnceWith("已記錄 $3,000", { message: "已記錄 $3,000" });
  });

  it("成功但沒有訊息：照樣關掉視窗", async () => {
    const onDone = vi.fn();

    await dialogFormAction(returning<FormState>({}), onDone)({}, new FormData());

    expect(onDone).toHaveBeenCalledWith(undefined, {});
  });

  it("有下一步的表單（例如還要選伺服器）：isDone 說還沒完成就不呼叫 onDone，視窗留著", async () => {
    const onDone = vi.fn();
    const isDone = (result: LinkState) => !result.error && !result.roles;

    const result = await dialogFormAction(returning<LinkState>({ roles: ["900000001", "800000002"] }), onDone, isDone)({}, new FormData());

    expect(result).toEqual({ roles: ["900000001", "800000002"] });
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe("關掉視窗後焦點放哪裡（returnFocusTarget）", () => {
  const element = (isConnected: boolean) => ({ isConnected });

  it("焦點掉了：回到打開視窗的按鈕", () => {
    const trigger = element(true);

    expect(returnFocusTarget(true, trigger, element(true))).toBe(trigger);
  });

  it("按鈕已經不見了（例如記滿後「記一筆」消失）：改放到備援的位置（打開時按鈕所在的外框），不掉到 body", () => {
    const fallback = element(true);

    expect(returnFocusTarget(true, element(false), fallback)).toBe(fallback);
    expect(returnFocusTarget(true, null, fallback)).toBe(fallback);
  });

  it("按鈕與備援都不在：不移動", () => {
    expect(returnFocusTarget(true, element(false), element(false))).toBeNull();
    expect(returnFocusTarget(true, null, null)).toBeNull();
  });

  it("焦點已經被別的地方接走（例如瀏覽器已經還給按鈕）：不搶回來", () => {
    expect(returnFocusTarget(false, element(true), element(true))).toBeNull();
  });
});

describe("點背景關閉（isBackdropClick）", () => {
  const dialog = {} as EventTarget;
  const inside = {} as EventTarget;

  it("按下與放開都在 dialog 本身（卡片外的背景）才算", () => {
    expect(isBackdropClick(dialog, dialog, dialog)).toBe(true);
  });

  it("在卡片裡按下、拖到背景放開（例如選取文字）不算，反過來也不算", () => {
    expect(isBackdropClick(inside, dialog, dialog)).toBe(false);
    expect(isBackdropClick(dialog, inside, dialog)).toBe(false);
    expect(isBackdropClick(null, dialog, dialog)).toBe(false);
  });
});

describe("開視窗時背後的頁面（globals.css）", () => {
  const css = readStylesheet();
  const rule = (selector: string) => new RegExp(`^\\s*${escapeRegExp(selector)} \\{([^}]*)\\}`, "m").exec(css)?.[1] ?? "";

  it("html 一律保留捲軸的位置：沒有捲軸的頁面打開視窗時，整頁不會左移捲軸的寬度", () => {
    expect(rule("html")).toMatch(/scrollbar-gutter:\s*stable/);
  });

  it("視窗開著時只鎖住背後的捲動，不再臨時加上捲軸的位置", () => {
    const open = rule("html:has(.dialog[open])");

    expect(open).toMatch(/overflow:\s*hidden/);
    expect(open).not.toContain("scrollbar-gutter");
  });
});

describe("滿版的大面板（globals.css 的 .dialog-full）", () => {
  // 先拿掉註解 規則前面的註解不能算進選擇器
  const css = readStylesheet().replace(/\/\*[\s\S]*?\*\//g, "");
  /** 每條 .dialog-full 規則的內容與所在的最內層 @media 沒有就是 null */
  const fullRules = () => {
    const found: { media: string | null; body: string }[] = [];
    const stack: (string | null)[] = [];
    for (const token of css.matchAll(/([^{};]+)\{|\}/g)) {
      if (token[0] === "}") {
        stack.pop();
        continue;
      }
      const head = token[1].trim();
      stack.push(head.startsWith("@media") ? head : null);
      if (head === ".dialog-full") found.push({ media: stack.findLast((m) => m !== null) ?? null, body: css.slice(token.index + token[0].length, css.indexOf("}", token.index)) });
    }
    return found;
  };

  it("手機：整個螢幕（高度跟著網址列伸縮，iOS 的鍵盤出來時扣掉被蓋住的部分），不留圓角與邊框", () => {
    const mobile = fullRules().find((r) => r.media === null)!.body;

    expect(mobile).toMatch(/(?:^|[;\s])height:\s*calc\(100dvh - var\(--dialog-top, 0px\) - var\(--dialog-keyboard, 0px\)\);/);
    expect(mobile).toMatch(/max-height:\s*none/);
    expect(mobile).toMatch(/border-radius:\s*0/);
    expect(mobile).toMatch(/border-width:\s*0/);
  });

  it("寬螢幕：四周只留 1rem（手機橫放時至少讓開瀏海的 safe area），寬高不設上限（不像 sm～lg 是置中的固定寬度卡片）", () => {
    const wide = fullRules().find((r) => r.media === "@media (min-width: 40rem)")!.body;
    const sides = ["top", "right", "bottom", "left"].map((side) => `max\\(1rem, env\\(safe-area-inset-${side}\\)\\)`).join(" ");

    expect(wide).toMatch(new RegExp(`inset:\\s*${sides};`));
    expect(wide).toMatch(/width:\s*auto/);
    expect(wide).toMatch(/height:\s*auto/);
    expect(wide).toMatch(/max-width:\s*none/);
    expect(wide).toMatch(/max-height:\s*none/);
  });
});

describe("視窗的文字不帶外面的樣式", () => {
  // 發生過的 天氣卡片的白字加了深色陰影 設定視窗開在裡面 每個字都帶著黑色光暈 看起來加粗又糊
  it("文字陰影一律拿掉：從疊在場景圖上、有陰影的地方打開也一樣", () => {
    const base = stylesheetRules().filter(({ selectors }) => selectors.includes(".dialog"));

    expect(base.map(({ body }) => declarationOf(body, "text-shadow"))).toContain("none");
  });
});

