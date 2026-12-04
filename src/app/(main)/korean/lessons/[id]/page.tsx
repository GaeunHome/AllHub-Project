import { koreanInfo } from "@/modules/korean/info";
import { KoreanLessonPage } from "@/modules/korean/web/pages/lesson-page";

export default function Page({ params }: PageProps<"/korean/lessons/[id]">) {
  return <KoreanLessonPage info={koreanInfo} params={params} />;
}
