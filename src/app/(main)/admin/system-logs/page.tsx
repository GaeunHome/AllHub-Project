import { SystemLogPage } from "@/core/admin/system-log-page";
import type { SearchParams } from "@/core/module";
import { modules } from "@/modules";

export default function Page({ searchParams }: { searchParams: SearchParams }) {
  return <SystemLogPage modules={modules} searchParams={searchParams} />;
}
