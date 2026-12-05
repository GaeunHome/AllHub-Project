import { koreanInfo } from "@/modules/korean/info";
import { KoreanTopikPracticePage } from "@/modules/korean/web/pages/topik-practice-page";

export default function Page({ params }: PageProps<"/korean/topik/practice/[type]">) {
  return <KoreanTopikPracticePage info={koreanInfo} params={params} />;
}
