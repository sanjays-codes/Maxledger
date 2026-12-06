import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, FileText, Tag, Users, X } from "lucide-react";
import EmojiPicker from "./EmojiPicker";
import EmptyState from "./EmptyState";
import MoneyText from "./MoneyText";
import { useBackClose } from "../hooks/useBackClose";
import {
  categoryNames,
  clearCategoryOnEvents,
  countEventsByCategory,
  CUSTOM_OPTION,
  matchesCategoryFilter,
  MAX_CATEGORY_LENGTH,
  NO_CATEGORY,
  renameCategoryOnEvents,
  resolveCategory,
} from "../services/eventCategories";
import { exportCashDistributionExcel, fileSafe } from "../services/excel";
import {
  scopeEventsInPeriod,
  type ExportScopeMode,
} from "../services/cashExportScope";
import { saveFileToDevice } from "../services/files";
import { savePdfDocument } from "../services/pdf";
import {
  drawCashDistributionReport,
  drawEventReceipt,
  drawPaymentReceipt,
} from "../services/pdfDocuments";
import {
  buildCashDistributionReportHtml,
  buildEventReceiptHtml,
  buildPaymentReceiptHtml,
  eventReceiptReference,
  paymentReceiptReference,
} from "../services/cashDocuments";
import {
  eventAllocated,
  eventPaid,
  eventPending,
  eventStatus,
  memberPaid,
  memberPending,
  memberStatus,
  statusLabel,
  type PaymentFilter,
} from "../services/distributionMath";
import { emojiFor, labelWithEmoji } from "../services/emoji";
import { formatDate, formatTime12, money, today } from "../services/format";
import {
  computePeriodRange,
  eventsInRange,
  type PeriodMode,
  type PeriodValues,
} from "../services/periodRange";
import type {
  CashDistribution,
  DistributionMember,
  DistributionPayment,
  EventCategory,
  PendingPayment,
  TeamMember,
  Transaction,
} from "../types";
import { isReducedMotion } from "../services/motionPref";
import { SHEET_OUT_MS } from "../services/motionTimings";
import EventProfit from "./EventProfit";
import EventCompare from "./EventCompare";
import { confirmAction } from "../services/confirm";
import { showToast } from "../services/toast";

interface Props {
  distributions: CashDistribution[];
  teamMembers: TeamMember[];
  eventCategories: EventCategory[];
  onCategoriesChange: (
    categories: EventCategory[],
    distributions: CashDistribution[]
  ) => void;
  onDistributionsChange: (items: CashDistribution[]) => void;
  onTeamMembersChange: (items: TeamMember[]) => void;
  /** Customer payments, so an event can be linked to the money it earned. */
  pendingPayments: PendingPayment[];
  onPendingPaymentsChange: (items: PendingPayment[]) => void;
  /** Ledger transactions, for expenses linked to an event. */
  transactions: Transaction[];
  expenseCategories: string[];
  onAddEventExpense: (expense: Transaction) => void;
}

type SplitMode = "equal" | "custom";
type ReportTab = "events" | "members";

const makeId = () => crypto.randomUUID();

/** Chip tone per payment status. Each chip also has a word and a mark. */
const CX_TONE = {
  paid: "mx-badge--ok",
  partial: "mx-badge--info",
  unpaid: "mx-badge--warn",
  all: ""
} as const;

export default function CashDistribution({
  distributions,
  teamMembers,
  eventCategories,
  onCategoriesChange,
  onDistributionsChange,
  onTeamMembersChange,
  pendingPayments,
  onPendingPaymentsChange,
  transactions,
  expenseCategories,
  onAddEventExpense,
}: Props) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [eventName, setEventName] = useState("");
  const [eventDate, setEventDate] = useState(today());
  const [location, setLocation] = useState("");
  const [category, setCategory] = useState("");
  const [customCategory, setCustomCategory] = useState("");
  const [inTime, setInTime] = useState("");
  const [outTime, setOutTime] = useState("");
  const [notes, setNotes] = useState("");

  const [split, setSplit] = useState<SplitMode>("equal");
  const [total, setTotal] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [amounts, setAmounts] = useState<Record<string, string>>({});

  const [newMemberName, setNewMemberName] = useState("");
  const [memberSearch, setMemberSearch] = useState("");
  const [editingTeamMemberId, setEditingTeamMemberId] =
    useState<string | null>(null);
  const [teamMemberEditName, setTeamMemberEditName] = useState("");

  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);
  const [moreMenuEventId, setMoreMenuEventId] = useState<string | null>(null);
  const [eventSearch, setEventSearch] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [filterDate, setFilterDate] = useState("");
  const [paymentFilter, setPaymentFilter] =
    useState<PaymentFilter>("all");
  const [teamFilter, setTeamFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");

  const [exportMode, setExportMode] = useState<ExportScopeMode>("all");
  // "By period" export: its own Day / Month / Year / Custom range choice, so
  // changing it never moves the Period Summary above.
  // "all" exports every date; the other choices narrow the export to that period.
  const [exportPeriodChoice, setExportPeriodChoice] = useState<"all" | PeriodMode>("all");
  const exportPeriodMode: PeriodMode = exportPeriodChoice === "all" ? "monthly" : exportPeriodChoice;
  const [exportDay, setExportDay] = useState(today());
  const [exportMonth, setExportMonth] = useState(today().slice(0, 7));
  const [exportYear, setExportYear] = useState(today().slice(0, 4));
  const [exportFrom, setExportFrom] = useState(`${today().slice(0, 7)}-01`);
  const [exportTo, setExportTo] = useState(today());
  const [exportCategories, setExportCategories] = useState<string[]>([]);
  const [exportMemberId, setExportMemberId] = useState("");

  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryEmoji, setNewCategoryEmoji] = useState("");
  const [categorySearch, setCategorySearch] = useState("");
  const [editingCategoryId, setEditingCategoryId] =
    useState<string | null>(null);
  const [categoryEditName, setCategoryEditName] = useState("");
  const [categoryEditEmoji, setCategoryEditEmoji] = useState("");
  const [eventSort, setEventSort] = useState("pendingFirst");

  const [paymentEventId, setPaymentEventId] = useState<string | null>(null);
  const [paymentMemberId, setPaymentMemberId] = useState<string | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(today());
  const [paymentNote, setPaymentNote] = useState("");
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [paymentClosing, setPaymentClosing] = useState(false);
  const [paymentError, setPaymentError] = useState("");
  const paymentCloseTimer = useRef<number | undefined>(undefined);
  // True once the person changes anything: a tap on the dim area then keeps the sheet open.
  const paymentDirty = useRef(false);
  const paymentSheetRef = useRef<HTMLFormElement>(null);

  /**
   * Closes the Record Payment sheet. Saved data is never held back: by the time
   * this runs the payment is already in state. Only the 160 ms exit plays
   * (faster than the 280 ms open); with reduced motion the sheet goes at once.
   */
  function closePayment() {
    if (paymentCloseTimer.current !== undefined) return;

    paymentDirty.current = false;

    const finish = () => {
      paymentCloseTimer.current = undefined;
      setPaymentClosing(false);
      setPaymentOpen(false);
      setPaymentError("");
      setPaymentEventId(null);
      setPaymentMemberId(null);
      setPaymentAmount("");
      setPaymentNote("");
    };

    if (isReducedMotion()) {
      finish();
      return;
    }

    setPaymentClosing(true);
    paymentCloseTimer.current = window.setTimeout(finish, SHEET_OUT_MS);
  }

  // While the sheet is open: focus moves into it (amount selected), the page
  // behind does not scroll, Escape closes it, Tab stays inside it, and focus
  // goes back to the Pay button when it closes.
  useEffect(() => {
    if (!paymentOpen) return;

    const opener = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;

    document.body.style.overflow = "hidden";

    const amountField =
      paymentSheetRef.current?.querySelector<HTMLInputElement>("#cash-payment-amount");

    if (amountField) {
      amountField.focus({ preventScroll: true });
      amountField.select();
    } else {
      paymentSheetRef.current?.focus({ preventScroll: true });
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closePayment();
        return;
      }

      const sheet = paymentSheetRef.current;

      if (event.key !== "Tab" || !sheet) return;

      const focusable = Array.from(
        sheet.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled)")
      );

      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey && (active === first || active === sheet)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;

      if (opener && opener.isConnected) opener.focus({ preventScroll: true });
    };
    // closePayment only uses setters and refs, so it never goes stale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paymentOpen]);

  // Never leave an exit timer behind if the screen unmounts.
  useEffect(() => {
    return () => {
      if (paymentCloseTimer.current !== undefined) {
        window.clearTimeout(paymentCloseTimer.current);
      }
    };
  }, []);

  // The phone's Back button closes the payment sheet, then the event form.
  useBackClose(formOpen, resetForm);
  useBackClose(paymentOpen, closePayment);

  const [reportTab, setReportTab] = useState<ReportTab>("events");
  const [periodMode, setPeriodMode] = useState<PeriodMode>("monthly");
  const [selectedMonth, setSelectedMonth] = useState(today().slice(0, 7));
  const [selectedYear, setSelectedYear] = useState(today().slice(0, 4));
  const [selectedDay, setSelectedDay] = useState(today());
  const [customFrom, setCustomFrom] = useState(`${today().slice(0, 7)}-01`);
  const [customTo, setCustomTo] = useState(today());
  const [reportSearch, setReportSearch] = useState("");

  const stats = useMemo(() => ({
    allocated: distributions.reduce(
      (sum, event) => sum + eventAllocated(event), 0
    ),
    paid: distributions.reduce(
      (sum, event) => sum + eventPaid(event), 0
    ),
    pending: distributions.reduce(
      (sum, event) => sum + eventPending(event), 0
    ),
  }), [distributions]);

  const periodRange = useMemo(
    () =>
      computePeriodRange(periodMode, {
        day: selectedDay,
        month: selectedMonth,
        year: selectedYear,
        from: customFrom,
        to: customTo,
      }),
    [periodMode, selectedDay, selectedMonth, selectedYear, customFrom, customTo]
  );

  const periodEvents = useMemo(
    () => eventsInRange(distributions, periodRange),
    [distributions, periodRange]
  );

    const periodPayments = useMemo(
    () => periodEvents.flatMap((event) =>
      event.members.flatMap((member) =>
        (member.payments || []).map((payment) => ({
          eventName: event.eventName,
          memberName: member.memberName,
          amount: payment.amount,
          paidDate: payment.paidDate,
          referenceNote: payment.referenceNote || "",
        }))
      )
    ),
    [periodEvents]
  );

  const periodSummary = useMemo(() => ({
    allocated: periodEvents.reduce(
      (sum, event) => sum + eventAllocated(event), 0
    ),
    pending: periodEvents.reduce(
      (sum, event) => sum + eventPending(event), 0
    ),
    paid: periodEvents.reduce(
      (sum, event) => sum + eventPaid(event), 0
    ),
    eventCount: periodEvents.length,
  }), [periodEvents]);
  
  const categoryChoices = useMemo(
    () => categoryNames(eventCategories),
    [eventCategories]
  );

  // The category name with its emoji, for dropdowns. The saved value stays the plain name.
  const categoryLabel = (name: string) => labelWithEmoji(name, eventCategories);

  const activeFilters: { key: string; label: string; clear: () => void }[] = [];

  if (eventSearch.trim()) {
    activeFilters.push({
      key: "search",
      label: `Search: ${eventSearch.trim()}`,
      clear: () => setEventSearch(""),
    });
  }
  if (filterDate) {
    activeFilters.push({
      key: "date",
      label: `Date: ${formatDate(filterDate)}`,
      clear: () => setFilterDate(""),
    });
  }
  if (paymentFilter !== "all") {
    activeFilters.push({
      key: "status",
      label: `Status: ${statusLabel(paymentFilter)}`,
      clear: () => setPaymentFilter("all"),
    });
  }
  if (teamFilter !== "all") {
    activeFilters.push({
      key: "team",
      label: `Member: ${teamMembers.find((m) => m.id === teamFilter)?.name || "Unknown"}`,
      clear: () => setTeamFilter("all"),
    });
  }
  if (categoryFilter !== "all") {
    activeFilters.push({
      key: "category",
      label: `Category: ${categoryFilter === NO_CATEGORY ? "No category" : categoryFilter}`,
      clear: () => setCategoryFilter("all"),
    });
  }

  function clearAllFilters() {
    setEventSearch("");
    setFilterDate("");
    setPaymentFilter("all");
    setTeamFilter("all");
    setCategoryFilter("all");
  }

  const categoryCounts = useMemo(
    () => countEventsByCategory(distributions),
    [distributions]
  );

  // People who can be picked for a member export: the current team plus
  // anyone who still appears in event history after being removed.
  const exportMemberOptions = useMemo(() => {
    const people = new Map<string, string>();

    teamMembers.forEach((person) => people.set(person.id, person.name));

    distributions.forEach((event) =>
      event.members.forEach((member) => {
        if (!people.has(member.teamMemberId)) {
          people.set(member.teamMemberId, member.memberName);
        }
      })
    );

    return Array.from(people, ([id, name]) => ({ id, name })).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
  }, [teamMembers, distributions]);

  const exportPeriodValues = useMemo<PeriodValues>(
    () => ({
      day: exportDay,
      month: exportMonth,
      year: exportYear,
      from: exportFrom,
      to: exportTo,
    }),
    [exportDay, exportMonth, exportYear, exportFrom, exportTo]
  );

  const exportPeriodRange = useMemo(
    () => computePeriodRange(exportPeriodMode, exportPeriodValues),
    [exportPeriodMode, exportPeriodValues]
  );

  const exportSelection = useMemo(
    () =>
      scopeEventsInPeriod(
        distributions,
        {
          mode: exportMode,
          category: "",
          categories: exportCategories,
          memberId: exportMemberId,
          memberName: exportMemberOptions.find(
            (person) => person.id === exportMemberId
          )?.name,
        },
        exportPeriodChoice === "all" ? null : exportPeriodRange
      ),
    [
      distributions,
      exportMode,
      exportPeriodChoice,
      exportPeriodRange,
      exportCategories,
      exportMemberId,
      exportMemberOptions,
    ]
  );

  const exportPeriodInvalid =
    exportPeriodChoice !== "all" && exportPeriodRange.invalid;

  const exportNeedsChoice =
    (exportMode === "category" && exportCategories.length === 0) ||
    (exportMode === "member" && !exportMemberId) ||
    exportPeriodInvalid;

  function runExport(kind: "excel" | "pdf" | "csv") {
    if (exportNeedsChoice) {
      showToast(
        exportPeriodInvalid
          ? `Choose a valid ${exportPeriodChoice === "custom" ? "date range" : "period"} to export.`
          : exportMode === "category"
            ? "Pick at least one category to export."
            : "Pick a team member to export."
      );
      return;
    }

    if (exportSelection.events.length === 0) {
      showToast("No events match this selection.");
      return;
    }

    const { events, label } = exportSelection;

    if (kind === "excel") {
      void exportCashDistributionExcel(events, label);
    } else if (kind === "pdf") {
      void exportPDF(events, label);
    } else {
      void exportCSV(events, label);
    }
  }

  const filteredEvents = useMemo(
    () => distributions.filter((event) => {
      const query = eventSearch.trim().toLowerCase();

      const matchesName =
        !query ||
        event.eventName.toLowerCase().includes(query) ||
        (event.location || "").toLowerCase().includes(query) ||
        (event.category || "").toLowerCase().includes(query);

      const matchesDate =
        !filterDate || event.eventAttendedDate === filterDate;

      const matchesStatus =
        paymentFilter === "all" ||
        eventStatus(event) === paymentFilter;

      const matchesTeam =
        teamFilter === "all" ||
        event.members.some(
          (member) => member.teamMemberId === teamFilter
        );

      const matchesCategory = matchesCategoryFilter(event, categoryFilter);

      return (
        matchesName &&
        matchesDate &&
        matchesStatus &&
        matchesTeam &&
        matchesCategory
      );
    }),
    [
      distributions,
      eventSearch,
      filterDate,
      paymentFilter,
      teamFilter,
      categoryFilter,
    ]
  );

  const sortedEvents = useMemo(() => {
    const items = [...filteredEvents];

    switch (eventSort) {
      case "pendingFirst":
        return items.sort((a, b) => {
          const aOpen = eventPending(a) > 0.009 ? 1 : 0;
          const bOpen = eventPending(b) > 0.009 ? 1 : 0;
          if (aOpen !== bOpen) return bOpen - aOpen;
          return (b.eventAttendedDate || "").localeCompare(
            a.eventAttendedDate || ""
          );
        });

      case "oldest":
        return items.sort((a, b) =>
          (a.eventAttendedDate || "").localeCompare(
            b.eventAttendedDate || ""
          )
        );

      case "pending":
        return items.sort(
          (a, b) => eventPending(b) - eventPending(a)
        );

      case "paid":
        return items.sort(
          (a, b) => eventPaid(b) - eventPaid(a)
        );

      default:
        return items.sort((a, b) =>
          (b.eventAttendedDate || "").localeCompare(
            a.eventAttendedDate || ""
          )
        );
    }
  }, [filteredEvents, eventSort]);


  const memberReports = useMemo(
    () => teamMembers.map((person) => {
      const rows = distributions.flatMap((event) =>
        event.members
          .filter((member) => member.teamMemberId === person.id)
          .map((member) => ({
            event: event.eventName,
            date: event.eventAttendedDate,
            allocated: member.allocatedAmount,
            paid: memberPaid(member),
            pending: memberPending(member),
          }))
      );

      return {
        ...person,
        rows,
        eventCount: rows.length,
        allocated: rows.reduce((sum, row) => sum + row.allocated, 0),
        paid: rows.reduce((sum, row) => sum + row.paid, 0),
        pending: rows.reduce((sum, row) => sum + row.pending, 0),
      };
    }),
    [teamMembers, distributions]
  );

  const filteredMemberReports = memberReports.filter((member) =>
    member.name.toLowerCase().includes(reportSearch.toLowerCase())
  );

  function resetForm() {
    setFormOpen(false);
    setEditingId(null);
    setEventName("");
    setEventDate(today());
    setLocation("");
    setCategory("");
    setCustomCategory("");
    setInTime("");
    setOutTime("");
    setNotes("");
    setSplit("equal");
    setTotal("");
    setSelected([]);
    setAmounts({});
    setNewMemberName("");
    setMemberSearch("");
  }

  function startNew() {
    resetForm();
    setFormOpen(true);
  }

  function toggleMember(id: string) {
    setSelected((previous) =>
      previous.includes(id)
        ? previous.filter((item) => item !== id)
        : [...previous, id]
    );
  }

  function addTeamMember() {
    const name = newMemberName.trim();
    if (!name) return;

    if (teamMembers.some(
      (member) => member.name.toLowerCase() === name.toLowerCase()
    )) {
      showToast("This team member already exists.");
      return;
    }

    const now = Date.now();

    const member: TeamMember = {
      id: makeId(),
      name,
      createdAt: now,
      updatedAt: now,
    };

    onTeamMembersChange([...teamMembers, member]);
    setSelected((previous) => [...previous, member.id]);
    setNewMemberName("");
  }

  function saveTeamMemberEdit(id: string) {
    const name = teamMemberEditName.trim();
    if (!name) return;

    if (teamMembers.some(
      (member) =>
        member.id !== id &&
        member.name.toLowerCase() === name.toLowerCase()
    )) {
      showToast("Another team member already has that name.");
      return;
    }

    onTeamMembersChange(teamMembers.map((member) =>
      member.id === id
        ? { ...member, name, updatedAt: Date.now() }
        : member
    ));

    setEditingTeamMemberId(null);
    setTeamMemberEditName("");
  }

  async function deleteTeamMember(id: string) {
    const member = teamMembers.find((item) => item.id === id);
    if (!member) return;

    if (!(await confirmAction(
      `Delete ${member.name} from the team list? Existing event history will remain.`,
      { title: "Delete team member", confirmLabel: "Delete", danger: true }
    ))) return;

    onTeamMembersChange(
      teamMembers.filter((item) => item.id !== id)
    );

    setSelected((previous) =>
      previous.filter((item) => item !== id)
    );
  }

  function addCategory() {
    const name = newCategoryName.trim().replace(/\s+/g, " ");
    if (!name) return;

    if (name.length > MAX_CATEGORY_LENGTH) {
      showToast(`Category names can be up to ${MAX_CATEGORY_LENGTH} characters.`);
      return;
    }

    if (eventCategories.some(
      (item) => item.name.toLowerCase() === name.toLowerCase()
    )) {
      showToast("This category already exists.");
      return;
    }

    const now = Date.now();

    onCategoriesChange(
      [
        ...eventCategories,
        {
          id: makeId(),
          name,
          emoji: newCategoryEmoji || undefined,
          createdAt: now,
          updatedAt: now
        }
      ],
      distributions
    );
    setNewCategoryName("");
    setNewCategoryEmoji("");
  }

  function saveCategoryEdit(id: string) {
    const name = categoryEditName.trim().replace(/\s+/g, " ");
    const current = eventCategories.find((item) => item.id === id);
    if (!name || !current) return;

    if (name.length > MAX_CATEGORY_LENGTH) {
      showToast(`Category names can be up to ${MAX_CATEGORY_LENGTH} characters.`);
      return;
    }

    if (eventCategories.some(
      (item) => item.id !== id && item.name.toLowerCase() === name.toLowerCase()
    )) {
      showToast("Another category already has that name.");
      return;
    }

    const now = Date.now();

    onCategoriesChange(
      eventCategories.map((item) =>
        item.id === id ? { ...item, name, emoji: categoryEditEmoji, updatedAt: now } : item
      ),
      renameCategoryOnEvents(distributions, current.name, name, now)
    );

    if (categoryFilter.toLowerCase() === current.name.toLowerCase()) {
      setCategoryFilter(name);
    }

    setEditingCategoryId(null);
    setCategoryEditName("");
    setCategoryEditEmoji("");
  }

  async function deleteCategory(id: string) {
    const item = eventCategories.find((entry) => entry.id === id);
    if (!item) return;

    const used = categoryCounts.get(item.name.toLowerCase()) || 0;

    if (!(await confirmAction(
      used > 0
        ? `Delete the "${item.name}" category? ${used} event${used === 1 ? "" : "s"} will become uncategorised. The events and their payments are kept.`
        : `Delete the "${item.name}" category?`,
      { title: "Delete category", confirmLabel: "Delete", danger: true }
    ))) return;

    onCategoriesChange(
      eventCategories.filter((entry) => entry.id !== id),
      clearCategoryOnEvents(distributions, item.name, Date.now())
    );

    if (categoryFilter.toLowerCase() === item.name.toLowerCase()) {
      setCategoryFilter("all");
    }

    if (category.toLowerCase() === item.name.toLowerCase()) {
      setCategory("");
    }
  }

  function openEditEvent(event: CashDistribution) {
    setEditingId(event.id);
    setEventName(event.eventName);
    setEventDate(event.eventAttendedDate || today());
    setLocation(event.location || "");
    setCategory(event.category || "");
    setCustomCategory("");
    setInTime(event.inTime || "");
    setOutTime(event.outTime || "");
    setNotes(event.notes || "");

    setSelected(
      event.members.map((member) => member.teamMemberId)
    );

    setAmounts(Object.fromEntries(
      event.members.map((member) => [
        member.teamMemberId,
        String(member.allocatedAmount),
      ])
    ));

    setTotal(String(eventAllocated(event)));
    setSplit("custom");
    setFormOpen(true);
  }

  // In Custom Amount mode the total is always the sum of the member amounts,
  // so adding or changing a person never causes a mismatch.
  const customTotal = useMemo(
    () => Math.round(
      selected.reduce((sum, id) => sum + (Number(amounts[id]) || 0), 0) * 100
    ) / 100,
    [selected, amounts]
  );

  function saveEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!eventName.trim()) {
      showToast("Enter an event name.");
      return;
    }

    if (!eventDate) {
      showToast("Choose the event date.");
      return;
    }

    if (category === CUSTOM_OPTION && !customCategory.trim()) {
      showToast("Enter a name for the custom category, or pick another one.");
      return;
    }

    if (selected.length === 0) {
      showToast("Select at least one team member.");
      return;
    }

    const totalValue = Number(total);
    const allocationAmounts: Record<string, number> = {};

    if (split === "equal") {
      if (!total.trim() || !Number.isFinite(totalValue) || totalValue <= 0) {
        showToast("Enter a valid total amount for equal split.");
        return;
      }

      const each =
        Math.floor((totalValue / selected.length) * 100) / 100;

      const remainder =
        Math.round((totalValue - each * selected.length) * 100) / 100;

      selected.forEach((id, index) => {
        allocationAmounts[id] = each + (index === 0 ? remainder : 0);
      });
    } else {
      for (const id of selected) {
        const value = Number(amounts[id]);

        if (
          !amounts[id]?.trim() ||
          !Number.isFinite(value) ||
          value < 0
        ) {
          showToast("Enter a valid allocation for each selected member.");
          return;
        }

        allocationAmounts[id] = value;
      }

    }

    const existing = editingId
      ? distributions.find((item) => item.id === editingId)
      : undefined;

    const members: DistributionMember[] = selected.map((id) => {
      const oldMember = existing?.members.find(
        (member) => member.teamMemberId === id
      );

      const person = teamMembers.find((member) => member.id === id);

      return {
        id: oldMember?.id || makeId(),
        teamMemberId: id,
        memberName:
          person?.name || oldMember?.memberName || "Unknown member",
        allocatedAmount: Math.round(
          (allocationAmounts[id] || 0) * 100
        ) / 100,
        payments: oldMember?.payments || [],
      };
    });

    const now = Date.now();

    const savedEvent: CashDistribution = {
      id: editingId || makeId(),
      eventName: eventName.trim(),
      eventAttendedDate: eventDate,
      location: location.trim() || undefined,
      category: resolveCategory(category, customCategory, categoryChoices),
      inTime: inTime || undefined,
      outTime: outTime || undefined,
      members,
      notes: notes.trim() || undefined,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    if (existing) {
      onDistributionsChange(distributions.map((item) =>
        item.id === existing.id ? savedEvent : item
      ));
    } else {
      onDistributionsChange([savedEvent, ...distributions]);
    }

    resetForm();
  }

  function duplicateEvent(event: CashDistribution) {
    const now = Date.now();

    const copy: CashDistribution = {
      ...event,
      id: makeId(),
      eventName: `${event.eventName} (Copy)`,
      createdAt: now,
      updatedAt: now,
      members: event.members.map((member) => ({
        ...member,
        id: makeId(),
        payments: [],
      })),
    };

    onDistributionsChange([copy, ...distributions]);
    setExpandedEventId(copy.id);
  }

  // No confirm dialog: the app shows an "Undo" toast for a few seconds instead.
  function deleteEvent(id: string) {
    const event = distributions.find((item) => item.id === id);
    if (!event) return;

    onDistributionsChange(
      distributions.filter((item) => item.id !== id)
    );

    if (expandedEventId === id) setExpandedEventId(null);
  }

  function openPayment(
    event: CashDistribution,
    member: DistributionMember
  ) {
    if (paymentCloseTimer.current !== undefined) {
      window.clearTimeout(paymentCloseTimer.current);
      paymentCloseTimer.current = undefined;
    }

    paymentDirty.current = false;
    setPaymentClosing(false);
    setPaymentError("");
    setPaymentEventId(event.id);
    setPaymentMemberId(member.id);
    setPaymentAmount(String(memberPending(member)));
    setPaymentDate(today());
    setPaymentNote("");
    setPaymentOpen(true);
  }

  /** The same two rules savePayment always had, shown under the field instead of a toast. */
  function paymentAmountMessage(raw: string): string {
    const amount = Number(raw);

    if (!raw.trim() || !Number.isFinite(amount) || amount <= 0) {
      return "Enter a valid payment amount.";
    }

    const member = distributions
      .find((item) => item.id === paymentEventId)
      ?.members.find((item) => item.id === paymentMemberId);

    if (member && amount > memberPending(member) + 0.01) {
      return `Payment cannot exceed the pending amount (${money(memberPending(member))}).`;
    }

    return "";
  }

  function savePayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const amount = Number(paymentAmount);

    if (!paymentEventId || !paymentMemberId) {
      showToast("Enter a valid payment amount.");
      return;
    }

    const amountMessage = paymentAmountMessage(paymentAmount);

    if (amountMessage) {
      setPaymentError(amountMessage);
      paymentSheetRef.current
        ?.querySelector<HTMLInputElement>("#cash-payment-amount")
        ?.focus();
      return;
    }

    const distribution = distributions.find(
      (item) => item.id === paymentEventId
    );

    const member = distribution?.members.find(
      (item) => item.id === paymentMemberId
    );

    if (!distribution || !member) return;

    const payment: DistributionPayment = {
      id: makeId(),
      amount: Math.round(amount * 100) / 100,
      paidDate: paymentDate,
      referenceNote: paymentNote.trim() || undefined,
      createdAt: Date.now(),
    };

    onDistributionsChange(distributions.map((item) =>
      item.id !== distribution.id
        ? item
        : {
            ...item,
            updatedAt: Date.now(),
            members: item.members.map((currentMember) =>
              currentMember.id === member.id
                ? {
                    ...currentMember,
                    payments: [
                      ...(currentMember.payments || []),
                      payment,
                    ],
                  }
                : currentMember
            ),
          }
    ));

    closePayment();
  }

  // No confirm dialog: the app shows an "Undo" toast for a few seconds instead.
  function deletePayment(
    eventId: string,
    memberId: string,
    paymentId: string
  ) {
    onDistributionsChange(distributions.map((event) =>
      event.id !== eventId
        ? event
        : {
            ...event,
            updatedAt: Date.now(),
            members: event.members.map((member) =>
              member.id !== memberId
                ? member
                : {
                    ...member,
                    payments: (member.payments || []).filter(
                      (payment) => payment.id !== paymentId
                    ),
                  }
            ),
          }
    ));
  }

  // Pay All records pending amounts as paid in MaxLedger.
  // It does not transfer money.
  async function payAllPendingMembers(event: CashDistribution) {
    const pendingMembers = event.members.filter(
      (member) => memberPending(member) > 0.009
    );

    if (pendingMembers.length === 0) {
      showToast("There are no pending payments for this event.");
      return;
    }

    const totalPending = pendingMembers.reduce(
      (sum, member) => sum + memberPending(member),
      0
    );

    if (!(await confirmAction(
      `Record ${money(totalPending)} as paid for all ${pendingMembers.length} pending team members?`,
      { title: "Record all payments", confirmLabel: "Record payments" }
    ))) return;

    const now = Date.now();

    const updatedEvent: CashDistribution = {
      ...event,
      updatedAt: now,
      members: event.members.map((member) => {
        const pending = memberPending(member);
        if (pending <= 0.009) return member;

        const payment: DistributionPayment = {
          id: makeId(),
          amount: Math.round(pending * 100) / 100,
          paidDate: today(),
          referenceNote: "Recorded using Pay All",
          createdAt: now,
        };

        return {
          ...member,
          payments: [...(member.payments || []), payment],
        };
      }),
    };

    onDistributionsChange(distributions.map((item) =>
      item.id === event.id ? updatedEvent : item
    ));

    showToast(
      `${money(totalPending)} recorded as paid for ${pendingMembers.length} team members.`
    );
  }
    // CSV export
  async function exportCSV(
    source: CashDistribution[] = distributions,
    label = "All events"
  ) {
    if (source.length === 0) {
      showToast("No cash distribution events to export for this selection.");
      return;
    }

    const headers = [
      "Event",
      "Event Date",
      "Location",
      "In Time",
      "Out Time",
      "Team Member",
      "Allocated Amount",
      "Paid Amount",
      "Pending Amount",
      "Payment Date",
      "Payment Amount",
      "Payment Note",
      "Status",
    ];

    const rows: string[][] = [];

    source.forEach((event) => {
      event.members.forEach((member) => {
        const payments = member.payments || [];

        if (payments.length === 0) {
          rows.push([
            event.eventName,
            event.eventAttendedDate || "",
            event.location || "",
            formatTime12(event.inTime),
            formatTime12(event.outTime),
            member.memberName,
            String(member.allocatedAmount),
            "0",
            String(memberPending(member)),
            "",
            "0",
            "",
            statusLabel(memberStatus(member)),
          ]);
        } else {
          payments.forEach((payment) => {
            rows.push([
              event.eventName,
              event.eventAttendedDate || "",
              event.location || "",
              formatTime12(event.inTime),
              formatTime12(event.outTime),
              member.memberName,
              String(member.allocatedAmount),
              String(memberPaid(member)),
              String(memberPending(member)),
              payment.paidDate || "",
              String(payment.amount),
              payment.referenceNote || "",
              statusLabel(memberStatus(member)),
            ]);
          });
        }
      });
    });

    const csvEscape = (value: string) =>
      `"${String(value).replace(/"/g, '""')}"`;

    const csvContent = [
      headers,
      ...rows,
    ]
      .map((row) => row.map(csvEscape).join(","))
      .join("\n");

    const fileContent = "\uFEFF" + csvContent;
    const fileName = `MaxLedger-Cash-Distribution-${fileSafe(label)}-${today()}.csv`;

    try {
      await saveFileToDevice(
        fileName,
        { text: fileContent },
        "text/csv;charset=utf-8"
      );
    } catch (error) {
      console.error("CSV export failed:", error);
      showToast("Unable to export CSV. Please try again.");
    }
  }

  // PDF export
  async function exportPDF(
    source: CashDistribution[] = distributions,
    label = "All events"
  ) {
    if (source.length === 0) {
      showToast("No cash distribution events to export for this selection.");
      return;
    }

    try {
      await savePdfDocument(
        `MaxLedger-Cash-Distribution-${fileSafe(label)}-${today()}.pdf`,
        "ledger",
        (writer) => drawCashDistributionReport(writer, source, label),
        () => buildCashDistributionReportHtml(source, label)
      );
    } catch (error) {
      console.error("PDF export failed:", error);
      showToast("Unable to create the PDF report. Please try again.");
    }
  }

  // Generate a standalone, branded receipt for an individual team-member payment.
  async function exportPaymentReceipt(
    event: CashDistribution,
    member: DistributionMember,
    payment: DistributionPayment
  ) {
    const receiptReference = paymentReceiptReference(payment);

    try {
      await savePdfDocument(
        `Receipt-${fileSafe(event.eventName)}-${receiptReference}.pdf`,
        "receipt",
        (writer) => drawPaymentReceipt(writer, event, member, payment),
        () => buildPaymentReceiptHtml(event, member, payment)
      );
    } catch (error) {
      console.error("Payment receipt export failed:", error);
      showToast("Unable to create the payment receipt. Please try again.");
    }
  }
  
  // Generate a complete receipt for an entire event.
  async function exportEventReceipt(event: CashDistribution) {
    const receiptReference = eventReceiptReference(event);

    try {
      await savePdfDocument(
        `Event-Receipt-${fileSafe(event.eventName)}-${receiptReference}.pdf`,
        "receipt",
        (writer) => drawEventReceipt(writer, event),
        () => buildEventReceiptHtml(event)
      );
    } catch (error) {
      console.error("Event receipt export failed:", error);
      showToast("Unable to create the event receipt. Please try again.");
    }
  }
    function getYearOptions() {
    const years = new Set<string>([today().slice(0, 4)]);

    distributions.forEach((event) => {
      if (event.eventAttendedDate) {
        years.add(event.eventAttendedDate.slice(0, 4));
      }

      event.members.forEach((member) => {
        (member.payments || []).forEach((payment) => {
          if (payment.paidDate) {
            years.add(payment.paidDate.slice(0, 4));
          }
        });
      });
    });

    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }

  function scrollToExport() {
    const reduce = isReducedMotion();

    document.getElementById("cash-export")?.scrollIntoView({
      behavior: reduce ? "auto" : "smooth",
      block: "start",
    });
  }

  // Reusable team-member row inside an event
  function renderEventMember(
    event: CashDistribution,
    member: DistributionMember
  ) {
    const paid = memberPaid(member);
    const pending = memberPending(member);
    const status = memberStatus(member);

    return (
      <div className="cx-member" key={member.id}>
        <div className="cx-member-head">
          <strong className="cx-member-name">{member.memberName}</strong>
          <span className={`cx-mark cx-mark-${status} mx-badge ${CX_TONE[status]}`}>
            {statusLabel(status)}
          </span>
        </div>

        <div className="cx-member-figures">
          <span className="cx-figure">
            <span className="cx-figure-label">Allocated</span>
            <MoneyText text={money(member.allocatedAmount)} />
          </span>
          <span className="cx-figure cx-figure--paid">
            <span className="cx-figure-label">Paid</span>
            <MoneyText text={money(paid)} />
          </span>
          <span className="cx-figure cx-figure--owed">
            <span className="cx-figure-label">Pending</span>
            <MoneyText text={money(pending)} />
          </span>
        </div>

        {pending > 0.009 && (
          <button
            type="button"
            className="cx-pay"
            aria-label={`Record payment for ${member.memberName}`}
            onClick={() => openPayment(event, member)}
          >
            Pay
          </button>
        )}

        {member.payments?.length ? (
          <ul className="cx-history" aria-label={`Payments for ${member.memberName}`}>
            {member.payments.map((payment) => (
              <li className="cx-history-row" key={payment.id}>
                <span className="cx-history-date">{formatDate(payment.paidDate)}</span>
                <MoneyText className="cx-history-amount" text={money(payment.amount)} />
                {payment.referenceNote && (
                  <span className="cx-history-note">{payment.referenceNote}</span>
                )}
                <div className="cx-history-actions">
                  <button
                    type="button"
                    className="cx-link"
                    aria-label={`Receipt PDF for ${money(payment.amount)} paid on ${formatDate(payment.paidDate)}`}
                    onClick={() => exportPaymentReceipt(event, member, payment)}
                  >
                    Receipt PDF
                  </button>
                  <button
                    type="button"
                    className="cx-link cx-link--danger"
                    aria-label={`Delete payment of ${money(payment.amount)} paid on ${formatDate(payment.paidDate)}`}
                    onClick={() =>
                      deletePayment(event.id, member.id, payment.id)
                    }
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  }
  const collectedPercent =
    stats.allocated > 0 ? Math.min(100, (stats.paid / stats.allocated) * 100) : 0;

  return (
    <div className="cash-page-midnight cash7">
      <style>{`
        .cash-page-midnight {
          --cash-bg: var(--bg);
          --cash-card: var(--surface);
          --cash-card2: var(--surface-2);
          --cash-border: var(--border);
          --cash-text: var(--text);
          --cash-muted: var(--muted);
          --cash-blue: var(--green);
          --cash-green: var(--green);
          --cash-red: var(--red);
          color: var(--cash-text);
          background: var(--cash-bg);
          padding: 20px;
          border-radius: 18px;
          font-family: inherit;
        }
        .cash-page-midnight * { box-sizing: border-box; }
        .cash-page-midnight input,
        .cash-page-midnight select,
        .cash-page-midnight textarea {
          width: 100%;
          background: var(--bg);
          color: var(--cash-text);
          border: 1px solid var(--cash-border);
          border-radius: 9px;
          padding: 11px 12px;
          font: inherit;
        }
        .cash-page-midnight label {
          display: block;
          margin-bottom: 6px;
          color: var(--cash-muted);
          font-size: var(--text-label);
        }
        .cash-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 14px;
          flex-wrap: wrap;
          margin-bottom: 20px;
        }
        .cash-header h2 { margin: 0 0 5px; font-size: 25px; }
        .cash-muted { color: var(--cash-muted); font-size: var(--text-label); }
        .cash-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
          margin-bottom: 18px;
        }
        .cash-stat, .cash-section {
          background: var(--cash-card);
          border: 1px solid var(--cash-border);
          border-radius: 14px;
          padding: 16px;
        }
        .cash-stat span {
          display: block;
          color: var(--cash-muted);
          font-size: var(--text-caption);
          margin-bottom: 8px;
        }
        .cash-stat strong { font-size: 22px; }
        .cash-section { margin-bottom: 18px; }
        .cash-section h3 { margin: 0 0 14px; }
        .cash-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }
        .cash-button {
          border: 1px solid var(--cash-border);
          background: var(--cash-card2);
          color: var(--cash-text);
          border-radius: 9px;
          padding: 10px 13px;
          cursor: pointer;
          font: inherit;
        }
        .cash-button-primary {
          background: var(--cash-blue);
          border-color: var(--cash-blue);
          color: var(--on-green);
        }
        .cash-button-danger { color: var(--red); }
        .cash-button-small { padding: 7px 10px; font-size: var(--text-caption); }
        .cash-form-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
        }
        .cash-field-full { grid-column: 1 / -1; }
        .cash-team-list, .cash-event-list {
          display: grid;
          gap: 10px;
        }
        .cash-team-row, .cash-event-card {
          background: var(--cash-card2);
          border: 1px solid var(--cash-border);
          border-radius: 12px;
          padding: 14px;
        }
        .cash-team-row, .cash-event-heading {
          display: flex;
          justify-content: space-between;
          align-items: center;
          flex-wrap: wrap;
          gap: 10px;
        }
        .cash-event-heading h4 { margin: 0 0 5px; }
        .cash-event-meta { color: var(--cash-muted); font-size: var(--text-caption); }
        .cash-member-row {
          display: grid;
          grid-template-columns: 1fr 1fr auto auto;
          gap: 12px;
          align-items: center;
          padding: 12px 0;
          border-top: 1px solid var(--cash-border);
        }
        .cash-member-info strong, .cash-member-info span {
          display: block;
        }
        .cash-member-info span, .cash-member-amounts {
          color: var(--cash-muted);
          font-size: var(--text-caption);
        }
        .cash-member-amounts span { display: block; }
        .cash-paid { color: var(--cash-green); }
        .cash-pending { color: var(--amber); }
        .cash-status { font-size: var(--text-caption); }
        .cash-payment-history {
          grid-column: 1 / -1;
          display: grid;
          gap: 6px;
        }
        .cash-payment-history-row {
          display: flex;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 8px;
          color: var(--cash-muted);
          font-size: var(--text-caption);
        }
        .cash-payment-actions {
          display: inline-flex;
          align-items: center;
          gap: 12px;
        }
        .cash-receipt-link {
          border: 0;
          background: transparent;
          color: var(--cash-green);
          cursor: pointer;
          font: inherit;
          font-size: var(--text-caption);
          font-weight: var(--weight-medium);
          white-space: nowrap;
        }
        .cash-delete-link {
          border: 0;
          background: transparent;
          color: var(--cash-red);
          cursor: pointer;
        }
        .cash-empty { color: var(--cash-muted); padding: 18px 0; }
        .cash-modal-backdrop {
          position: fixed;
          inset: 0;
          background: #000b;
          display: grid;
          place-items: center;
          padding: 16px;
          z-index: 9999;
        }
        .cash-modal {
          width: min(560px, 100%);
          max-height: 90vh;
          overflow: auto;
          background: var(--cash-card);
          border: 1px solid var(--cash-border);
          border-radius: 16px;
          padding: 20px;
        }
        .cash-report-table-wrap { overflow-x: auto; }
        .cash-report-table {
          width: 100%;
          border-collapse: collapse;
          min-width: 500px;
        }
        .cash-report-table th, .cash-report-table td {
          text-align: left;
          padding: 10px;
          border-bottom: 1px solid var(--cash-border);
          font-size: var(--text-label);
        }

        /* Premium reporting dashboard */
        .cash-report-shell {
          overflow: hidden;
          padding: 0;
          background: var(--surface);
          border-color: var(--border);
        }
        .cash-report-hero {
          display: flex; align-items: flex-start; justify-content: space-between;
          gap: 18px; flex-wrap: wrap; padding: 22px 22px 18px;
          border-bottom: 1px solid var(--border);
          background: none;
        }
        .cash-report-eyebrow {
          display: inline-flex; align-items: center; gap: 7px;
          color: var(--green); font-size: var(--text-caption); font-weight: var(--weight-medium);
          margin-bottom: 8px;
        }
        .cash-report-hero h2 { margin: 0 0 7px; font-size: 23px; letter-spacing: -.03em; }
        .cash-report-hero p { margin: 0; color: var(--muted); font-size: var(--text-label); line-height: 1.5; }
        .cash-report-tabs {
          display: inline-flex; gap: 5px; padding: 5px;
          background: var(--bg); border: 1px solid var(--border); border-radius: 12px;
        }
        .cash-report-tabs .cash-tab {
          border: 0; border-radius: 8px; padding: 10px 13px;
          background: transparent; color: var(--muted); font-size: var(--text-caption); font-weight: var(--weight-medium);
          cursor: pointer; transition: .18s ease;
        }
        .cash-report-tabs .cash-tab.active {
          background: var(--green);
          color: var(--on-green);
        }
        .cash-report-body { padding: 20px 22px 22px; }
        .cash-report-kpis {
          display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 12px; margin-bottom: 18px;
        }
        .cash-report-kpi {
          min-width: 0; padding: 15px; border: 1px solid var(--border);
          border-radius: 13px; background: var(--surface-2);
        }
        .cash-report-kpi-label {
          display: flex; align-items: center; gap: 7px; color: var(--muted);
          font-size: var(--text-caption); font-weight: var(--weight-medium); letter-spacing: .04em; margin-bottom: 10px;
        }
        .cash-report-kpi strong { display: block; font-size: clamp(17px, 2.4vw, 23px); letter-spacing: -.025em; overflow-wrap: anywhere; }
        .cash-report-kpi small { display: block; margin-top: 6px; color: var(--text-subtle); font-size: var(--text-caption); }
        .cash-report-kpi.green { border-top: 2px solid var(--green); }
        .cash-report-kpi.blue { border-top: 2px solid var(--blue); }
        .cash-report-kpi.amber { border-top: 2px solid var(--amber); }
        .cash-report-kpi.violet { border-top: 2px solid #8ed5ee; }
        .cash-report-toolbar {
          display: flex; align-items: center; justify-content: space-between;
          flex-wrap: wrap; gap: 12px; margin-bottom: 15px;
        }
        .cash-report-toolbar-title h3 { margin: 0 0 4px; font-size: var(--text-body); }
        .cash-report-toolbar-title p { margin: 0; color: var(--text-subtle); font-size: var(--text-caption); }
        .cash-report-search { max-width: 280px; }
        .cash-report-period-controls {
          display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
          gap: 10px; margin-bottom: 17px;
        }
        .cash-period-field { display: flex; flex-direction: column; gap: 5px; color: var(--muted); font-size: var(--text-caption); font-weight: var(--weight-medium); }
        .cash-period-label { margin: 0 0 14px; color: var(--muted); font-size: var(--text-caption); }
        .cash-period-label strong { color: var(--text); }
        .cash-period-warning { margin: 0 0 14px; color: var(--amber); font-size: var(--text-caption); }
        .cash-period-exports { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 16px; }
        .cash-period-exports .cash-button:disabled { opacity: .45; cursor: not-allowed; }
        .cash-report-progress {
          height: 7px; width: 100%; overflow: hidden; border-radius: 999px;
          background: var(--surface-3); margin-top: 7px;
        }
        .cash-report-progress > span {
          display: block; height: 100%; border-radius: inherit;
          background: var(--green);
        }
        .cash-report-table-wrap {
          overflow-x: auto; border: 1px solid var(--border); border-radius: 12px;
          background: rgba(7,11,9,.35);
        }
        .cash-report-table { width: 100%; border-collapse: collapse; min-width: 620px; }
        .cash-report-table th {
          padding: 12px 14px; text-align: left; color: var(--muted);
          background: var(--bg); font-size: var(--text-caption); font-weight: var(--weight-medium);
          white-space: nowrap;
        }
        .cash-report-table td {
          padding: 14px; border-top: 1px solid var(--border); font-size: var(--text-caption);
          color: var(--text); vertical-align: middle;
        }
        .cash-report-table tbody tr:hover { background: rgba(96,165,250,.045); }
        .cash-report-person { display: flex; align-items: center; gap: 10px; min-width: 150px; }
        .cash-report-avatar {
          display: grid; place-items: center; flex: 0 0 34px; height: 34px;
          border-radius: 10px; color: var(--green); background: var(--green-soft);
          border: 1px solid var(--green-line); font-size: var(--text-caption); font-weight: var(--weight-medium);
        }
        .cash-report-person strong { display: block; font-size: var(--text-caption); }
        .cash-report-person small { display: block; color: var(--text-subtle); font-size: var(--text-caption); margin-top: 3px; }
        .cash-report-status {
          display: inline-flex; align-items: center; border-radius: 999px;
          padding: 5px 8px; font-size: var(--text-caption); font-weight: var(--weight-medium); white-space: nowrap;
        }
        .cash-report-status.paid { background: var(--green-soft); color: var(--green); }
        .cash-report-status.partial { background: var(--amber-soft); color: var(--amber); }
        .cash-report-status.unpaid { background: var(--red-soft); color: var(--red); }
        .cash-report-empty {
          padding: 28px 16px; text-align: center; color: var(--muted);
          border: 1px dashed var(--border-strong); border-radius: 12px;
        }
        .cash-report-empty strong { display: block; color: var(--text); margin-bottom: 5px; }
        .cash-report-period-footer {
          display: flex; justify-content: space-between; flex-wrap: wrap; gap: 12px;
          margin-top: 16px; padding: 14px 16px; border: 1px solid var(--border);
          border-radius: 12px; background: var(--bg); color: var(--muted); font-size: var(--text-caption);
        }
        .cash-report-period-footer strong { color: var(--text); }
        @media(max-width: 760px) {
          .cash-report-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .cash-report-period-controls { grid-template-columns: 1fr 1fr; }
          .cash-report-hero, .cash-report-body { padding-left: 15px; padding-right: 15px; }
          .cash-report-tabs { width: 100%; }
          .cash-report-tabs .cash-tab { flex: 1; }
        }
        @media(max-width: 420px) {
          .cash-report-kpis { grid-template-columns: 1fr 1fr; gap: 8px; }
          .cash-report-kpi { padding: 12px; }
          .cash-report-kpi-label { font-size: var(--text-caption); }
        }
        @media(max-width: 650px) {
          .cash-grid { grid-template-columns: 1fr; }
          .cash-form-grid { grid-template-columns: 1fr; }
          .cash-member-row { grid-template-columns: 1fr 1fr; }
          .cash-page-midnight { padding: 12px; }
        }
      `}</style>

      <header className="cash-header">
        <div>
          <h2>Cash Distribution</h2>
          <div className="cash-muted">
            Track event payments, team allocations and pending balances.
          </div>
        </div>
        <div className="cash-actions">
          <button
            className="cash-button cash-button-primary"
            onClick={startNew}
          >
            + New Event
          </button>
          <button
            type="button"
            className="cash-button"
            onClick={scrollToExport}
          >
            Export
          </button>
        </div>
      </header>

      <div className="cx-hero mx-card mx-card--hero">
        <p className="cx-eyebrow">Total Pending</p>
        <strong className="cx-hero-amount">
          <MoneyText text={money(stats.pending)} className="mx-money--display" />
        </strong>

        <div className="cx-collect" role="group" aria-label="Collection progress">
          <div className="cx-collect-row">
            <span>Collected</span>
            <strong>{stats.allocated > 0 ? `${collectedPercent.toFixed(0)}%` : "—"}</strong>
          </div>
          <div
            className="cx-bar"
            role="progressbar"
            aria-label="Collected so far"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(collectedPercent)}
          >
            <span className="cx-bar-fill mx-grow-x" style={{ width: `${collectedPercent}%` }} />
          </div>
        </div>

        <div className="cx-hero-stats">
          <div className="cx-stat mx-card-inner">
            <span>Total Allocated</span>
            <strong>
              <MoneyText text={money(stats.allocated)} />
            </strong>
          </div>
          <div className="cx-stat mx-card-inner">
            <span>Total Paid</span>
            <strong className="cx-paid">
              <MoneyText text={money(stats.paid)} />
            </strong>
          </div>
        </div>
      </div>

            {/* Event form */}
      {formOpen && (
        <section className="cash-section">
          <h3>{editingId ? "Edit Event" : "Create Event"}</h3>

          <form onSubmit={saveEvent}>
            <div className="cash-form-grid">
              <div className="cash-field cash-field-full">
                <label htmlFor="cash-event-name">Event Name</label>
                <input id="cash-event-name"
                  value={eventName}
                  onChange={(e) => setEventName(e.target.value)}
                  required
                  placeholder="Enter event name"
                />
              </div>

              <div className="cash-field">
                <label htmlFor="cash-event-date">Event Date</label>
                <input id="cash-event-date"
                  type="date"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  required
                />
              </div>

              <div className="cash-field">
                <label htmlFor="cash-location">Location</label>
                <input id="cash-location"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Event location"
                />
              </div>

              <div className="cash-field">
                <label htmlFor="cash-category">Category (optional)</label>
                <select id="cash-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  <option value="">No category</option>
                  {categoryChoices.map((name) => (
                    <option key={name} value={name}>{categoryLabel(name)}</option>
                  ))}
                  <option value={CUSTOM_OPTION}>+ Custom category…</option>
                </select>

                {category === CUSTOM_OPTION && (
                  <input id="cash-custom-category"
                    aria-label="Custom category name"
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value)}
                    maxLength={MAX_CATEGORY_LENGTH}
                    placeholder="e.g. Product launch"
                    autoFocus
                  />
                )}
              </div>

              <div className="cash-field">
                <label htmlFor="cash-in-time">In Time</label>
                <input id="cash-in-time"
                  type="time"
                  value={inTime}
                  onChange={(e) => setInTime(e.target.value)}
                />
              </div>

              <div className="cash-field">
                <label htmlFor="cash-out-time">Out Time</label>
                <input id="cash-out-time"
                  type="time"
                  value={outTime}
                  onChange={(e) => setOutTime(e.target.value)}
                />
              </div>

              <div className="cash-field cash-field-full">
                <label htmlFor="cash-notes">Notes</label>
                <textarea id="cash-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={2}
                  placeholder="Optional event notes"
                />
              </div>

              <div className="cash-field">
                <label htmlFor="cash-allocation-method">Allocation Method</label>
                <select id="cash-allocation-method"
                  value={split}
                  onChange={(e) => setSplit(e.target.value as SplitMode)}
                >
                  <option value="equal">Equal Split</option>
                  <option value="custom">Custom Amount</option>
                </select>
              </div>

              <div className="cash-field">
                <label>
                  {split === "equal"
                    ? "Total Amount (₹)"
                    : "Total (auto, ₹)"}
                </label>
                <input aria-label="Total amount to split"
                  type="number"
                  min="0"
                  step="0.01"
                  value={split === "equal" ? total : String(customTotal)}
                  onChange={(e) => setTotal(e.target.value)}
                  readOnly={split !== "equal"}
                  required={split === "equal"}
                />
              </div>
            </div>

            <div style={{ marginTop: 16 }}>
              <h4>Select Team Members</h4>

              <div className="cash-form-grid">
                <div className="cash-field">
                  <label htmlFor="cash-search-members">Search Members</label>
                  <input id="cash-search-members"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Search team"
                  />
                </div>

                <div className="cash-field">
                  <label>Add Team Member</label>
                  <div className="cash-actions">
                    <input aria-label="New team member name"
                      value={newMemberName}
                      onChange={(e) => setNewMemberName(e.target.value)}
                      placeholder="Member name"
                    />
                    <button
                      type="button"
                      className="cash-button"
                      onClick={addTeamMember}
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>

              <div className="cash-team-list" style={{ marginTop: 12 }}>
                {teamMembers
                  .filter((member) =>
                    member.name.toLowerCase().includes(
                      memberSearch.toLowerCase()
                    )
                  )
                  .map((member) => (
                    <div className="cash-team-row" key={member.id}>
                      <label style={{ margin: 0 }}>
                        <input
                          type="checkbox"
                          checked={selected.includes(member.id)}
                          onChange={() => toggleMember(member.id)}
                          style={{ width: "auto", marginRight: 8 }}
                        />
                        {member.name}
                      </label>

                      {selected.includes(member.id) &&
                        split === "custom" && (
                          <input aria-label={`Allocation for ${member.name}`}
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="Allocation ₹"
                            value={amounts[member.id] || ""}
                            onChange={(e) =>
                              setAmounts((previous) => ({
                                ...previous,
                                [member.id]: e.target.value,
                              }))
                            }
                            style={{ maxWidth: 150 }}
                          />
                        )}
                    </div>
                  ))}
              </div>
            </div>

            <div className="cash-actions" style={{ marginTop: 16 }}>
              <button
                type="submit"
                className="cash-button cash-button-primary"
              >
                {editingId ? "Update Event" : "Save Event"}
              </button>

              <button
                type="button"
                className="cash-button"
                onClick={resetForm}
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}

            {/* EVENT HISTORY */}
      <section className="cash-section" id="cash-history">
        <div className="cash-section-head">
          <div>
            <h2>Event History</h2>
            <p>View, manage, and track every event payment.</p>
          </div>
          <span className="cash-badge">
            {filteredEvents.length} events
          </span>
        </div>

        <div className="cash-searchbar">
          <input aria-label="Search events by name, location, category or member"
            className="cash-input"
            placeholder="Search event, location, category..."
            value={eventSearch}
            onChange={(e) => setEventSearch(e.target.value)}
          />

          <button
            type="button"
            className="cash-filter-toggle"
            aria-expanded={showFilters}
            aria-controls="cash-filter-panel"
            onClick={() => setShowFilters((open) => !open)}
          >
            Filters
            {activeFilters.length > 0 && (
              <span className="cash-filter-count">{activeFilters.length}</span>
            )}
          </button>
        </div>

        {showFilters && (
        <div id="cash-filter-panel" className="cash-filter-grid">
          <input aria-label="Filter by event date"
            className="cash-input"
            type="date"
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
          />

          <select aria-label="Filter by payment status"
            className="cash-input"
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value as PaymentFilter)}
          >
            <option value="all">All payment statuses</option>
            <option value="paid">Fully paid</option>
            <option value="unpaid">Pending payments</option>
            <option value="partial">Partially paid</option>
          </select>
           <select aria-label="Sort events"
            className="cash-input"
            value={eventSort}
            onChange={(e) => setEventSort(e.target.value)}
            >
            <option value="pendingFirst">Pending first</option>
            <option value="newest">Newest events</option>
            <option value="oldest">Oldest events</option>
            <option value="pending">Highest pending amount</option>
            <option value="paid">Highest paid amount</option>
           </select>

          <select aria-label="Filter by team member"
            className="cash-input"
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
          >
            <option value="all">All team members</option>
            {teamMembers.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
              </option>
            ))}
          </select>

          <select aria-label="Filter by category"
            className="cash-input"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="all">All categories</option>
            {categoryChoices.map((name) => (
              <option key={name} value={name}>
                {categoryLabel(name)}
              </option>
            ))}
            <option value={NO_CATEGORY}>No category</option>
          </select>
        </div>
        )}

        {activeFilters.length > 0 && (
          <div className="cash-chips" role="group" aria-label="Active filters">
            {activeFilters.map((chip) => (
              <button
                type="button"
                key={chip.key}
                className="cash-chip"
                onClick={chip.clear}
                aria-label={`Remove filter ${chip.label}`}
              >
                {chip.label} <span aria-hidden="true">×</span>
              </button>
            ))}
            <button
              type="button"
              className="cash-chip cash-chip-clear"
              onClick={clearAllFilters}
            >
              Clear all
            </button>
          </div>
        )}

        {filteredEvents.length === 0 ? (
          distributions.length === 0 ? (
            <EmptyState
              icon={<CalendarDays />}
              title="No events yet"
              hint="Create an event to split and track team payments."
              actionLabel="Create event"
              onAction={startNew}
            />
          ) : (
            <EmptyState
              icon={<CalendarDays />}
              title="No events match"
              hint="Try changing your filters."
              actionLabel="Clear filters"
              onAction={() => {
                setEventSearch("");
                setFilterDate("");
                setPaymentFilter("all");
                setTeamFilter("all");
                setCategoryFilter("all");
              }}
            />
          )
        ) : (
          <div className="cash-event-list">
            <EventCompare
              events={distributions}
              payments={pendingPayments}
              transactions={transactions}
            />

            {sortedEvents.map((event) => {
              const allocated = eventAllocated(event);
              const paid = eventPaid(event);
              const pending = eventPending(event);
              const expanded = expandedEventId === event.id;
              const paidPercent =
                allocated > 0 ? Math.min((paid / allocated) * 100, 100) : 0;

              return (
                <article
                  className={`cx-event mx-card mx-card-press cx-event-${eventStatus(event)}`}
                  key={event.id}
                >
                  <div className="cash-event-top">
                    <div>
                      <div className="cash-event-title-row">
                        <h3>{event.eventName}</h3>
                        <span
                          className={`cx-mark cx-mark-${eventStatus(event)} mx-badge ${CX_TONE[eventStatus(event)]}`}
                        >
                          {statusLabel(eventStatus(event))}
                        </span>
                      </div>

                      <div className="cash-event-meta">
                        <span>{formatDate(event.eventAttendedDate)}</span>
                        {event.category && (
                          <span>
                            {emojiFor(event.category, eventCategories) || "🏷"} {event.category}
                          </span>
                        )}
                        {event.location && <span>📍 {event.location}</span>}
                        {event.inTime && <span>In: {formatTime12(event.inTime)}</span>}
                        {event.outTime && <span>Out: {formatTime12(event.outTime)}</span>}
                      </div>
                    </div>

                    <button
                      className="cash-btn cash-btn-secondary"
                      type="button"
                      onClick={() =>
                        setExpandedEventId(expanded ? null : event.id)
                      }
                    >
                      {expanded ? "Hide Details" : "View Details"}
                    </button>
                  </div>

                  <div className="cx-event-sum">
                    <div>
                      <span>Allocated</span>
                      <strong>
                        <MoneyText text={money(allocated)} className="mx-money--fit" />
                      </strong>
                    </div>
                    <div>
                      <span>Paid</span>
                      <strong className="cx-paid">
                        <MoneyText text={money(paid)} className="mx-money--fit" />
                      </strong>
                    </div>
                    <div>
                      <span>Pending</span>
                      <strong className="cx-owed">
                        <MoneyText text={money(pending)} className="mx-money--fit" />
                      </strong>
                    </div>
                    <div>
                      <span>Members</span>
                      <strong>{event.members.length}</strong>
                    </div>
                  </div>

                  <div
                    className="cx-bar"
                    role="progressbar"
                    aria-label={`${event.eventName} paid so far`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(paidPercent)}
                  >
                    <span
                      className="cx-bar-fill mx-grow-x"
                      style={{ width: `${paidPercent}%` }}
                    />
                  </div>

                  <div className="cx-counts">
                    {(["paid", "partial", "unpaid"] as const).map((key) => {
                      const count = event.members.filter(
                        (member) => memberStatus(member) === key
                      ).length;

                      return count > 0 ? (
                        <span
                          key={key}
                          className={`cx-mark cx-mark-${key} mx-badge ${CX_TONE[key]}`}
                        >
                          {count} {statusLabel(key).toLowerCase()}
                        </span>
                      ) : null;
                    })}
                  </div>

                  {!expanded && pending > 0.009 && (
                    <div className="cx-owed">
                      {event.members
                        .filter((member) => memberPending(member) > 0.009)
                        .slice(0, 3)
                        .map((member) => (
                          <div className="cx-owed-row" key={member.id}>
                            <div className="cx-owed-who">
                              <strong>{member.memberName}</strong>
                              <span>
                                Owed <MoneyText text={money(memberPending(member))} />
                              </span>
                            </div>
                            <button
                              type="button"
                              className="cx-pay"
                              aria-label={`Record payment for ${member.memberName}`}
                              onClick={() => openPayment(event, member)}
                            >
                              Pay
                            </button>
                          </div>
                        ))}
                      {event.members.filter(
                        (member) => memberPending(member) > 0.009
                      ).length > 3 && (
                        <button
                          type="button"
                          className="cx-link"
                          onClick={() => setExpandedEventId(event.id)}
                        >
                          See everyone owed
                        </button>
                      )}
                    </div>
                  )}

                  <div className="cash-event-actions">
                    {pending > 0.009 && (
                      <button
                        className="cash-btn cash-btn-primary"
                        type="button"
                        onClick={() => payAllPendingMembers(event)}
                      >
                        Pay All Pending
                      </button>
                    )}

                    <div className="cash-more">
                      <button
                        className="cash-btn cash-btn-secondary"
                        type="button"
                        aria-haspopup="menu"
                        aria-expanded={moreMenuEventId === event.id}
                        onClick={() =>
                          setMoreMenuEventId(
                            moreMenuEventId === event.id ? null : event.id
                          )
                        }
                      >
                        More ▾
                      </button>

                      {moreMenuEventId === event.id && (
                        <div className="cash-more-menu" role="menu">
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMoreMenuEventId(null);
                              openEditEvent(event);
                            }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMoreMenuEventId(null);
                              duplicateEvent(event);
                            }}
                          >
                            Duplicate
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMoreMenuEventId(null);
                              exportEventReceipt(event);
                            }}
                          >
                            Event Receipt PDF
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            className="cash-more-danger"
                            onClick={() => {
                              setMoreMenuEventId(null);
                              deleteEvent(event.id);
                            }}
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {expanded && (
                    <div className="cash-event-details">
                      {event.notes && (
                        <div className="cash-notes">
                          <strong>Notes:</strong> {event.notes}
                        </div>
                      )}

                      <EventProfit
                        event={event}
                        payments={pendingPayments}
                        onChange={onPendingPaymentsChange}
                        transactions={transactions}
                        expenseCategories={expenseCategories}
                        onAddExpense={onAddEventExpense}
                      />

                      <div className="cash-member-list">
                        {event.members.map((member) =>
                          renderEventMember(event, member)
                        )}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
      {/* EXPORT (bottom of page) */}
      <section className="cash-section" id="cash-export">
        <h3>Export</h3>
        <div className="cash-muted" style={{ marginBottom: 12 }}>
          Download events as Excel, PDF or CSV. Choose a period, and
          optionally narrow it to one category or one team member.
        </div>

        <div className="cash-form-grid" style={{ marginBottom: 12 }}>
          <div className="cash-field">
            <label htmlFor="cash-export-scope">Export</label>
            <select id="cash-export-scope"
              className="cash-input"
              value={exportMode}
              onChange={(e) => setExportMode(e.target.value as ExportScopeMode)}
            >
              <option value="all">All events</option>
              <option value="category">By category</option>
              <option value="member">By team member</option>
            </select>
          </div>

          {exportMode === "category" && (
            <div className="cash-field cash-export-categories">
              <span id="cash-export-category-label">
                Categories (pick one or more)
              </span>
              <div
                className="chip-row chip-row-wrap"
                role="group"
                aria-labelledby="cash-export-category-label"
              >
                {[...categoryChoices, NO_CATEGORY].map((name) => {
                  const selected = exportCategories.includes(name);
                  return (
                    <button
                      key={name}
                      type="button"
                      className={`filter-chip${selected ? " filter-chip-active" : ""}`}
                      aria-pressed={selected}
                      onClick={() =>
                        setExportCategories((current) =>
                          current.includes(name)
                            ? current.filter((item) => item !== name)
                            : [...current, name]
                        )
                      }
                    >
                      {name === NO_CATEGORY ? "No category" : categoryLabel(name)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {exportMode === "member" && (
            <div className="cash-field">
              <label htmlFor="cash-export-member">Team member</label>
              <select id="cash-export-member"
                className="cash-input"
                value={exportMemberId}
                onChange={(e) => setExportMemberId(e.target.value)}
              >
                <option value="">Select team member</option>
                {exportMemberOptions.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {(
            <>
              <div className="cash-field">
                <label htmlFor="cash-export-period">Period</label>
                <select
                  id="cash-export-period"
                  className="cash-input"
                  value={exportPeriodChoice}
                  onChange={(e) => setExportPeriodChoice(e.target.value as "all" | PeriodMode)}
                >
                  <option value="all">All time</option>
                  <option value="daily">Day</option>
                  <option value="monthly">Month</option>
                  <option value="yearly">Year</option>
                  <option value="custom">Custom range</option>
                </select>
              </div>

              {exportPeriodChoice === "daily" && (
                <div className="cash-field">
                  <label htmlFor="cash-export-day">Day</label>
                  <input
                    id="cash-export-day"
                    className="cash-input"
                    type="date"
                    value={exportDay}
                    onChange={(e) => setExportDay(e.target.value)}
                  />
                </div>
              )}

              {exportPeriodChoice === "monthly" && (
                <div className="cash-field">
                  <label htmlFor="cash-export-month">Month</label>
                  <input
                    id="cash-export-month"
                    className="cash-input"
                    type="month"
                    value={exportMonth}
                    onChange={(e) => setExportMonth(e.target.value)}
                  />
                </div>
              )}

              {exportPeriodChoice === "yearly" && (
                <div className="cash-field">
                  <label htmlFor="cash-export-year">Year</label>
                  <select
                    id="cash-export-year"
                    className="cash-input"
                    value={exportYear}
                    onChange={(e) => setExportYear(e.target.value)}
                  >
                    {getYearOptions().map((year) => (
                      <option key={year} value={year}>{year}</option>
                    ))}
                  </select>
                </div>
              )}

              {exportPeriodChoice === "custom" && (
                <>
                  <div className="cash-field">
                    <label htmlFor="cash-export-from">From</label>
                    <input
                      id="cash-export-from"
                      className="cash-input"
                      type="date"
                      value={exportFrom}
                      max={exportTo || undefined}
                      onChange={(e) => setExportFrom(e.target.value)}
                    />
                  </div>
                  <div className="cash-field">
                    <label htmlFor="cash-export-to">To</label>
                    <input
                      id="cash-export-to"
                      className="cash-input"
                      type="date"
                      value={exportTo}
                      min={exportFrom || undefined}
                      onChange={(e) => setExportTo(e.target.value)}
                    />
                  </div>
                </>
              )}
            </>
          )}
        </div>

        {exportPeriodInvalid && (
          <p className="cash-period-warning">
            Choose a valid {exportPeriodChoice === "custom" ? "date range" : "period"} to export.
          </p>
        )}

        {!exportNeedsChoice && (
          <div className="cash-muted" style={{ marginBottom: 12 }}>
            {exportSelection.events.length}{" "}
            {exportSelection.events.length === 1 ? "event" : "events"} will be
            exported ({exportSelection.label}).
          </div>
        )}

        <div className="cash-actions">
          <button
            className="cash-button"
            onClick={() => runExport("excel")}
          >
            Export Excel
          </button>
          <button
            className="cash-button"
            onClick={() => runExport("pdf")}
          >
            Export PDF
          </button>
          <button
            className="cash-button"
            onClick={() => runExport("csv")}
          >
            Export CSV
          </button>
        </div>
      </section>
            {/* PREMIUM REPORTS & ANALYTICS */}
      <section className="cash-section cash-report-shell" id="cash-reports">
        <div className="cash-report-hero">
          <div>
            <div className="cash-report-eyebrow">✦ Insights dashboard</div>
            <h2>Reports &amp; Analytics</h2>
            <p>Understand team payouts, event performance and outstanding balances.</p>
          </div>
          <div className="cash-report-tabs">
            <button
              type="button"
              className={`cash-tab ${reportTab === "members" ? "active" : ""}`}
              onClick={() => setReportTab("members")}
            >
              Team Reports
            </button>
            <button
              type="button"
              className={`cash-tab ${reportTab === "events" ? "active" : ""}`}
              onClick={() => setReportTab("events")}
            >
              Period Summary
            </button>
          </div>
        </div>

        <div className="cash-report-body">
          {reportTab === "members" ? (
            <>
              <div className="cash-report-kpis">
                <div className="cash-report-kpi blue">
                  <div className="cash-report-kpi-label">◈ TEAM MEMBERS</div>
                  <strong>{filteredMemberReports.length}</strong>
                  <small>Members matching your search</small>
                </div>
                <div className="cash-report-kpi violet">
                  <div className="cash-report-kpi-label">▤ EVENTS ASSIGNED</div>
                  <strong>{filteredMemberReports.reduce((sum, person) => sum + person.eventCount, 0)}</strong>
                  <small>Total team event assignments</small>
                </div>
                <div className="cash-report-kpi green">
                  <div className="cash-report-kpi-label">↗ TOTAL PAID</div>
                  <strong>{money(filteredMemberReports.reduce((sum, person) => sum + person.paid, 0))}</strong>
                  <small>Payments recorded for this team</small>
                </div>
                <div className="cash-report-kpi amber">
                  <div className="cash-report-kpi-label">◷ OUTSTANDING</div>
                  <strong>{money(filteredMemberReports.reduce((sum, person) => sum + person.pending, 0))}</strong>
                  <small>Amount still to be paid</small>
                </div>
              </div>

              <div className="cash-report-toolbar">
                <div className="cash-report-toolbar-title">
                  <h3>Team payment performance</h3>
                  <p>Allocation, payment progress and outstanding amount by member.</p>
                </div>
                <input aria-label="Search team member in report"
                  className="cash-input cash-report-search"
                  placeholder="⌕  Search team member..."
                  value={reportSearch}
                  onChange={(e) => setReportSearch(e.target.value)}
                />
              </div>

              {filteredMemberReports.length === 0 ? (
                <EmptyState
                  compact
                  icon={<FileText size={18} strokeWidth={1.5} />}
                  title="No report data found"
                  hint="Try another search or add team members to your roster."
                  actionLabel={reportSearch ? "Clear search" : undefined}
                  onAction={reportSearch ? () => setReportSearch("") : undefined}
                />
              ) : (
                <div className="cash-report-table-wrap">
                  <table className="cash-report-table">
                    <thead>
                      <tr>
                        <th>Team Member</th>
                        <th>Events</th>
                        <th>Allocated</th>
                        <th>Paid</th>
                        <th>Payment progress</th>
                        <th>Pending</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredMemberReports.map((report) => {
                        const progress = report.allocated > 0
                          ? Math.min(100, (report.paid / report.allocated) * 100)
                          : 0;
                        const status = report.pending <= 0.009
                          ? "paid"
                          : report.paid > 0
                            ? "partial"
                            : "unpaid";
                        return (
                          <tr key={report.id}>
                            <td>
                              <div className="cash-report-person">
                                <div className="cash-report-avatar">
                                  {(report.name || "?").trim().slice(0, 1).toUpperCase()}
                                </div>
                                <div>
                                  <strong>{report.name}</strong>
                                  <small>Team member</small>
                                </div>
                              </div>
                            </td>
                            <td>{report.eventCount}</td>
                            <td>{money(report.allocated)}</td>
                            <td className="cash-positive">{money(report.paid)}</td>
                            <td>
                              <div style={{ minWidth: 95 }}>
                                <small style={{ color: "var(--text-subtle)" }}>{progress.toFixed(0)}%</small>
                                <div className="cash-report-progress">
                                  <span style={{ width: `${progress}%` }} />
                                </div>
                              </div>
                            </td>
                            <td className="cash-negative">{money(report.pending)}</td>
                            <td>
                              <span className={`cash-report-status ${status}`}>
                                {status === "paid" ? "Paid" : status === "partial" ? "Partial" : "Unpaid"}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="cash-report-toolbar">
                <div className="cash-report-toolbar-title">
                  <h3>Period performance</h3>
                  <p>Review allocations and payments for a selected period.</p>
                </div>
              </div>

              <div className="cash-report-period-controls">
                <select aria-label="Report period"
                  className="cash-input"
                  value={periodMode}
                  onChange={(e) => setPeriodMode(e.target.value as PeriodMode)}
                >
                  <option value="daily">Day</option>
                  <option value="monthly">Month</option>
                  <option value="yearly">Year</option>
                  <option value="custom">Custom range</option>
                </select>

                {periodMode === "daily" && (
                  <input
                    className="cash-input"
                    type="date"
                    aria-label="Day"
                    value={selectedDay}
                    onChange={(e) => setSelectedDay(e.target.value)}
                  />
                )}

                {periodMode === "monthly" && (
                  <input
                    className="cash-input"
                    type="month"
                    aria-label="Month"
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                  />
                )}

                {periodMode === "yearly" && (
                  <select
                    className="cash-input"
                    aria-label="Year"
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(e.target.value)}
                  >
                    {getYearOptions().map((year) => (
                      <option key={year} value={year}>{year}</option>
                    ))}
                  </select>
                )}

                {periodMode === "custom" && (
                  <>
                    <label className="cash-period-field">
                      <span>From</span>
                      <input
                        className="cash-input"
                        type="date"
                        value={customFrom}
                        max={customTo || undefined}
                        onChange={(e) => setCustomFrom(e.target.value)}
                      />
                    </label>
                    <label className="cash-period-field">
                      <span>To</span>
                      <input
                        className="cash-input"
                        type="date"
                        value={customTo}
                        min={customFrom || undefined}
                        onChange={(e) => setCustomTo(e.target.value)}
                      />
                    </label>
                  </>
                )}
              </div>

              {periodRange.invalid ? (
                <p className="cash-period-warning">
                  Choose a valid {periodMode === "custom" ? "date range" : "period"} to see results.
                </p>
              ) : (
                <p className="cash-period-label">
                  Showing events attended in <strong>{periodRange.label}</strong>
                </p>
              )}

              <div className="cash-report-kpis">
                <div className="cash-report-kpi blue">
                  <div className="cash-report-kpi-label">▤ ALLOCATED</div>
                  <strong>{money(periodSummary.allocated)}</strong>
                  <small>{periodSummary.eventCount} event{periodSummary.eventCount === 1 ? "" : "s"} in period</small>
                </div>
                <div className="cash-report-kpi green">
                  <div className="cash-report-kpi-label">↗ PAID</div>
                  <strong>{money(periodSummary.paid)}</strong>
                  <small>{periodPayments.length} payment{periodPayments.length === 1 ? "" : "s"} received</small>
                </div>
                <div className="cash-report-kpi amber">
                  <div className="cash-report-kpi-label">◷ PENDING</div>
                  <strong>{money(periodSummary.pending)}</strong>
                  <small>Outstanding balance</small>
                </div>
                <div className="cash-report-kpi violet">
                  <div className="cash-report-kpi-label">◎ COLLECTION RATE</div>
                  <strong>{periodSummary.allocated > 0
                    ? `${Math.min(100, (periodSummary.paid / periodSummary.allocated) * 100).toFixed(1)}%`
                    : "0.0%"}</strong>
                  <small>Paid compared with allocated</small>
                </div>
              </div>

              <div className="cash-report-period-footer">
                <span>Collection progress</span>
                <strong>
                  {periodSummary.allocated > 0
                    ? `${Math.min(100, (periodSummary.paid / periodSummary.allocated) * 100).toFixed(1)}% collected`
                    : "No allocation recorded"}
                </strong>
              </div>
              <div className="cash-report-progress" style={{ height: 10, marginTop: 10 }}>
                <span style={{
                  width: `${periodSummary.allocated > 0
                    ? Math.min(100, (periodSummary.paid / periodSummary.allocated) * 100)
                    : 0}%`
                }} />
              </div>
            </>
          )}
        </div>
      </section>
      {/* Team member management */}
      <section className="cash-section" id="cash-team">
        <h3>Team Management</h3>

        <div className="cash-field" style={{ marginBottom: 12 }}>
          <label htmlFor="cash-search-team-members">Search Team Members</label>
          <input id="cash-search-team-members"
            value={memberSearch}
            onChange={(e) => setMemberSearch(e.target.value)}
            placeholder="Search members"
          />
        </div>

        <div className="cash-team-list">
          {teamMembers
            .filter((member) =>
              member.name.toLowerCase().includes(
                memberSearch.toLowerCase()
              )
            )
            .map((member) => (
              <div className="cash-team-row" key={member.id}>
                {editingTeamMemberId === member.id ? (
                  <>
                    <input aria-label="Team member name"
                      value={teamMemberEditName}
                      onChange={(e) =>
                        setTeamMemberEditName(e.target.value)
                      }
                    />
                    <div className="cash-actions">
                      <button
                        className="cash-button cash-button-primary"
                        onClick={() => saveTeamMemberEdit(member.id)}
                      >
                        Save
                      </button>
                      <button
                        className="cash-button"
                        onClick={() => setEditingTeamMemberId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <strong>{member.name}</strong>
                    <div className="cash-actions">
                      <button
                        className="cash-button cash-button-small"
                        onClick={() => {
                          setEditingTeamMemberId(member.id);
                          setTeamMemberEditName(member.name);
                        }}
                      >
                        Edit
                      </button>
                      <button
                        className="cash-button cash-button-small cash-button-danger"
                        onClick={() => deleteTeamMember(member.id)}
                      >
                        Delete
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}

          {teamMembers.length === 0 && (
            <EmptyState
              compact
              icon={<Users size={18} strokeWidth={1.5} />}
              title="No team members yet"
              hint="Add the people you share event money with."
            />
          )}
        </div>
      </section>
      {/* Category management */}
      <section className="cash-section" id="cash-categories">
        <h3>Category Management</h3>

        <div className="cash-field" style={{ marginBottom: 12 }}>
          <label htmlFor="cash-new-category">Add Category</label>
          <div className="cash-actions">
            <input id="cash-new-category"
              value={newCategoryName}
              maxLength={MAX_CATEGORY_LENGTH}
              onChange={(e) => setNewCategoryName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") addCategory();
              }}
              placeholder="e.g. Birthday"
            />
            <button
              className="cash-button cash-button-primary"
              onClick={addCategory}
            >
              Add
            </button>
          </div>

          <EmojiPicker
            value={newCategoryEmoji}
            onChange={setNewCategoryEmoji}
            label="Emoji (optional)"
          />
        </div>

        <div className="cash-field" style={{ marginBottom: 12 }}>
          <label htmlFor="cash-search-categories">Search Categories</label>
          <input id="cash-search-categories"
            value={categorySearch}
            onChange={(e) => setCategorySearch(e.target.value)}
            placeholder="Search categories"
          />
        </div>

        <div className="cash-team-list">
          {[...eventCategories]
            .sort((a, b) => a.name.localeCompare(b.name))
            .filter((item) =>
              item.name.toLowerCase().includes(
                categorySearch.trim().toLowerCase()
              )
            )
            .map((item) => {
              const used = categoryCounts.get(item.name.toLowerCase()) || 0;

              return (
                <div className="cash-team-row" key={item.id}>
                  {editingCategoryId === item.id ? (
                    <>
                      <input aria-label="Category name"
                        value={categoryEditName}
                        maxLength={MAX_CATEGORY_LENGTH}
                        onChange={(e) => setCategoryEditName(e.target.value)}
                      />
                      <EmojiPicker
                        value={categoryEditEmoji}
                        onChange={setCategoryEditEmoji}
                        label="Emoji"
                      />
                      <div className="cash-actions">
                        <button
                          className="cash-button cash-button-primary"
                          onClick={() => saveCategoryEdit(item.id)}
                        >
                          Save
                        </button>
                        <button
                          className="cash-button"
                          onClick={() => setEditingCategoryId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <strong>
                        {categoryLabel(item.name)}{" "}
                        <span className="cash-muted">
                          ({used} event{used === 1 ? "" : "s"})
                        </span>
                      </strong>
                      <div className="cash-actions">
                        <button
                          className="cash-button cash-button-small"
                          onClick={() => {
                            setEditingCategoryId(item.id);
                            setCategoryEditName(item.name);
                            setCategoryEditEmoji(item.emoji || "");
                          }}
                        >
                          Edit
                        </button>
                        <button
                          className="cash-button cash-button-small cash-button-danger"
                          onClick={() => deleteCategory(item.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}

          {eventCategories.length === 0 && (
            <EmptyState
              compact
              icon={<Tag size={18} strokeWidth={1.5} />}
              title="No categories yet"
              hint="Add categories to group your events."
            />
          )}
        </div>
      </section>

      {/* Record Payment: a bottom sheet, the same as the add / edit transaction sheet */}
      {paymentOpen && (() => {
        const payEvent = distributions.find((item) => item.id === paymentEventId);
        const payMember = payEvent?.members.find((item) => item.id === paymentMemberId);

        if (!payEvent || !payMember) return null;

        return createPortal(
          <div
            className="mx-sheet-layer"
            data-closing={paymentClosing ? "true" : undefined}
          >
            <div
              className="mx-scrim"
              aria-hidden="true"
              onClick={() => {
                // A tap on the dim area closes the sheet only if nothing was changed.
                if (paymentDirty.current) {
                  paymentSheetRef.current?.focus({ preventScroll: true });
                } else {
                  closePayment();
                }
              }}
            />

            <form
              ref={paymentSheetRef}
              className="mx-sheet mx-form-sheet cx-pay-sheet"
              role="dialog"
              aria-modal="true"
              aria-labelledby="cash-payment-title"
              aria-describedby="cash-payment-sub"
              tabIndex={-1}
              noValidate
              onSubmit={savePayment}
            >
              <span className="mx-sheet__handle" aria-hidden="true" />

              <div className="form-heading">
                <div>
                  <h3 id="cash-payment-title" className="mx-sheet__title">
                    Record Payment
                  </h3>
                  <p id="cash-payment-sub" className="cx-pay-sub">
                    {payMember.memberName} · {payEvent.eventName} · Pending{" "}
                    {money(memberPending(payMember))}
                  </p>
                </div>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Close"
                  onClick={closePayment}
                >
                  <X size={18} strokeWidth={1.5} />
                </button>
              </div>

              <div className="mx-field mx-field--amount">
                <label htmlFor="cash-payment-amount">Amount (₹)</label>
                <div className="mx-amount-field">
                  <span className="mx-amount-field__symbol" aria-hidden="true">
                    ₹
                  </span>
                  <input id="cash-payment-amount"
                    className="home-amount-input"
                    inputMode="decimal"
                    value={paymentAmount}
                    aria-invalid={paymentError ? true : undefined}
                    aria-describedby="cash-payment-amount-error"
                    onChange={(e) => {
                      paymentDirty.current = true;
                      setPaymentAmount(e.target.value);

                      // Check while typing only once an error is showing, so it clears when fixed.
                      if (paymentError) setPaymentError(paymentAmountMessage(e.target.value));
                    }}
                    onBlur={() => setPaymentError(paymentAmountMessage(paymentAmount))}
                  />
                </div>
                <p
                  id="cash-payment-amount-error"
                  className="mx-field-error"
                  aria-live="polite"
                  data-empty={paymentError ? undefined : "true"}
                >
                  {paymentError}
                </p>
              </div>

              <div className="mx-field">
                <label htmlFor="cash-payment-date">Date</label>
                <input id="cash-payment-date"
                  type="date"
                  value={paymentDate}
                  onChange={(e) => {
                    paymentDirty.current = true;
                    setPaymentDate(e.target.value);
                  }}
                />
              </div>

              <div className="mx-field">
                <label htmlFor="cash-payment-note">Reference note (optional)</label>
                <input id="cash-payment-note"
                  value={paymentNote}
                  onChange={(e) => {
                    paymentDirty.current = true;
                    setPaymentNote(e.target.value);
                  }}
                />
              </div>

              <div className="cx-pay-actions">
                <button
                  type="button"
                  className="cx-pay-cancel"
                  onClick={closePayment}
                >
                  Cancel
                </button>
                <button type="submit" className="submit-button">
                  Save Payment
                </button>
              </div>
            </form>
          </div>,
          document.body
        );
      })()}
    </div>
  );
}
