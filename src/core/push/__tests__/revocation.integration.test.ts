import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { generateVAPIDKeys } from "web-push";
import { fakeFetch } from "@/dev/fake-fetch";
import { insertTestUsers, setupTestDb } from "@/dev/test-db";
import { corePushSubscriptions } from "../../db/schema";

// 站長的決定 停用帳號時收回他所有手機的推播訂閱 恢復後要在手機上重新開啟
// 停用前用外洩的 cookie 登記的手機 恢復後才不會繼續收到通知

const VAPID = generateVAPIDKeys();
const P256DH = "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM";
const AUTH = "tBHItJI5svbpez7KI4CCXg";
const LEAKED = "https://fcm.googleapis.com/fcm/send/leaked-session";

vi.stubEnv("VAPID_PUBLIC_KEY", VAPID.publicKey);
vi.stubEnv("VAPID_PRIVATE_KEY", VAPID.privateKey);
vi.stubEnv("PUBLIC_BASE_URL", "https://allhub.example");
const { notify } = await import("../../notify");
const { setUserDisabled } = await import("../../admin/service");
const { saveSubscription } = await import("../service");

const getDb = setupTestDb();
let owner: string;
let member: string;
beforeEach(async () => {
  [owner, member] = await insertTestUsers(getDb());
});

const subscriptionsOf = (userId: string) => getDb().select().from(corePushSubscriptions).where(eq(corePushSubscriptions.userId, userId));

describe("站長停用帳號：收回這個帳號所有手機的推播訂閱", () => {
  it("停用再恢復：停用前登記的手機收不到恢復後的通知，訂閱已經刪掉", async () => {
    await saveSubscription(member, { endpoint: LEAKED, p256dh: P256DH, auth: AUTH });

    await setUserDisabled(owner, member, true);
    await setUserDisabled(owner, member, false);
    const fake = fakeFetch(() => new Response(null, { status: 201 }));
    vi.stubGlobal("fetch", fake.impl);
    await notify({ recipients: [member], module: "reminders", kind: "due", title: "提醒" });

    expect(fake.urls).toEqual([]);
    expect(await subscriptionsOf(member)).toEqual([]);
  });

  it("恢復後在手機上重新開啟：照常收到", async () => {
    await saveSubscription(member, { endpoint: LEAKED, p256dh: P256DH, auth: AUTH });
    await setUserDisabled(owner, member, true);
    await setUserDisabled(owner, member, false);

    await saveSubscription(member, { endpoint: "https://fcm.googleapis.com/fcm/send/again", p256dh: P256DH, auth: AUTH });
    const fake = fakeFetch(() => new Response(null, { status: 201 }));
    vi.stubGlobal("fetch", fake.impl);
    await notify({ recipients: [member], module: "reminders", kind: "due", title: "提醒" });

    expect(fake.urls).toEqual(["https://fcm.googleapis.com/fcm/send/again"]);
  });

  it("只收回被停用的人的：站長自己的手機不動", async () => {
    await saveSubscription(owner, { endpoint: "https://fcm.googleapis.com/fcm/send/owner", p256dh: P256DH, auth: AUTH });
    await saveSubscription(member, { endpoint: LEAKED, p256dh: P256DH, auth: AUTH });

    await setUserDisabled(owner, member, true);

    expect((await subscriptionsOf(owner)).map((row) => row.endpoint)).toEqual(["https://fcm.googleapis.com/fcm/send/owner"]);
  });
});
