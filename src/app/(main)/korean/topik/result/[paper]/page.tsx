import { koreanInfo } from "@/modules/korean/info";
import { KoreanTopikResultPage } from "@/modules/korean/web/pages/topik-result-page";

export default function Page({ params }: PageProps<"/korean/topik/result/[paper]">) {
  return <KoreanTopikResultPage info={koreanInfo} params={params} />;
}
