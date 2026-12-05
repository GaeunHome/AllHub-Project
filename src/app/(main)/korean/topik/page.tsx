import { koreanInfo } from "@/modules/korean/info";
import { KoreanTopikPage } from "@/modules/korean/web/pages/topik-page";

export default function Page() {
  return <KoreanTopikPage info={koreanInfo} />;
}
