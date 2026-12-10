import { koreanInfo } from "@/modules/korean/info";
import { KoreanGrammarReviewPage } from "@/modules/korean/web/pages/grammar-review-page";

export default function Page() {
  return <KoreanGrammarReviewPage info={koreanInfo} />;
}
