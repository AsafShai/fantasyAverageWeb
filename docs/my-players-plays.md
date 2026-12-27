# My players Plays

**Plays** is the play-by-play feed on Box Scores for your rostered players. It lists every event those players are in: makes, misses, fouls, steals, blocks, rebounds, turnovers, substitutions, and the rest. The feed stays out of the already-tall **My players** section. On desktop it opens beside the roster. On phone it opens in a sheet.

The shots below are from **Dor's Hospital** on **Saturday, Dec 26**, a finished slate. The control reads **Plays** because every game is final. While any of those games is live, it reads **Live plays**.

## Desktop

**My players** starts collapsed. **Plays** sits on the right of that header.

![Desktop My players collapsed, with the Plays button](../screenshots/plays/desktop-collapsed.png)

Clicking **Plays** expands **My players** and splits the section **60/40**: roster on the left, feed on the right. The feed is labeled **Your players · newest first**. Each row has the game clock and quarter, the play text with your players highlighted, the matchup, and the score. Green rows are scoring plays. Clicking a matchup opens that game.

![Desktop 60/40 split with the plays feed](../screenshots/plays/desktop-split.png)

**All types** opens a checklist of event types that appear in the current feed. Everything is on by default. Unchecking a type hides those plays. The **X** on the button turns every type back on.

![Desktop Event type filter](../screenshots/plays/desktop-event-type.png)

**All games** lists only games that produced plays for your players. Each game starts collapsed with a player count and team logos. The game checkbox turns the whole game on or off.

![Desktop Game filter, games collapsed](../screenshots/plays/desktop-game-collapsed.png)

Clicking a game expands its players, with headshots, so you can hide one player and keep the rest of that game.

![Desktop Game filter expanded to players](../screenshots/plays/desktop-game-expanded.png)

## Mobile

On phone, **Plays** stays on the **My players** header whether the section is open or closed. **My players** itself stays collapsed, so the page does not grow.

![Phone My players collapsed, with the Plays button](../screenshots/plays/phone-collapsed.png)

**Plays** opens a bottom sheet with the same feed: newest first, highlighted names, clock, matchup, and score.

![Phone Plays sheet](../screenshots/plays/phone-sheet.png)

**All types** and **All games** open as menus attached to those buttons, wider than the button. Every event type is visible without scrolling. **Reset** appears in the menu after you turn something off.

![Phone Event type menu](../screenshots/plays/phone-event-type.png)

The Game menu uses the same collapse-then-expand pattern: games first, then players with headshots after you tap a game.

![Phone Game menu, games collapsed](../screenshots/plays/phone-game-collapsed.png)

![Phone Game menu expanded to players](../screenshots/plays/phone-game-expanded.png)

## How the feed is built

- It includes live and finished games that have a rostered player. Upcoming games stay out until they tip.
- A play is kept when ESPN lists one of your players on it. If ESPN has no player ids, the play is kept when that player's name appears in the play text.
- Rows are ordered by when the play happened, newest first, using ESPN wallclock when it exists. Otherwise the time is tip-off plus the game clock.
- **Full roster** vs **Active lineup** also filters this feed, so bench and IR plays drop out in Active lineup.
- Live boxes refresh every 60 seconds, so new plays appear while games are in progress.
- **No spoilers** hides the Plays control until you reveal results.
- A steal can also count as a turnover, so one play can match more than one event type.
- If the filters hide every row, the feed says **No plays match these filters.**
