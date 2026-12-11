import { requireModule } from "@/core/auth";
import type { ModuleInfo } from "@/core/module";
import { remainingSteps } from "../../lib/setup";
import { cachedAccounts, cachedCategories, cachedRecurring } from "../../service/cached";
import { OVERVIEW_CHARTS, OVERVIEW_COLUMNS, OVERVIEW_HOLDINGS, OVERVIEW_TODO } from "../components/dashboard/layout";
import {
  AccountsSkeleton,
  CategorySkeleton,
  ChecklistSkeleton,
  HeroSkeleton,
  HoldingsSkeleton,
  OverviewSkeleton,
  QuickActionsSkeleton,
  TrendSkeleton,
} from "../components/dashboard/skeletons";
import { OverviewPrefsSync } from "../components/overview/overview-prefs-sync";
import {
  AccountsSection,
  AssetTrendSection,
  ChecklistSection,
  HeroSection,
  HoldingsSection,
  MonthFlowSection,
  QuickActionsSection,
  TitleMonth,
  TrendSection,
} from "../components/overview/sections";
import { SetupChecklist } from "../components/overview/setup-checklist";
import { SavingsPageFrame, StreamSection } from "../components/page-frame";
import { setupView } from "../overview-view";

/**
 * 只看現在 月份切換在紀錄頁 常用動作在標題列 總資產在報價列
 * web 層不能 import 模組根目錄 所以 info 由 src/app 傳進來
 */
export function SavingsPage({ info }: { info: ModuleInfo }) {
  return (
    <SavingsPageFrame
      info={info}
      current="overview"
      eyebrow={
        <StreamSection fallback={null}>
          <TitleMonth />
        </StreamSection>
      }
      hero={
        <StreamSection fallback={<HeroSkeleton />}>
          <HeroSection />
        </StreamSection>
      }
      actions={
        <StreamSection fallback={<QuickActionsSkeleton />}>
          <QuickActionsSection />
        </StreamSection>
      }
    >
      <StreamSection fallback={<OverviewSkeleton />}>
        <SavingsOverview />
      </StreamSection>
    </SavingsPageFrame>
  );
}

/**
 * 站長通過的樣稿 開始設定 下面三欄 要做的事與帳戶 持股 走勢與收支
 * 文件順序是手機的順序 寬螢幕由各欄自己排回位置 還沒有帳戶時只有開始設定
 */
export async function SavingsOverview() {
  const user = await requireModule("savings");
  const [accounts, categories, rules] = await Promise.all([cachedAccounts(user.id), cachedCategories(user.id), cachedRecurring(user.id)]);
  const setup = setupView(accounts, rules, categories);
  const pending = remainingSteps(setup.status, []);

  // 按了開始使用後那一行會不見 焦點交給頁面的外框
  if (setup.required) return <SetupChecklist view={setup} />;

  return (
    <>
      <OverviewPrefsSync pending={pending} />
      {pending.length > 0 && <SetupChecklist view={setup} />}
      <div className={OVERVIEW_COLUMNS}>
        {/* 站長選的 手機上待辦在圖表前面 文件順序也是報讀器與 Tab 的順序 */}
        <div className={OVERVIEW_TODO}>
          <StreamSection fallback={<ChecklistSkeleton />}>
            <ChecklistSection />
          </StreamSection>
          <StreamSection fallback={<AccountsSkeleton />}>
            <AccountsSection />
          </StreamSection>
        </div>
        <div className={OVERVIEW_HOLDINGS}>
          <StreamSection fallback={<HoldingsSkeleton />}>
            <HoldingsSection />
          </StreamSection>
          {/* 點一個月到紀錄頁只有這裡有 放在持股下面 三欄才一樣高 */}
          <StreamSection fallback={<TrendSkeleton />}>
            <TrendSection />
          </StreamSection>
        </div>
        <div className={OVERVIEW_CHARTS}>
          <StreamSection fallback={<TrendSkeleton label="載入資產走勢…" />}>
            <AssetTrendSection />
          </StreamSection>
          <StreamSection fallback={<CategorySkeleton label="載入本月收支…" />}>
            <MonthFlowSection />
          </StreamSection>
        </div>
      </div>
    </>
  );
}
