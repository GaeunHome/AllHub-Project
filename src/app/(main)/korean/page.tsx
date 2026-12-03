import { koreanInfo } from "@/modules/korean/info";
import { KoreanPage } from "@/modules/korean/web/pages/korean-page";

export default function Page() {
  return <KoreanPage info={koreanInfo} />;
}
