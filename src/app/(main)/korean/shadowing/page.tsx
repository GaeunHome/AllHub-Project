import { koreanInfo } from "@/modules/korean/info";
import { KoreanShadowingPage } from "@/modules/korean/web/pages/shadowing-page";

export default function Page({ searchParams }: PageProps<"/korean/shadowing">) {
  return <KoreanShadowingPage info={koreanInfo} searchParams={searchParams} />;
}
