import { koreanInfo } from "@/modules/korean/info";
import { KoreanWritingMockPage } from "@/modules/korean/web/pages/writing-mock-page";

export default function Page({ searchParams }: PageProps<"/korean/writing/mock">) {
  return <KoreanWritingMockPage info={koreanInfo} searchParams={searchParams} />;
}
