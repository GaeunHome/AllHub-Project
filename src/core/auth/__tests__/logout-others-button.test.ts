import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { textOf } from "@/dev/test-helpers";

vi.mock("../actions", () => ({ logoutOtherDevicesAction: vi.fn() }));

// 視窗關著時不算繪內容 直接畫視窗裡的表單
const { LogoutOthersForm } = await import("../logout-others-button");

const render = () => renderToStaticMarkup(createElement(LogoutOthersForm, { username: "alice", onDone: vi.fn(), onCancel: vi.fn() }));

describe("登出其他裝置的視窗", () => {
  it("要再輸入目前的密碼（照刪除帳號的做法）；帳號給密碼管理工具", () => {
    const markup = render();

    expect(markup).toMatch(/<input[^>]*type="password"[^>]*name="password"|<input[^>]*name="password"[^>]*type="password"/);
    expect(markup).toMatch(/autocomplete="current-password"/i);
    expect(markup).toMatch(/<input[^>]*autocomplete="username"[^>]*value="alice"|<input[^>]*value="alice"[^>]*autocomplete="username"/i);
    expect(markup).toContain('aria-label="顯示密碼"');
  });

  it("說明這台保持登入、其他裝置都要重新登入；這支手機的推播訂閱跟著送出，其他手機的才會刪", () => {
    const markup = render();

    expect(textOf(markup)).toContain("這台裝置保持登入");
    expect(textOf(markup)).toContain("重新登入");
    expect(markup).toMatch(/<input[^>]*type="hidden"[^>]*name="pushEndpoint"|<input[^>]*name="pushEndpoint"[^>]*type="hidden"/);
  });
});
