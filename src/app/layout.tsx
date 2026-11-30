import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Rajdhani } from "next/font/google";
import { NO_INDEX } from "@/core/robots";
import { THEME_COLORS, THEME_INIT_SCRIPT } from "@/core/ui/theme";
import { ThemeSync } from "@/core/ui/theme-sync";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

// 只用在管理頁 股票代號與幾個輸入框 每一頁預載會跟必要的樣式搶頻寬
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  preload: false,
});

// 星穹鐵道頁數字的字型 放在分頁裡會多一個樣式檔 首頁預先讀取那頁時瀏覽器會警告沒用到
// 所以放在這裡而且不預載 用到才下載
const gameFont = Rajdhani({ variable: "--font-rajdhani", subsets: ["latin"], weight: ["500", "600", "700"], display: "swap", preload: false });

export const metadata: Metadata = {
  title: "AllHub Project",
  description: "個人整合系統",
  robots: NO_INDEX,
  // 要放在沒登入也讀得到的 public/icons iPhone 加到主畫面時才讀得到
  icons: { apple: "/icons/app/apple-touch.png" },
  appleWebApp: { capable: true, title: "AllHub", statusBarStyle: "default" },
};

// 手機的網址列跟著頁面背景換色 深色模式時才不會頂著一條亮色
// 站內選了外觀時由 THEME_INIT_SCRIPT 與 ThemeSync 蓋過這兩個
export const viewport: Viewport = {
  // Android Chrome 的鍵盤出來時版面跟著縮小 從底部升起的視窗才在鍵盤上面 iOS 由 dialog.tsx 處理
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_COLORS.light },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLORS.dark },
  ],
  // iOS 的 env(safe-area-inset-*) 要有這個才不是 0 橫放時才讓得開瀏海
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // head 的腳本在 React 接手前就設好 data-theme 跟伺服器算繪的不同是預期的
    <html lang="zh-Hant" className={`${geistSans.variable} ${geistMono.variable} ${gameFont.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* 同步執行 第一次繪製前就套用主題 深色模式才不會先閃一下淺色 */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">
        <ThemeSync />
        {children}
      </body>
    </html>
  );
}
