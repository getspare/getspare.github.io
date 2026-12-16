# GetSpare

**See what you can spare today.** Live at [getspare.github.io](https://getspare.github.io).

A personal daily-budget app: salary in, bills, EMIs and savings set aside, and one number for what you can spend today, worked out again after every spend.

- **Today:** a ring with today's allowance, the week at a glance, your usual spots and the month's pace
- **Guide:** learns your habits on the device and suggests swaps, treats that fit, challenges and a money health score
- **Insights:** daily spending, categories, top places, this month against last, and when in the week you spend
- **Plan:** salary, fixed costs, credits with instalments, savings goals, splits owed to friends
- **Reminders:** morning number, evening check-in, bill alerts and a weekly recap

Your data stays on your phone. Nothing is uploaded.

## Run it

```bash
npm install
npm run dev        # app on http://localhost:5173
npm run build      # production build in dist/
```

Add `?sample` to the address to try it with made-up data (your own data is kept separately).

## Reminder server (optional)

`server/` sends scheduled reminders. It only knows *when* to remind, never amounts; the phone writes the words.

```bash
cd server && npm install && npm start   # http://localhost:8787
```

Point the app at a hosted server with `VITE_PUSH_URL`. On iPhone, reminders need the app added to the Home Screen and served over https.

See `DESIGN.md` for the design direction.
