import { koreanInfo } from "@/modules/korean/info";
import { KoreanReviewPage } from "@/modules/korean/web/pages/review-page";

export default function Page({ searchParams }: PageProps<"/korean/review">) {
  return <KoreanReviewPage info={koreanInfo} searchParams={searchParams} />;
}
