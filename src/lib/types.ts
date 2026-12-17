export type PlanKind = 'income' | 'fixed' | 'credit' | 'saving'

export interface PlanItem {
  id: string
  name: string
  amount: number
  kind: PlanKind
  /** Day of month it is due or paid, 1–31. Optional. */
  dueDay?: number
  /** Who it's paid to, as it appears on statements (e.g. a parent's or landlord's name) */
  payee?: string
  /** Credits paid in instalments: how many in all */
  total?: number
  /** Instalments already paid as of `asOf`. Later ones count as paid once their due day passes. */
  paid?: number
  asOf?: string
}

/** Money owed to a friend, for example your share of a Google Pay split. */
export interface Split {
  id: string
  friend: string
  amount: number
  note: string
  /** Day it was added; it's set aside from that month's spending money */
  date: string
  /** Day it was marked paid by hand (payments logged as spends settle it automatically) */
  settledOn?: string
  /** When you plan to pay it back: the last day of that pay period */
  payBy?: string
  /** Reserve it from the budget of the period you'll pay in. Off: tracked separately, and the payment counts as a spend. */
  budget?: boolean
}

export type CategoryId =
  | 'food'
  | 'groceries'
  | 'transport'
  | 'shopping'
  | 'fun'
  | 'bills'
  | 'health'
  | 'gifts'
  | 'travel'
  | 'friends'
  | 'other'

export interface Expense {
  id: string
  amount: number
  /** Local calendar date, YYYY-MM-DD */
  date: string
  createdAt: number
  note: string
  category: CategoryId
  /** A brand from the merchants list, like 'swiggy' */
  merchant?: string
  /** Paying back money owed to a friend: the split it pays off */
  split?: string
  /** Came from an imported bank or UPI statement */
  source?: 'import'
}

/** A one-time change to this month's money, like a bonus or an unplanned bill. */
export interface OneOff {
  id: string
  name: string
  amount: number
  date: string
  type: 'income' | 'expense'
  /** import: money in read from a statement. check: the bank check's correction, one per period */
  source?: 'import' | 'check'
}

/** A payment towards a plan item (rent, an EMI, money sent home), found in a statement. */
export interface PlanPayment {
  id: string
  /** The plan item it paid */
  plan: string
  date: string
  amount: number
  source?: 'import'
}

/** What a bank account held on a day: read from a statement or typed in. */
export interface BankBalance {
  /** Which account: the last digits from the statement, or a name you gave it */
  account: string
  amount: number
  date: string
}

export type RolloverPref = 'ask' | 'savings' | 'carry'
export type Appearance = 'system' | 'light' | 'dark'

export interface CycleClose {
  /** Start date of the cycle that was closed */
  start: string
  /** Last day of the closed period, kept so a later payday change can't reshape it */
  end?: string
  /** Leftover when it closed; the live value comes from closeLeftover */
  leftover: number
  /** The budget for that period, frozen when it closed */
  spendable?: number
  /**
   * history: a month from an imported statement; never carried over or counted as saved.
   * closed: a period cut short by a payday change; neither carried nor saved.
   */
  choice: 'savings' | 'carry' | 'history' | 'closed'
  /** On a closed period: money that was carrying into the month you were in when payday changed */
  carryOver?: number
}

export interface Settings {
  name: string
  salary: number
  payday: number
  currency: string
  rollover: RolloverPref
  appearance: Appearance
  notify?: NotifyPrefs
}

/** Which reminders to send and when. Times are local, "HH:MM". */
export interface NotifyPrefs {
  enabled: boolean
  morning: boolean
  morningTime: string
  evening: boolean
  eveningTime: string
  bills: boolean
  weekly: boolean
}

export interface AppData {
  version: 1
  onboarded: boolean
  /** Where your history begins: the day you joined, or the earliest imported spend */
  startedOn: string
  /** The day you joined, kept when imported history moves startedOn back */
  joinedOn?: string
  settings: Settings
  plan: PlanItem[]
  expenses: Expense[]
  oneOffs: OneOff[]
  splits: Split[]
  closes: CycleClose[]
  challenges?: Challenge[]
  /** Your daily patterns, used to label statement lines that only show a person's or shop's name */
  routines?: Routine[]
  /** Plan items paid, as found in statements: shows what's paid and counts anything above the plan */
  paid?: PlanPayment[]
  /** Latest balance of each bank account, for the bank check */
  banks?: BankBalance[]
}

/** "Weekdays, 12:30–15:00, ₹130–230 → Office cafeteria (Food)" */
export interface Routine {
  id: string
  name: string
  category: CategoryId
  merchant?: string
  /** Local time window "HH:MM"; empty means any time */
  from?: string
  to?: string
  min?: number
  max?: number
  /** Comma-separated words, any of which in the payee's name makes it match */
  words?: string
  weekdaysOnly?: boolean
  off?: boolean
}

/** A short savings challenge the user took on from the Guide. */
export interface Challenge {
  id: string
  kind: 'no-spend-day' | 'skip-merchant' | 'on-plan-week'
  start: string
  end: string
  /** For skip-merchant: which brand */
  merchant?: string
  /** When it was started: spends logged earlier on the start day don't count against it */
  createdAt?: number
}

export interface Cycle {
  start: string
  end: string
  days: number
}
