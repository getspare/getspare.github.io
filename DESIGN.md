# GetSpare — design direction

## The one idea
**See what's left, not what's gone.** Most budget apps show what you spent. GetSpare shows one number, *what you can still spend today*, and keeps it honest by working it out again after every spend.

## Mood board: what I took, and from where
| Source | Pattern | How GetSpare uses it |
|---|---|---|
| Dribbble, "iOS budget app" | One huge daily-allowance number at the top, soft pastel category tiles | Today screen is a single hero number inside a ring |
| Dribbble, "liquid glass finance" | Frosted floating controls over content, dark-first cards | Floating glass tab bar, glass sheets, works fully in dark mode |
| Behance (Kolo, Outbound) | Health-style summary cards, one metric per card | Insights is a stack of single-message cards, not a dashboard wall |
| Pinterest, Wallet-style budgeting | Big rounded numerals, transactions grouped by day | Activity reads like Apple Wallet's transaction list |
| Pinterest, iOS 26 Liquid Glass | Capsule tab bar, a separate round action button beside it | The **+** sits in its own glass circle next to the tab bar |

## Apple apps I borrowed from
- **Fitness**: the ring. A ring is the clearest way to show "how much of today is used", in SF Rounded numerals.
- **Weather**: the background *is* the status. The Today screen tints green, then orange, then red as the day's room shrinks.
- **Wallet / Apple Cash**: grouped transaction lists, merchant-style rows, the keypad sheet for entering amounts.
- **Health**: Highlights. Short sentences like "You spend most on Saturdays", and trends written in plain words.
- **Screen Time**: the daily bar chart with a dashed average line.
- **Calendar**: a month grid, where each day's dot shows how it went.
- **Settings**: inset grouped lists for setup, with large titles that shrink as you scroll.

## Making it better than a copy
1. **Show the result before you commit.** While you type an amount, the sheet shows *"Tomorrow becomes ₹779"*. You see what a spend costs before you save it, not after.
2. **Explain why the number moved.** Under the ring: "+₹14 from yesterday" or "−₹21 because you went over on Tuesday".
3. **Payday-to-payday months.** The budget period follows your salary, not the calendar.
4. **Room to recover.** Going over never shows a red failure screen. It shows the new daily number and how many days it takes to get back to normal.
5. **Two taps to log a spend.** Tap + and type the amount, and you're done. Category and note are optional, and the app suggests both from your past spends.

## System
- **Type:** the SF Pro system font (`-apple-system`), with SF Pro Rounded (`ui-rounded`) for numbers and tabular figures. Large Title 34/700, Title 2 22/700, Body 17, Footnote 13.
- **Colour:** Apple system colours, with exact light and dark values. Blue is the tint. Green, orange and red are kept for budget status. Each category has one system colour.
- **Surfaces:** grouped background `#F2F2F7` / `#000`, cards `#FFF` / `#1C1C1E`, corner radius 22 on cards and 12 on rows.
- **Glass:** blur 24 + saturate 180%, translucent fill, a 0.5px light edge and a soft shadow.
- **Icons:** SF Symbols can't be used on the web under Apple's licence, so GetSpare ships its own SF-style line icons (1.75 stroke, rounded caps).
- **Motion:** spring easing `cubic-bezier(.32,.72,0,1)`, sheets slide up, numbers count up to their new value. All of it respects reduced-motion settings.
- **Appearance:** System, Light or Dark.
