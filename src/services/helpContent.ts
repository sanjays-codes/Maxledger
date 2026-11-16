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
 * the app are described. All ten sections are written.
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
  },

  // ---------------------------------------------------------------- Cash Distribution
  {
    id: "dist-create-event",
    categoryId: "cash-distribution",
    title: "Creating an event",
    summary: "Record an event with its date, place and timings.",
    whatItDoes:
      "An event is a job or occasion where money is shared with your team. It stores the event details and what each team member is owed.",
    whyYouNeedIt:
      "You always know which events are fully paid, which still owe money, and to whom.",
    whereToFind: "Distribution tab, the + New Event button.",
    steps: [
      "Open the Distribution tab and tap + New Event.",
      "Enter the Event Name.",
      "Choose the Event Date. This is required.",
      "Optional: enter the Location.",
      "Optional: pick a Category such as a type of event. Choose + Custom category… to type a new one.",
      "Optional: set the In Time and Out Time.",
      "Optional: add Notes.",
      "Choose the allocation method and team members (see the next tutorial), then tap Save Event."
    ],
    example:
      "A wedding on 14 December at a hall in your city, with In Time 6:00 PM and Out Time 11:00 PM, filed under a Wedding category.",
    notes: [
      "Event name, date and at least one team member are required.",
      "If you choose a custom category, you must type a name for it.",
      "Tap Cancel to close the form without saving."
    ]
  },
  {
    id: "dist-allocation-team",
    categoryId: "cash-distribution",
    title: "Allocation method and team members",
    summary: "Decide who is paid and how much each person gets.",
    whatItDoes:
      "While creating an event you pick the team members who took part and choose how their shares are worked out.",
    whyYouNeedIt:
      "It fixes what each person is owed, so later payments can be tracked against it.",
    whereToFind: "Inside the New Event form, under Allocation Method and Select Team Members.",
    steps: [
      "Choose Equal Split or Custom Amount under Allocation Method.",
      "For Equal Split, enter the Total Amount. It is divided evenly between the selected members.",
      "For Custom Amount, tick each member and type an Allocation ₹ beside their name. The Optional Total is only a check.",
      "Tick the team members who took part. Use Search Members to find a name.",
      "To add someone new, type a name under Add Team Member and tap Add, then tick them.",
      "Tap Save Event."
    ],
    example:
      "Equal Split of ₹10,000 between 3 members gives ₹3,333.33 each, with the leftover paisa added to the first selected member so the total stays ₹10,000.",
    notes: [
      "With Custom Amount, if you enter an Optional Total, the allocations must add up to it or the event will not save.",
      "Every selected member needs a valid allocation in Custom Amount mode.",
      "The same team member name cannot be added twice."
    ]
  },
  {
    id: "dist-record-payments",
    categoryId: "cash-distribution",
    title: "Recording team payments",
    summary: "Mark money as paid to a team member, in parts or in full.",
    whatItDoes:
      "A payment records an amount you have paid to one team member for an event, with the date and an optional note.",
    whyYouNeedIt:
      "Each person's Paid and Pending amounts stay correct, and you have proof of every payout.",
    whereToFind: "Distribution tab, Event History. Tap Pay on a member, or View Details to see everyone.",
    steps: [
      "Find the event in Event History. Members who are still owed appear with a Pay button.",
      "Tap Pay beside the member. The Record Payment form opens with their pending amount filled in.",
      "Change the Amount (₹) if you are paying only part of it.",
      "Set the Payment Date and add an optional Payment Note / Reference.",
      "Save the payment. The member's status becomes Partially paid or Fully paid.",
      "To pay everyone, tap Pay All Pending on the event and confirm."
    ],
    example:
      "A member is owed ₹3,000. Pay ₹1,000 today and the remaining ₹2,000 next week. Both payments are listed under their name.",
    notes: [
      "A payment cannot be more than the amount still pending.",
      "Pay All Pending only records the payments in MaxLedger. It does not transfer any money.",
      "Open View Details to see each member's payment history. Receipt PDF creates a receipt for that payment.",
      "Delete on a payment removes it straight away, with a short Undo option."
    ]
  },
  {
    id: "dist-history",
    categoryId: "cash-distribution",
    title: "Event history, filters and changes",
    summary: "Find past events and edit, copy or delete them.",
    whatItDoes:
      "Event History lists every event with its allocated, paid and pending amounts and a progress bar.",
    whyYouNeedIt:
      "You can quickly check which events still have money pending and fix mistakes.",
    whereToFind: "Distribution tab, Event History section.",
    steps: [
      "The cards at the top show Total Allocated, Total Paid, Total Pending and the Collected percentage.",
      "Type in the search box to find an event by name, location, category or member.",
      "Tap Filters to filter by event date, payment status, team member or category, and to sort by newest, oldest, highest pending or highest paid.",
      "Active filters appear as chips. Tap a chip to remove that filter.",
      "Tap View Details on an event to see its notes, every member and their payments.",
      "Tap More to Edit, Duplicate, create an Event Receipt PDF or Delete the event."
    ],
    notes: [
      "Duplicate makes a copy named with (Copy) and starts every member with no payments.",
      "Deleting an event has no confirmation box. An Undo option appears for a few seconds.",
      "When you edit an event, payments already recorded for members who stay in it are kept."
    ]
  },
  {
    id: "dist-reports-export",
    categoryId: "cash-distribution",
    title: "Reports and exporting",
    summary: "See team and period totals and export your events.",
    whatItDoes:
      "Reports & Analytics summarises payouts, and the Export section saves event information as a file.",
    whyYouNeedIt:
      "You can review how much each person has been paid, share records and keep copies outside the app.",
    whereToFind: "Distribution tab. Reports & Analytics and Export are further down the page. The Export button at the top jumps to Export.",
    steps: [
      "In Reports & Analytics, tap Team Reports to see each member's totals. Use the search box to find someone.",
      "Tap Period Summary and choose Day, Month, Year or Custom range to see totals for that time.",
      "To export, scroll to Export (or tap Export at the top).",
      "Choose All events, By category or By team member, then pick a Period: All time, Day, Month, Year or Custom range.",
      "Tap Export Excel, Export PDF or Export CSV."
    ],
    notes: [
      "Exports include only the events that match the options you chose.",
      "For one event or one payment, use Event Receipt PDF in More, or Receipt PDF in View Details."
    ]
  },
  {
    id: "dist-team-categories",
    categoryId: "cash-distribution",
    title: "Managing team members and categories",
    summary: "Rename or remove people and event categories.",
    whatItDoes:
      "Team Management and Category Management keep the lists you pick from when creating events.",
    whyYouNeedIt:
      "Clean lists make events quicker to create and reports easier to read.",
    whereToFind: "Distribution tab, near the bottom: Team Management and Category Management.",
    steps: [
      "Under Team Management, use Search Team Members to find a name.",
      "Tap Edit to rename a member, or Delete to remove them from the list.",
      "Under Category Management, type a name and tap Add to create an event category.",
      "Use Search Categories, then Edit or Delete to change the list."
    ],
    notes: [
      "Deleting a team member asks you to confirm. Their existing event history remains.",
      "Names must be unique, so a name that already exists is refused.",
      "These are event categories for Cash Distribution. Income and expense categories are managed on the Categories tab."
    ]
  },

  // ---------------------------------------------------------------- Budgets
  {
    id: "budget-create",
    categoryId: "budgets",
    title: "Creating a monthly budget",
    summary: "Set a spending limit for a month.",
    whatItDoes:
      "A budget is the most you plan to spend in one month, either overall or for one expense category.",
    whyYouNeedIt:
      "You can see how much of your limit is used before the month ends.",
    whereToFind: "Budgets tab, the Set a budget button.",
    steps: [
      "Open the Budgets tab. Use the arrows or Select month to choose the month.",
      "Tap Set a budget.",
      "Under Budget category, choose Overall monthly budget or one of your expense categories.",
      "Enter the Budget amount (₹).",
      "Tap Save budget."
    ],
    example:
      "Set an Overall monthly budget of ₹30,000, and a Food budget of ₹6,000 for the same month.",
    notes: [
      "Only expense categories can have a budget. Add one on the Categories tab first if it is missing.",
      "Budgets belong to a month. Each month needs its own.",
      "Saving again for the same category and month updates its amount instead of adding a second one."
    ]
  },
  {
    id: "budget-usage",
    categoryId: "budgets",
    title: "Understanding budget usage",
    summary: "Read the progress bars and statuses.",
    whatItDoes:
      "The top card shows your total spending for the month, and each budget shows how much of it is used.",
    whyYouNeedIt:
      "You can spot categories running out of room and slow down in time.",
    whereToFind: "Budgets tab, the summary card and the list below it.",
    steps: [
      "The top card shows Total spending for the month and the percentage of your budget used.",
      "Each budget card shows the amount spent, the budget amount, the percentage and either how much remains or how much you are over.",
      "The status reads On track, Near limit or Over budget.",
      "Use the chips under the search box to show only All, On track, Near limit or Over budget budgets.",
      "Search by category name to find a budget quickly."
    ],
    notes: [
      "Near limit means 80% or more of the budget is used. Over budget means you have spent more than the budget.",
      "Spending is your expense transactions for that month in the same category. An Overall budget counts all expenses.",
      "If you have an Overall budget, the top card uses it. Otherwise it adds up your category budgets.",
      "Over-budget items are listed first."
    ]
  },
  {
    id: "budget-edit-remove",
    categoryId: "budgets",
    title: "Editing and removing budgets",
    summary: "Change a limit or delete a budget.",
    whatItDoes:
      "You can change a budget's amount at any time, or remove a budget you no longer want.",
    whyYouNeedIt:
      "Your limits can follow your real life as it changes.",
    whereToFind: "Budgets tab, the pencil and bin icons on each budget card.",
    steps: [
      "Tap the pencil icon on a budget. The form opens with its category and amount.",
      "Change the amount and tap Save budget.",
      "To remove a budget, tap the bin icon and confirm Remove."
    ],
    notes: [
      "Removing a budget does not delete any transactions.",
      "A category with budgets cannot be deleted or turned into an income category until those budgets are removed."
    ]
  },

  // ---------------------------------------------------------------- Recurring Entries
  {
    id: "recurring-create",
    categoryId: "recurring-entries",
    title: "Creating a recurring entry",
    summary: "Set up rent, salary or any repeating amount once.",
    whatItDoes:
      "A recurring entry repeats an income or expense on a schedule, so you do not have to type it every time.",
    whyYouNeedIt:
      "Regular amounts such as rent or salary are never forgotten.",
    whereToFind: "Budgets tab, in the Recurring entries section below the budgets. Tap Add recurring entry.",
    steps: [
      "Open the Budgets tab and scroll to Recurring entries. Tap Add recurring entry.",
      "Enter an Entry name, for example House rent.",
      "Choose whether it is an Expense or Income.",
      "Enter the Amount (₹) and choose a Category.",
      "Optional: choose a UPI account if you have added one.",
      "Under Repeats, choose Daily, Weekly, Monthly, Quarterly, Half-yearly, Yearly or Custom interval. For Custom, set Repeat every and the Unit (days, weeks, months or years).",
      "Set the Start date and, if you want it to stop, an End date.",
      "Under When it is due, choose Ask me to confirm or Add automatically.",
      "Optional: add Notes, then tap Save recurring entry."
    ],
    example:
      "Rent of ₹12,000 repeating Monthly from the 1st, set to Ask me to confirm.",
    notes: [
      "Saving only stores the schedule. Nothing counts as income or expense until a real transaction is created from it.",
      "A start date in the past creates the missed transactions for automatic entries, or lists them for you to confirm.",
      "The end date cannot be before the start date.",
      "The Expected income / month and Expected expenses / month figures are planned averages and are not part of your real totals."
    ]
  },
  {
    id: "recurring-confirm",
    categoryId: "recurring-entries",
    title: "Entries waiting for confirmation",
    summary: "Add or skip each due occurrence.",
    whatItDoes:
      "Entries set to Ask me to confirm appear in a Waiting for you list when they are due.",
    whyYouNeedIt:
      "You decide whether each occurrence really happened before it affects your balance.",
    whereToFind: "Budgets tab, Recurring entries. A small number on the Budgets tab shows how many are waiting.",
    steps: [
      "Open the Budgets tab and look for the Waiting for you list.",
      "Each row shows the entry name, due date and amount.",
      "Tap Add to create the transaction for that date.",
      "Tap Skip to ignore that occurrence. No transaction is created.",
      "The Upcoming list shows what is due in the next few days."
    ],
    notes: [
      "If several occurrences are due, the row says how many more come after this one.",
      "Entries set to Add automatically create their transactions when due and do not wait for you."
    ]
  },
  {
    id: "recurring-manage",
    categoryId: "recurring-entries",
    title: "Pausing, resuming and changing entries",
    summary: "Stop an entry for a while or remove it.",
    whatItDoes:
      "You can pause an entry, resume it later, edit its schedule or delete it.",
    whyYouNeedIt:
      "Real life changes, such as a holiday or a cancelled subscription.",
    whereToFind: "Budgets tab, Recurring entries list.",
    steps: [
      "Use the chips to show All, Active, Paused or Completed entries, or search by name, category or notes.",
      "Tap Pause on an entry to stop it from creating or asking for transactions.",
      "Tap Resume to start it again.",
      "Tap Edit to change the entry, then Save changes.",
      "Tap Delete and confirm to remove the entry."
    ],
    notes: [
      "Dates missed while an entry was paused are skipped on Resume. The next due date is the first one from today.",
      "Changing the schedule recalculates the next due date from today.",
      "Deleting an entry keeps the transactions already created from it.",
      "An entry becomes Completed after its end date."
    ]
  },

  // ---------------------------------------------------------------- Categories
  {
    id: "category-create",
    categoryId: "categories",
    title: "Creating categories",
    summary: "Add income and expense categories.",
    whatItDoes:
      "Categories group your transactions, for example Food, Travel or Freelance.",
    whyYouNeedIt:
      "They make your lists, budgets and analytics meaningful.",
    whereToFind: "Categories tab.",
    steps: [
      "Open the Categories tab.",
      "Choose the Expense or Income tab. The number beside each shows how many categories match.",
      "Tap Add expense category or Add income category.",
      "Enter the Category name and check the Category type.",
      "Pick a Colour.",
      "Tap Add category."
    ],
    notes: [
      "Names must be unique within a type, ignoring capital letters. An income and an expense category may share a name.",
      "Use Search categories to find one in a long list."
    ]
  },
  {
    id: "category-edit-delete",
    categoryId: "categories",
    title: "Editing and deleting categories",
    summary: "Rename, recolour or remove a category safely.",
    whatItDoes:
      "You can rename a category or change its colour, and delete categories you no longer need.",
    whyYouNeedIt:
      "It keeps your lists tidy without losing history.",
    whereToFind: "Categories tab, the pencil and bin icons on each row.",
    steps: [
      "Tap the pencil icon on a category, change its name or colour and tap Save changes.",
      "To delete, tap the bin icon and confirm Delete."
    ],
    notes: [
      "Renaming a category also updates the transactions and expense budgets that use it.",
      "A category used by transactions cannot be deleted. Change those transactions to another category first.",
      "A category with budgets cannot be deleted until those budgets are removed in Budgets.",
      "Changing a category from expense to income asks you to confirm if transactions use it."
    ]
  },

  // ---------------------------------------------------------------- Analytics
  {
    id: "analytics-period",
    categoryId: "analytics",
    title: "Choosing a reporting period",
    summary: "Look at a month, a year or your own dates.",
    whatItDoes:
      "Everything on the Analytics tab follows the report period you choose.",
    whyYouNeedIt:
      "You can compare this month with a busy season, or check a whole year, without any maths.",
    whereToFind: "Analytics tab, the Report period card at the top.",
    steps: [
      "Open the Analytics tab.",
      "Tap Monthly, Yearly or Custom.",
      "For Monthly, use the arrows to move between months.",
      "For Yearly, pick the year.",
      "For Custom, set the From and To dates."
    ],
    notes: [
      "If the From date is after the To date you will see Check your date range, and exports are switched off until you fix it.",
      "Spending insights appear only in Monthly view."
    ]
  },
  {
    id: "analytics-summary",
    categoryId: "analytics",
    title: "Income, expenses and savings",
    summary: "Read the main summary card.",
    whatItDoes:
      "The top card shows your Net savings for the period, which is income minus expenses, and how much you earned and spent.",
    whyYouNeedIt:
      "It tells you at a glance whether you kept more than you spent.",
    whereToFind: "Analytics tab, the large card under Report period.",
    steps: [
      "Read the Net savings figure. A negative figure means you spent more than you earned.",
      "The bar and the line below it show the share of income you saved, such as Saving 20.0% of income.",
      "Income and Expenses below show the two totals.",
      "In Yearly view, the Yearly summary shows yearly income, expenses and net savings."
    ],
    example:
      "Income ₹50,000 and expenses ₹38,000 gives Net savings of ₹12,000, which is 24% of income.",
    notes: [
      "If there is no income in the period, the savings percentage is not shown."
    ]
  },
  {
    id: "analytics-insights",
    categoryId: "analytics",
    title: "Reading spending insights",
    summary: "See changes from last month and a month-end forecast.",
    whatItDoes:
      "Spending insights compare the month you picked with the month before it.",
    whyYouNeedIt:
      "You can see what changed and which categories pushed spending up.",
    whereToFind: "Analytics tab, Monthly view, the Spending insights card.",
    steps: [
      "Choose Monthly. The card says which month it is compared with.",
      "Income, Expenses and Net savings each show how much they changed.",
      "Biggest increases lists the categories that cost more than last month.",
      "For the current month, Month-end forecast shows the balance you can expect on the last day."
    ],
    notes: [
      "The forecast takes today's balance and subtracts your typical daily spending for the days left. New income is not included.",
      "In the first few days of a month the forecast is marked as early because there is little data.",
      "The card appears only when the month has data. Forecasts are estimates, not promises."
    ]
  },
  {
    id: "analytics-charts-export",
    categoryId: "analytics",
    title: "Charts, breakdown and exporting",
    summary: "Understand the charts and save a report.",
    whatItDoes:
      "The charts show your income and expenses over time and where your spending goes.",
    whyYouNeedIt:
      "Patterns are easier to see in a picture, and exports help you share or keep records.",
    whereToFind: "Analytics tab, below the summary cards.",
    steps: [
      "Income vs expenses shows the last 6 months in Monthly view, or each month of the year in Yearly view.",
      "Spending breakdown shows each expense category with its share of the total spent.",
      "To export, choose a category (or All categories) in the report card.",
      "Tap PDF, Excel or CSV."
    ],
    notes: [
      "A chart shows an empty message when the period has no data.",
      "Exports include only the transactions in the chosen period and category. You will see how many are included above the buttons.",
      "The PDF report also shows payments still to be collected."
    ]
  },

  // ---------------------------------------------------------------- Data Safety and Security
  {
    id: "data-backup",
    categoryId: "data-safety",
    title: "Creating a backup",
    summary: "Keep a safe copy of your ledger.",
    whatItDoes:
      "A backup is a saved copy of all your data that you can restore later.",
    whyYouNeedIt:
      "If you lose or change your phone, or something is deleted by mistake, your records can come back.",
    whereToFind: "Settings tab, Backup section.",
    steps: [
      "Open Settings and choose Backup.",
      "Tap Create manual backup to save a copy in your cloud account. You must be signed in.",
      "Tap Backup data to save a backup file.",
      "Tap Export all data to Excel to get your records as a spreadsheet."
    ],
    notes: [
      "The Excel export is for reading and sharing. To restore your data later, use a cloud backup or a Backup data file.",
      "MaxLedger shows a Time for a backup reminder when your last backup is more than 30 days old. Back up now saves one straight away, and Later hides the reminder for a few days."
    ]
  },
  {
    id: "data-history",
    categoryId: "data-safety",
    title: "Backup history",
    summary: "See your cloud restore points.",
    whatItDoes:
      "Backup history lists your recent cloud backups, newest first, with the date and what each contains.",
    whyYouNeedIt:
      "You can pick the right point in time to go back to.",
    whereToFind: "Settings tab, Backup section, the Backup history list.",
    steps: [
      "Open Settings, then Backup, and scroll to Backup history.",
      "Each row is labelled MANUAL (you made it) or AUTO (made by the app).",
      "Each row shows the date and the number of transactions and payments it holds.",
      "Tap Refresh to reload the list."
    ],
    notes: [
      "The cards above show how many transactions, payment records and cloud backups you have.",
      "If the list does not load, check your connection and tap Refresh."
    ]
  },
  {
    id: "data-restore",
    categoryId: "data-safety",
    title: "Restoring a backup safely",
    summary: "Bring back an earlier copy of your data.",
    whatItDoes:
      "Restoring replaces what is in the app now with the contents of a backup.",
    whyYouNeedIt:
      "It recovers your records after a mistake or on a new phone.",
    whereToFind: "Settings tab, Backup section: Restore on a history row, or Restore backup for a file.",
    steps: [
      "Open Settings and choose Backup.",
      "To use a cloud backup, tap Restore on the row you want.",
      "To use a file, tap Restore backup and choose the backup file.",
      "Read the preview carefully (see the next tutorial).",
      "Tap Restore to confirm, or cancel to change nothing."
    ],
    notes: [
      "A restore replaces your current data. Anything added after the backup was made will not be there.",
      "For a cloud restore, your current data is saved as a safety backup first.",
      "Restoring from a file returns you to the Home tab when it finishes.",
      "If a backup is damaged, MaxLedger shows a message and does not restore it."
    ]
  },
  {
    id: "data-restore-preview",
    categoryId: "data-safety",
    title: "Understanding the restore preview",
    summary: "Check what a backup contains before you restore it.",
    whatItDoes:
      "Before anything is replaced, MaxLedger shows what is inside the backup and what it will replace.",
    whyYouNeedIt:
      "You can make sure it is the right backup before committing.",
    whereToFind: "It appears in the confirmation box after you tap Restore.",
    steps: [
      "Check the first line for the date the backup was made, if known.",
      "Read the list of what it holds: transactions, pending payments, categories and budgets. Events, team members, recurring entries and UPI accounts are listed when present.",
      "Look for a warning about damaged records that will be skipped.",
      "The last line compares with now: It replaces what you have now, with your current transaction and pending payment counts.",
      "If it looks right, tap Restore. If not, cancel."
    ],
    example:
      "A backup with 800 transactions replacing 1,200 current ones means 400 newer entries would be lost. Cancel and pick a newer backup instead.",
    notes: [
      "Damaged records are skipped, and the number skipped is shown after the restore."
    ]
  },
  {
    id: "data-security",
    categoryId: "data-safety",
    title: "How your account and data are protected",
    summary: "What the Security section tells you.",
    whatItDoes:
      "The Security section explains how your data is protected and lets you manage the app lock.",
    whyYouNeedIt:
      "You can confirm who is signed in and whether your backups are up to date.",
    whereToFind: "Settings tab, Security section.",
    steps: [
      "Open Settings and choose Security.",
      "Sign-in shows your Google account, with a Verified badge when it is verified.",
      "Where your data lives explains that it is kept on this phone and in your cloud account, private to your sign-in.",
      "Last backup file shows how long ago you saved a backup file. You see Back up soon when it is overdue.",
      "App lock is covered in the next tutorial.",
      "Crash reports appear in the installed Android app and can be turned on or off."
    ],
    notes: [
      "Crash reports send a short error note if the app crashes so problems can be fixed."
    ]
  },
  {
    id: "data-app-lock",
    categoryId: "data-safety",
    title: "PIN and fingerprint lock",
    summary: "Ask for a PIN or fingerprint when the app opens.",
    whatItDoes:
      "App lock asks for your PIN or fingerprint when MaxLedger opens or when you return to it.",
    whyYouNeedIt:
      "Anyone who picks up your phone cannot read your finances.",
    whereToFind: "Settings tab, Security section, App lock.",
    steps: [
      "Open Settings, then Security, and find App lock.",
      "Tap Set a PIN, enter a PIN of 4 to 6 digits and confirm it, then tap Save PIN.",
      "If your device supports it, tap Use fingerprint and scan to turn it on.",
      "Under Lock the app, choose Immediately, After 1 minute, After 5 minutes or After 15 minutes.",
      "Use Change PIN to pick a new PIN, or Turn off to remove the lock."
    ],
    notes: [
      "Fingerprint appears only on devices that support it and have a fingerprint set up in the phone's settings.",
      "You can use a fingerprint only, with no PIN, or both.",
      "After too many wrong PIN tries you must wait a few seconds.",
      "Turning the lock off asks for your current PIN or fingerprint."
    ]
  },

  // ---------------------------------------------------------------- Settings and Account
  {
    id: "settings-overview",
    categoryId: "settings-account",
    title: "What each Settings section does",
    summary: "A quick tour of Settings.",
    whatItDoes:
      "Settings brings backup, reminders, security and your account into one place.",
    whyYouNeedIt:
      "You know where to go when you need to protect your data or change how MaxLedger behaves.",
    whereToFind: "Settings tab.",
    steps: [
      "Help & Tutorials at the top opens this Help Center.",
      "Backup shows your cloud storage use, creates backups and restores them.",
      "Reminders sets up notifications. It appears only in the installed Android app.",
      "Security shows how your data is protected and manages the app lock.",
      "Account shows who is signed in and lets you sign out or delete the account."
    ],
    notes: [
      "Tap a section name to switch between them."
    ]
  },
  {
    id: "settings-account",
    categoryId: "settings-account",
    title: "Account settings",
    summary: "Sign out or delete your account.",
    whatItDoes:
      "Shows the Google account you are signed in with and offers Sign out and Delete account.",
    whyYouNeedIt:
      "You can switch accounts or remove your data completely.",
    whereToFind: "Settings tab, Account section.",
    steps: [
      "Open Settings and choose Account.",
      "Tap Sign out and confirm. Your data stays saved in the cloud and on this device.",
      "To remove everything, tap Delete account.",
      "Read the warning and tap Continue, then confirm again.",
      "Sign in with Google once more when asked to confirm it is you."
    ],
    notes: [
      "Delete account permanently removes your transactions, pending payments, budgets, events, every cloud backup and the copy on this device. It cannot be undone.",
      "Save a backup file first if you may want the data again.",
      "If you cancel the Google sign-in, nothing is deleted."
    ]
  },
  {
    id: "settings-reminders",
    categoryId: "settings-account",
    title: "Reminder settings",
    summary: "Get notifications for payments and recurring entries.",
    whatItDoes:
      "Reminders send phone notifications for payments that are due and recurring entries that are due or waiting.",
    whyYouNeedIt:
      "You follow up on time without checking the app every day.",
    whereToFind: "Settings tab, Reminders section. It is available only in the installed Android app.",
    steps: [
      "Open Settings and choose Reminders.",
      "Under Payment reminders, tap Turn on. You get a notification at 9 AM on the due date and again the next morning if the payment is still unpaid.",
      "Under Recurring entry reminders, tap Turn on. You are notified at 9 AM on the due date, and the next morning if it is still waiting.",
      "Choose Also remind me: Only on the due date, 1 day before or 3 days before.",
      "Tap Turn off to stop either kind."
    ],
    notes: [
      "If notifications are blocked, allow them for MaxLedger in your phone's app settings and try again.",
      "Open the app now and then so reminders stay up to date.",
      "Automatic recurring entries are added when you open the app."
    ]
  },
  {
    id: "settings-storage",
    categoryId: "settings-account",
    title: "Storage information",
    summary: "See how full your cloud storage is.",
    whatItDoes:
      "The Cloud storage card shows how much of the cloud limit your data uses.",
    whyYouNeedIt:
      "It warns you before syncing could stop.",
    whereToFind: "Settings tab, Backup section, at the top.",
    steps: [
      "Open Settings and choose Backup.",
      "Read the Cloud storage line, which shows the amount used, the limit and a percentage.",
      "Watch the bar. A note appears when it is getting full or almost full."
    ],
    notes: [
      "When almost full, cloud sync stops at 1,000 KB. Export a backup and archive old entries before then.",
      "Nothing is shown until your usage has been measured."
    ]
  }
];
