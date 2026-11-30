import { createElement, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { declarationOf, stylesheetRules } from "@/dev/stylesheet";

vi.mock("../../auth", () => ({ requireSession: vi.fn(() => new Promise(() => {})), usableModules: vi.fn(() => new Promise(() => {})) }));
vi.mock("../../auth/actions", () => ({ logout: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const { AppShell } = await import("../app-shell");
const { ToastProvider } = await import("../toast");
const { NotificationCenter } = await import("../../notifications/center");
const { ServiceWorkerRegistration } = await import("../../notifications/service-worker");

type ShellProps = Parameters<typeof AppShell>[0];
const props: Omit<ShellProps, "children"> = { modules: [] };
// lint 規定 children 用第三個參數傳
// 型別上 children 卻是必填 所以 props 斷言成完整的型別
const renderShell = () => renderToStaticMarkup(createElement(AppShell, props as ShellProps, createElement("p", null, "頁面內容")));

const classesOf = (markup: string, pattern: RegExp) => markup.match(pattern)?.[1].split(/\s+/) ?? [];
/** 決定左右邊線的 class 置中 寬度 最大寬度與含斷點的左右內距 */
const frameOf = (classes: string[]) => classes.filter((c) => /^(?:mx-auto|w-full|max-w-|shell-frame$|(?:\w+:)?p[xlr]-)/.test(c)).sort();

describe("版面外框（AppShell）", () => {
  it("導覽列與內容用同一個外框，左右邊線對齊", () => {
    const markup = renderShell();
    const header = classesOf(markup, /<header class="app-header"><div class="([^"]*)"/);
    const main = classesOf(markup, /<main class="([^"]*)"/);

    expect(frameOf(header)).not.toEqual([]);
    expect(frameOf(header)).toEqual(frameOf(main));
  });

  it("幾乎滿版：最大寬度至少 100rem（1600px），超寬螢幕才置中；不再是置中的 max-w-5xl", () => {
    const markup = renderShell();
    const main = classesOf(markup, /<main class="([^"]*)"/);
    const maxWidth = main.find((c) => c.startsWith("max-w-")) ?? "";

    expect(markup).not.toContain("max-w-5xl");
    expect(main).toContain("mx-auto");
    expect(Number(maxWidth.match(/^max-w-\[(\d+(?:\.\d+)?)rem\]$/)?.[1] ?? 0)).toBeGreaterThanOrEqual(100);
  });

  it("左右內距：手機 16px、平板 24px、寬螢幕 32px；手機橫放時瀏海那一邊至少讓開 safe area，導覽列與內容不會被蓋住", () => {
    const main = classesOf(renderShell(), /<main class="([^"]*)"/);
    const frame = stylesheetRules().filter((rule) => rule.selectors.includes(".shell-frame"));
    const gutter = (at?: string) => frame.find((rule) => (at ? rule.at.includes(at) : rule.at.every((outer) => outer.startsWith("@layer"))))?.body ?? "";

    expect(main).toContain("shell-frame");
    expect(declarationOf(gutter(), "padding-left")).toBe("max(var(--shell-gutter), env(safe-area-inset-left))");
    expect(declarationOf(gutter(), "padding-right")).toBe("max(var(--shell-gutter), env(safe-area-inset-right))");
    expect([gutter(), gutter("@media (min-width: 40rem)"), gutter("@media (min-width: 64rem)")].map((body) => declarationOf(body, "--shell-gutter"))).toEqual(["1rem", "1.5rem", "2rem"]);
  });
});

describe("提示視窗與焦點（AppShell）", () => {
  /** 元素樹裡依出現順序列出的元素類型 */
  function typesIn(node: ReactNode, found: unknown[] = []): unknown[] {
    if (Array.isArray(node)) node.forEach((child) => typesIn(child, found));
    else if (isValidElement<{ children?: ReactNode }>(node)) {
      found.push(node.type);
      typesIn(node.props.children, found);
    }
    return found;
  }

  it("ToastProvider 包在版面的外框上、頁面外面：換頁或 Activity 藏起頁面時提示還在", () => {
    const tree = AppShell({ modules: [], children: createElement("p", null, "頁面內容") });

    expect(typesIn(tree)).toContain(ToastProvider);
  });

  it("main 是焦點的外框：按鈕或那一列不見、附近又沒有外框時，焦點至少落在這裡，不掉到 body", () => {
    const main = renderShell().match(/<main[^>]*>/)![0];

    expect(main).toContain("data-focus-frame");
    expect(main).toContain('tabindex="-1"');
  });
});

describe("通知中心認得的來源（AppShell）", () => {
  function centerModules(node: ReactNode): { id: string; name: string }[] | undefined {
    if (Array.isArray(node)) return node.map(centerModules).find(Boolean);
    if (!isValidElement<{ children?: ReactNode; modules?: { id: string; name: string }[] }>(node)) return undefined;
    if (node.type === NotificationCenter) return node.props.modules;
    return centerModules(node.props.children);
  }

  it("模組清單之外還有 core 的系統狀態：鈴鐺與提示卡片寫得出排程通知來自哪裡，導覽列不多一個入口", () => {
    const tree = AppShell({ modules: [{ id: "twitch", name: "Twitch", href: "/twitch", description: "", icon: "/icons/brands/twitch.svg" }], children: null });

    expect(centerModules(tree)?.map(({ id, name }) => [id, name])).toEqual([
      ["twitch", "Twitch"],
      ["system", "系統狀態"],
    ]);
    expect(renderToStaticMarkup(tree)).not.toContain("系統狀態");
  });
});

describe("離線頁（AppShell）", () => {
  function contains(node: ReactNode, type: unknown): boolean {
    if (Array.isArray(node)) return node.some((child) => contains(child, type));
    if (!isValidElement<{ children?: ReactNode }>(node)) return false;
    return node.type === type || contains(node.props.children, type);
  }

  it("登入後的每一頁都註冊 Service Worker（不只開啟手機通知時）：加到主畫面後沒網路才看得到離線頁", () => {
    const tree = AppShell({ modules: [], children: createElement("p", null, "頁面內容") });

    expect(contains(tree, ServiceWorkerRegistration)).toBe(true);
  });
});
