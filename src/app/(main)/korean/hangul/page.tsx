import { koreanInfo } from "@/modules/korean/info";
import { KoreanHangulPage } from "@/modules/korean/web/pages/hangul-page";

export default function Page({ searchParams }: PageProps<"/korean/hangul">) {
  return <KoreanHangulPage info={koreanInfo} searchParams={searchParams} />;
}
