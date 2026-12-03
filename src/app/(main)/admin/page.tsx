import { AdminPage } from "@/core/admin/admin-page";
import type { SearchParams } from "@/core/module";
import { modules } from "@/modules";
import { cronTasks } from "@/modules/cron";

export default function Page({ searchParams }: { searchParams: SearchParams }) {
  return (
    <AdminPage
      modules={modules}
      tasks={Object.keys(cronTasks)}
      cronLabels={Object.fromEntries(modules.flatMap((module) => (module.crons ?? []).map(({ id, label }) => [id, label])))}
      searchParams={searchParams}
    />
  );
}
