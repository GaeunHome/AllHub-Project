import { HomePage } from "@/core/ui/home-page";
import { modules } from "@/modules";
import { koreanInfo } from "@/modules/korean/info";
import { KoreanHomeCard } from "@/modules/korean/web/pages/home-card";
import { remindersInfo } from "@/modules/reminders/info";
import { RemindersHomeCard } from "@/modules/reminders/web/pages/home-card";
import { RemindersNotices } from "@/modules/reminders/web/pages/home-notices";
import { savingsInfo } from "@/modules/savings/info";
import { SavingsHomeCard } from "@/modules/savings/web/pages/home-card";
import { SavingsNotices } from "@/modules/savings/web/pages/home-notices";
import { starrailInfo } from "@/modules/starrail/info";
import { travelInfo } from "@/modules/travel/info";
import { TravelHomeCard, travelCardShown } from "@/modules/travel/web/pages/home-card";
import { StarrailHomeCard } from "@/modules/starrail/web/pages/home-card";
import { StarrailNotices } from "@/modules/starrail/web/pages/home-notices";
import { twitchInfo } from "@/modules/twitch/info";
import { TwitchHomeCard } from "@/modules/twitch/web/pages/home-card";
import { youtubeInfo } from "@/modules/youtube/info";
import { weatherInfo } from "@/modules/weather/info";
import { WeatherHomeCard } from "@/modules/weather/web/pages/home-card";
import { YoutubeHomeCard } from "@/modules/youtube/web/pages/home-card";
import { zzzInfo } from "@/modules/zzz/info";
import { ZzzHomeCard } from "@/modules/zzz/web/pages/home-card";
import { ZzzNotices } from "@/modules/zzz/web/pages/home-notices";

export default function Page() {
  return (
    <HomePage
      modules={modules}
      notices={[
        { id: savingsInfo.id, card: <SavingsNotices /> },
        { id: remindersInfo.id, card: <RemindersNotices /> },
        { id: starrailInfo.id, card: <StarrailNotices /> },
        { id: zzzInfo.id, card: <ZzzNotices /> },
      ]}
      top={[
        { id: weatherInfo.id, card: <WeatherHomeCard info={weatherInfo} /> },
        { id: remindersInfo.id, card: <RemindersHomeCard info={remindersInfo} /> },
      ]}
      wide={[
        { id: twitchInfo.id, card: <TwitchHomeCard info={twitchInfo} /> },
        { id: youtubeInfo.id, card: <YoutubeHomeCard info={youtubeInfo} /> },
      ]}
      half={[
        { id: starrailInfo.id, card: <StarrailHomeCard info={starrailInfo} /> },
        { id: zzzInfo.id, card: <ZzzHomeCard info={zzzInfo} /> },
      ]}
      compact={[
        { id: savingsInfo.id, card: <SavingsHomeCard info={savingsInfo} /> },
        { id: travelInfo.id, card: <TravelHomeCard info={travelInfo} />, shown: travelCardShown },
        { id: koreanInfo.id, card: <KoreanHomeCard info={koreanInfo} /> },
      ]}
    />
  );
}
