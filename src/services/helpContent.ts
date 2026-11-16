import type { HelpCategory, HelpTutorial } from "./helpTypes";

/** Order here is the order shown in the Help Center. */
export const HELP_CATEGORIES: HelpCategory[] = [
  { id: "getting-started", title: "Getting Started", summary: "The dashboard, balance and moving around.", icon: "rocket" },
  { id: "income-expenses", title: "Income and Expenses", summary: "Add, edit, search and filter transactions.", icon: "transactions" },
  { id: "pending-payments", title: "Pending Payments", summary: "Track dues, part-payments and receipts.", icon: "pending" },
  { id: "cash-distribution", title: "Cash Distribution", summary: "Events, team members and payouts.", icon: "distribution" },
  { id: "budgets", title: "Budgets", summary: "Set monthly limits and watch usage.", icon: "budgets" },
  { id: "recurring-entries", title: "Recurring Entries", summary: "Repeat income and expenses on a schedule.", icon: "recurring" },
  { id: "categories", title: "Categories", summary: "Organise income and expense categories.", icon: "categories" },
  { id: "analytics", title: "Analytics", summary: "Periods, totals, insights and charts.", icon: "analytics" },
  { id: "data-safety", title: "Data Safety and Security", summary: "Backups, restore, PIN and fingerprint.", icon: "security" },
  { id: "settings-account", title: "Settings and Account", summary: "What each Settings section does.", icon: "settings" }
];

/**
 * Phase 1 ships one tutorial, written from the current source code, to prove
 * the structure. The rest are added in Phase 3.
 */
export const HELP_TUTORIALS: HelpTutorial[] = [
  {
    id: "moving-around",
    categoryId: "getting-started",
    title: "Moving around MaxLedger",
    summary: "What each tab in the bottom bar is for.",
    whatItDoes:
      "The bar at the bottom of the screen switches between the main parts of MaxLedger.",
    whyYouNeedIt:
      "Knowing where things live saves time, especially for Recurring Entries and backups, which are not on their own tabs.",
    whereToFind: "The bottom bar is visible on every main screen.",
    steps: [
      "Home shows your balance, quick Income and Expense buttons and your transactions.",
      "Pending holds payments you are still waiting to receive.",
      "Analytics shows reports for a period you choose.",
      "Distribution is for events and paying your team.",
      "Budgets holds your monthly budgets. Recurring Entries are on this same tab, below the budget list.",
      "Categories lets you manage income and expense categories.",
      "Settings has Backup, Reminders, Security and Account. Reminders appear only in the installed Android app.",
      "On Android, the phone's Back button closes a form first, then returns to Home."
    ],
    notes: [
      "A small number on the Budgets tab means recurring entries are waiting for you to confirm or skip.",
      "The eye icon at the top hides or shows your balance."
    ]
  }
];
