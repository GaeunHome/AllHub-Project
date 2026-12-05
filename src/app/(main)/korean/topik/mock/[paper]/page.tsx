import { koreanInfo } from "@/modules/korean/info";
import { KoreanTopikMockPage } from "@/modules/korean/web/pages/topik-mock-page";

export default function Page({ params, searchParams }: PageProps<"/korean/topik/mock/[paper]">) {
  return <KoreanTopikMockPage info={koreanInfo} params={params} searchParams={searchParams} />;
}
