import { koreanInfo } from "@/modules/korean/info";
import { KoreanWritingPage } from "@/modules/korean/web/pages/writing-page";

export default function Page() {
  return <KoreanWritingPage info={koreanInfo} />;
}
