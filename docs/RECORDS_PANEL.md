# Hall of Records

The hall of records is a collapsible panel in the left dock. It keeps all-time records of the running world so an idle viewer can see what has been remarkable so far. Click its title to expand or collapse it.

| Record | Meaning |
| --- | --- |
| Greatest power | Largest land share ever held by one nation, with the date. Click to focus the map on it. |
| Longest war | Longest war seen so far, marked "and counting" while it is still fought. |
| Most treaties held | Nation holding the most active treaties at once (truces excluded, shown from two). |
| Longest alliance | Longest-standing alliance, marked "and counting" while it lasts. |
| Longest peace | Longest stretch with no war anywhere in the world. |
| Most wars at once | Highest number of simultaneous wars (shown once at least two overlap). |
| Oldest standing nation | Active nation observed for the longest time. |
| Most advanced research | Highest total research level reached by any nation. |
| Most great wonders | Nation with the most completed wonders. |
| Most relics held | Nation that has held the most relics at once (relics change hands when capitals fall). |
| Most nations at once | Highest number of active nations. |
| Counters | Wars declared and nations fallen since observation began. |

The records are computed by `observeRecords` in `src/sim/records.ts` and rendered by `src/app/records-panel.ts`. The record book lives outside `WorldState`, so simulation signatures are unaffected.

The hall of records also lists the biggest conquest made by treaty: the settlement that moved the most districts to the victor.
