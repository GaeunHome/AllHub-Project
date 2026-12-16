import { zzzInfo } from "@/modules/zzz/info";
import { ZzzSignalsPage } from "@/modules/zzz/web/pages/signals-page";

export default function Page({ searchParams }: PageProps<"/zzz/signals">) {
  return <ZzzSignalsPage info={zzzInfo} searchParams={searchParams} />;
}
