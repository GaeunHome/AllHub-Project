import { koreanInfo } from "@/modules/korean/info";
import { KoreanWritingPracticePage } from "@/modules/korean/web/pages/writing-practice-page";

export default function Page({ params, searchParams }: PageProps<"/korean/writing/practice/[type]">) {
  return <KoreanWritingPracticePage info={koreanInfo} params={params} searchParams={searchParams} />;
}
