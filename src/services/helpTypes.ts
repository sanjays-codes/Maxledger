/** Icon names the Help Center can show. Mapped to real icons in HelpCenter.tsx. */
export type HelpIconName =
  | "rocket"
  | "transactions"
  | "pending"
  | "distribution"
  | "budgets"
  | "recurring"
  | "categories"
  | "analytics"
  | "security"
  | "settings";

export interface HelpCategory {
  id: string;
  title: string;
  summary: string;
  icon: HelpIconName;
}

export interface HelpTutorial {
  /** Lowercase letters, digits and hyphens. Never change an id once shipped. */
  id: string;
  categoryId: string;
  title: string;
  /** One line shown in lists. */
  summary: string;
  whatItDoes: string;
  whyYouNeedIt: string;
  whereToFind: string;
  steps: string[];
  example?: string;
  notes?: string[];
}
