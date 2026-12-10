import { koreanInfo } from "@/modules/korean/info";
import { KoreanWordsPage } from "@/modules/korean/web/pages/words-page";

export default function Page({ searchParams }: PageProps<"/korean/words">) {
  return <KoreanWordsPage info={koreanInfo} searchParams={searchParams} />;
}
