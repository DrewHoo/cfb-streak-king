# Regular season only

In the builder, a reader looking at losses against top-10 opponents can open **+ → Calendar → regular season only** to leave conference title games, bowls and playoff games out of the streak. The condition sits beside **bowl or playoff game**. Picking either replaces the other and keeps the reader’s other conditions.

## Which games count

Conference title games count toward an all-games streak. They don’t count as regular-season games or as bowls or playoff games. The regular-season finale is the team’s last regular-season game, even when it plays that game after championship weekend.

A scheduled title game, bowl or playoff can’t put a regular-season streak on the line. The next qualifying game must be a regular-season game that meets the other conditions.

## How it reads

The menu and the selected condition say “regular season only.” A team’s claim reads “lost 8 straight games against top-10 opponents in the regular season.” The key is `regularseason`; `c=top10,regularseason` preserves both choices in a shared link.

The builder counts it as one plain condition, like the regular-season finale. Regular-season games make up more than 90% of the games the miner reads. Under the existing [near-universal chip rule](../src/lib/crowns.ts), readers can build this board, but the miner won’t use the condition to name streaks on team or game pages.

## Which boards have their own URL

Regular-season winning, losing and cover streaks each have an active page and an all-time page. Four two-condition boards have the same pair: home wins, wins and losses against AP-ranked opponents, and losses against AP top-10 opponents. The cover pages start in 1978, the first season with closing lines.

`/longest-regular-season-home-win-streaks/` shows the active board. Its `-ever/` twin shows the all-time board. A reader who picks home first gets the same URL as one who picks regular season first. Both pages link from “Longest streaks by category.” The HTML includes the leader, the count and which games are excluded. The sitemap, `llms.txt` and the push’s IndexNow submission include both URLs.

## Why conference title games are separate

[ESPN’s 2023 Georgia schedule](https://www.espn.com/college-football/team/schedule/_/id/61/season/2023) lists the SEC Championship Game under “Regular Season.” But [Georgia’s own game notes](https://georgiadogs.com/news/2024/9/28/football-georgia-alabama-postgame-notes) and [the AP recap](https://www.espn.com/college-football/recap/_/gameId/401628374) give Georgia 42 straight regular-season wins going into the Alabama game on September 28, 2024. Excluding its 2021, 2022 and 2023 SEC title games reproduces 42 from our scores. `golden.test.ts` checks the streak and Georgia Tech as Georgia’s 2023 finale.

The payload marks a conference title game with its own flag. For the 191 games through 2025, the build reads the conference championship label on [Howell’s team schedules](https://www.jhowell.net/cf/scores/Georgia.htm) and matches each game by date and schools. The running season reads the `notes` column of [the schedule](https://github.com/sportsdataverse/cfbfastR-data/blob/main/schedules/csv/cfb_schedules_2026.csv) for both scheduled games and finals.
