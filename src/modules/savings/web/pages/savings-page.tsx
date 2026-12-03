import { requireModule } from "@/core/auth";
import type { ModuleInfo } from "@/core/module";
import { remainingSteps } from "../../lib/setup";
import { cachedAccounts, cachedCategories, cachedRecurring } from "../../service/cached";
import { OVERVIEW_CHARTS, OVERVIEW_COLUMNS, OVERVIEW_TODO } from "../components/dashboard/layout";
import {
  AccountsSkeleton,
  CategorySkeleton,
  ChecklistSkeleton,
  HeroSkeleton,
  KeyFiguresSkeleton,
  OverviewSkeleton,
  QuickActionsSkeleton,
  TrendSkeleton,
} from "../components/dashboard/skeletons";
import { OverviewPrefsSync } from "../components/overview/overview-prefs-sync";
import {
  AccountsSection,
  AssetTrendSection,
  BannerMonth,
  CategorySpendSection,
  ChecklistSection,
  HeroSection,
  KeyFiguresSection,
  QuickActionsSection,
  TrendSection,
} from "../components/overview/sections";
import { SetupChecklist } from "../components/overview/setup-checklist";
import { SavingsPageFrame, StreamSection } from "../components/page-frame";
import { setupView } from "../overview-view";

/**
 * 只看現在 月份切換在紀錄頁 總資產與常用動作在橫幅裡
 * web 層不能 import 模組根目錄 所以 info 由 src/app 傳進來
 */
export function SavingsPage({ info }: { info: ModuleInfo }) {
  return (
    <SavingsPageFrame
      info={info}
      current="overview"
      eyebrow={
        <StreamSection fallback={null}>
          <BannerMonth />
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
 * 站長同意的樣稿 開始設定 一排重點數字 這個月要做的事與帳戶 再來是三張圖
 * 寬螢幕待辦在右欄 圖表在左欄 還沒有帳戶時只有開始設定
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
      <StreamSection fallback={<KeyFiguresSkeleton />}>
        <KeyFiguresSection />
      </StreamSection>
      <div className={OVERVIEW_COLUMNS}>
        {/* 站長選的 手機上待辦在圖表前面 文件順序也是報讀器與 Tab 的順序 寬螢幕由 grid 放回右欄 */}
        <div className={OVERVIEW_TODO}>
          <StreamSection fallback={<ChecklistSkeleton />}>
            <ChecklistSection />
          </StreamSection>
          <StreamSection fallback={<AccountsSkeleton />}>
            <AccountsSection />
          </StreamSection>
        </div>
        <div className={OVERVIEW_CHARTS}>
          <StreamSection fallback={<TrendSkeleton label="載入資產走勢…" />}>
            <AssetTrendSection />
          </StreamSection>
          <StreamSection fallback={<CategorySkeleton />}>
            <CategorySpendSection />
          </StreamSection>
          {/* 樣稿沒有 但點一個月到紀錄頁只有這裡有 留在圖表最下面 */}
          <StreamSection fallback={<TrendSkeleton />}>
            <TrendSection />
          </StreamSection>
        </div>
      </div>
    </>
  );
}
