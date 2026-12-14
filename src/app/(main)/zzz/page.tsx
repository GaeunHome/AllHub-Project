import { zzzInfo } from "@/modules/zzz/info";
import { ZzzPage } from "@/modules/zzz/web/pages/zzz-page";

export default function Page({ searchParams }: PageProps<"/zzz">) {
  return <ZzzPage info={zzzInfo} searchParams={searchParams} />;
}
