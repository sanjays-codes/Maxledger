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
 * Tutorials written from the current source code. Only features that exist in
 * the app are described. Phase 3 covers Getting Started, Income and Expenses,
 * and Pending Payments; the other sections follow.
 */
export const HELP_TUTORIALS: HelpTutorial[] = [
  // ---------------------------------------------------------------- Getting Started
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
      "The eye icon at the top hides or shows your balance.",
      "The ? icon at the top, and Help & Tutorials in Settings, bring you back to this Help Center."
    ]
  },
  {
    id: "balance-and-summary",
    categoryId: "getting-started",
    title: "Your balance and monthly summary",
    summary: "Read the balance card at the top of Home.",
    whatItDoes:
      "The card at the top of Home shows your total balance and how this month is going.",
    whyYouNeedIt:
      "It tells you at a glance whether you are ahead or behind, without opening any report.",
    whereToFind: "Home tab, the TOTAL BALANCE card under the Dashboard heading.",
    steps: [
      "Look at the large amount under TOTAL BALANCE. It is all your income minus all your expenses.",
      "Check the chip below it. It shows this month's net result: a plus amount if you earned more than you spent this month, a minus amount if you spent more, followed by the month name.",
      "In the expanded card, Total income and Total expenses show the two sides of the balance.",
      "In the expanded card, In and Out show this month's income and spending, with a bar for how much of this month's income is already spent.",
      "Tap the eye icon at the top of the screen to hide or show your balance."
    ],
    example:
      "If you have recorded ₹50,000 of income and ₹32,000 of expenses, the balance is ₹18,000.",
    notes: [
      "Only recorded transactions count. Money you are still waiting for in Pending does not change the balance until you record it as received.",
      "A negative balance means you have recorded more expenses than income."
    ]
  },
  {
    id: "customise-dashboard",
    categoryId: "getting-started",
    title: "Customising the dashboard",
    summary: "Show, hide and resize the Home widgets.",
    whatItDoes:
      "You can choose which widgets appear on Home and whether each one is compact or expanded.",
    whyYouNeedIt:
      "A tidy Home screen is faster to read, and you can remove widgets you do not use.",
    whereToFind: "Home tab, the Customise button next to the Dashboard heading.",
    steps: [
      "Tap Customise next to the Dashboard heading.",
      "Under Personalise dashboard, use the toggle for each widget: Balance overview, Recent transactions and Pending payments.",
      "Use the size button on a widget to switch between Expand and Compact.",
      "Tap Done when you are finished."
    ],
    notes: [
      "The Recent transactions widget shows the same entries as the Transactions list below it, so many people hide it.",
      "Hiding a widget does not delete any data."
    ]
  },

  // ---------------------------------------------------------------- Income and Expenses
  {
    id: "add-income",
    categoryId: "income-expenses",
    title: "Adding income",
    summary: "Record money you have received.",
    whatItDoes: "Saves a money-in entry that increases your balance.",
    whyYouNeedIt:
      "Your balance, budgets and analytics are only as accurate as the entries you record.",
    whereToFind:
      "Home tab: the Income button under the balance card, or Add next to Transactions.",
    steps: [
      "Tap Income under the balance card. You can also tap Add, then choose Income at the top of the form.",
      "Enter the Amount in rupees.",
      "Type a Transaction name, for example Event payment.",
      "Choose a Category. Only income categories are listed.",
      "Check the Date. It starts as today and you can change it.",
      "Optional: set Event attended date if the income is for an event.",
      "Tap Save transaction."
    ],
    example:
      "You were paid ₹15,000 for a wedding performance. Name it Wedding event payment, choose your income category, set the Date to the day you were paid and the Event attended date to the wedding day.",
    notes: [
      "The amount must be at least 0.01.",
      "The name can be up to 100 characters.",
      "If you are still waiting for the money, add it in Pending instead, then record it when it arrives."
    ]
  },
  {
    id: "add-expense",
    categoryId: "income-expenses",
    title: "Adding expenses",
    summary: "Record money you have spent.",
    whatItDoes: "Saves a money-out entry that reduces your balance.",
    whyYouNeedIt:
      "Recording expenses shows where your money goes and feeds your budgets and analytics.",
    whereToFind:
      "Home tab: the Expense button under the balance card, or Add next to Transactions.",
    steps: [
      "Tap Expense under the balance card. You can also tap Add, then choose Expense at the top of the form.",
      "Enter the Amount in rupees.",
      "Type a Transaction name, for example Fuel.",
      "Choose a Category. Only expense categories are listed.",
      "Check the Date, then tap Save transaction."
    ],
    example:
      "You spent ₹2,500 on fuel for an event. Name it Fuel, pick your travel or fuel expense category and save.",
    notes: [
      "The Event attended date field appears only for income.",
      "If the category you need is missing, add it in the Categories tab first."
    ]
  },
  {
    id: "choosing-categories",
    categoryId: "income-expenses",
    title: "Choosing a category",
    summary: "How the Category box works.",
    whatItDoes:
      "A category groups similar entries so budgets and analytics can add them up.",
    whyYouNeedIt:
      "Consistent categories make your reports meaningful.",
    whereToFind: "The Category box in the transaction form on Home.",
    steps: [
      "Open the transaction form and choose Income or Expense first.",
      "Open the Category box. It lists only the categories for the type you chose.",
      "Pick the closest match.",
      "If you switch between Income and Expense, check the category again because the list changes."
    ],
    notes: [
      "To add, rename or remove categories, use the Categories tab.",
      "Income recorded from a Pending payment uses the income category you pick when you record it. Pending payment is the default."
    ]
  },
  {
    id: "edit-delete-transaction",
    categoryId: "income-expenses",
    title: "Editing and deleting transactions",
    summary: "Fix a mistake or remove an entry.",
    whatItDoes: "Lets you correct an entry or remove it, and undo a delete.",
    whyYouNeedIt: "Everyone enters a wrong amount sometimes.",
    whereToFind: "Home tab, in the Transactions list.",
    steps: [
      "To edit, tap the transaction row. The form opens as Edit transaction.",
      "Change what you need, then tap Update transaction.",
      "To delete, tap the bin icon at the right of the row.",
      "A message appears with Undo. Tap Undo within about 5 seconds to bring the entry back."
    ],
    notes: [
      "Only the most recent delete can be undone, and only while the message is showing.",
      "Income that came from a Pending payment is locked to keep the payment correct. You can rename it, but not change its amount, date, type or category.",
      "To change the amount of locked income, delete it (its receipt is removed too) and record the payment again.",
      "Deleting income that came from a Pending payment also removes that receipt from the payment."
    ]
  },
  {
    id: "search-filter-transactions",
    categoryId: "income-expenses",
    title: "Searching and filtering transactions",
    summary: "Find entries by name, date, category or amount.",
    whatItDoes:
      "Narrows the Transactions list to what you are looking for.",
    whyYouNeedIt:
      "Once you have hundreds of entries, scrolling is too slow.",
    whereToFind: "Home tab, above the Transactions list.",
    steps: [
      "Type in the search box. It matches the name or category. Tap the X to clear it.",
      "Tap the filter button next to the search box to open more options. A number on the button shows how many filters are on.",
      "Use Quick date range: All time, This month, Last month, Last 30 days or This year.",
      "Pick a category, a sort order (Newest first or Oldest first), a From and To date, or a Min and Max amount.",
      "Use All, Income or Expenses to show one type.",
      "Tap Clear all filters to start over."
    ],
    notes: [
      "While filters are on, a line shows how many entries match and their income and expenses.",
      "Entries are grouped by day."
    ]
  },

  // ---------------------------------------------------------------- Pending Payments
  {
    id: "pending-create",
    categoryId: "pending-payments",
    title: "Creating a pending payment",
    summary: "Track money you are waiting to receive.",
    whatItDoes:
      "A pending payment records an amount someone owes you, with an expected date, so you can collect it in parts or in full.",
    whyYouNeedIt:
      "You can see who still owes you, how much, and what is overdue, without mixing it into your real balance.",
    whereToFind: "Pending tab, the Add button.",
    steps: [
      "Open the Pending tab and tap Add.",
      "Enter the Customer or event name.",
      "Enter the Expected amount in rupees. This is the full amount you expect to receive.",
      "Optional: set the Event attended date.",
      "Optional: set the Expected receiving date. This is the date used for due and overdue messages and the month filter.",
      "Choose an Income category. Pending payment is the default.",
      "Optional: add Notes, then tap Save pending payment."
    ],
    example:
      "A client owes ₹20,000 for a wedding you played. Enter the client name, 20000 as the expected amount and the date they promised to pay.",
    notes: [
      "A pending payment does not change your balance. Income is added only when you record a received amount.",
      "Without an expected receiving date, the payment shows No due date set.",
      "Cards show messages such as Due today, Due in 3 days or Overdue by 2 days."
    ]
  },
  {
    id: "pending-record",
    categoryId: "pending-payments",
    title: "Recording partial and final payments",
    summary: "Mark money as received, in parts or in full.",
    whatItDoes:
      "Each received amount becomes an income entry and reduces what is still due.",
    whyYouNeedIt:
      "Clients often pay in instalments. MaxLedger keeps the running balance for you.",
    whereToFind: "Pending tab, on the payment card, the Record received button.",
    steps: [
      "On the payment, tap Record received.",
      "Enter the Amount received in rupees.",
      "Set the Date received.",
      "Choose the Income category and the Payment method: UPI, Bank transfer, Cash or Other.",
      "Add Notes if you like, then save.",
      "For a partial payment, enter less than the remaining amount. The status becomes Partially paid and the card shows the percentage received.",
      "For the final payment, enter the remaining amount. The payment becomes Paid."
    ],
    example:
      "On a ₹20,000 payment, record ₹8,000 first, then ₹12,000 later. After the second entry it shows Paid.",
    notes: [
      "You cannot record more than is still due. The app shows how much remains.",
      "Every received amount appears on Home as an income entry.",
      "The Record received button is hidden once a payment is Paid or Cancelled."
    ]
  },
  {
    id: "pending-history-receipts",
    categoryId: "pending-payments",
    title: "Payment history and receipts",
    summary: "See every instalment and print a receipt.",
    whatItDoes:
      "Each payment keeps a list of the amounts received, and each one can produce a receipt.",
    whyYouNeedIt:
      "You can prove what was paid and when, and give the client a receipt.",
    whereToFind: "Pending tab, Payment history on a payment card.",
    steps: [
      "On a payment card that has received amounts, tap Payment history.",
      "Each row shows the date, payment method and amount.",
      "Tap Receipt on a row to create a PDF receipt for that amount."
    ],
    notes: [
      "Payment history appears only after at least one amount has been received.",
      "Deleting the matching income entry on Home removes that row from the payment's history."
    ]
  },
  {
    id: "pending-manage",
    categoryId: "pending-payments",
    title: "Statuses, filters, exports and changes",
    summary: "Understand statuses and manage your list.",
    whatItDoes:
      "Shows where each payment stands and lets you edit, cancel or delete it.",
    whyYouNeedIt:
      "It keeps follow-ups organised and your records accurate.",
    whereToFind: "Pending tab.",
    steps: [
      "The top card shows the Outstanding amount, how many payments are overdue and how much you have Collected.",
      "Use the month chips to filter by expected date, and the status chips: All, Pending, Partially paid, Overdue, Paid and Cancelled.",
      "Search by customer, notes or amount.",
      "Tap Excel, CSV or PDF to export your pending payments.",
      "Tap Edit to change a payment's details.",
      "Tap Cancel to stop expecting the rest of a payment. Money already received stays recorded.",
      "Tap Delete to remove a payment permanently."
    ],
    notes: [
      "Deleting a payment also removes the income entries created by its received amounts, after you confirm. Undo is available for a short time.",
      "Overdue includes partly paid payments whose expected date has passed.",
      "Cancelled payments are left out of the summary numbers."
    ]
  }
];
