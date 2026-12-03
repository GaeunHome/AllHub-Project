SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
DROP TABLE "savings_dividend_notices";
--> statement-breakpoint
-- 除權息提醒在 v1.4.0 拿掉了 上面刪掉那一版起沒人讀寫的寄送紀錄
-- 排程與服務也一起拿掉了 系統狀態表裡剩下的列沒人更新也不顯示
DELETE FROM "core_cron_status" WHERE "task" = 'savings:dividends';
--> statement-breakpoint
DELETE FROM "core_service_status" WHERE "service" = 'savings:dividends';
