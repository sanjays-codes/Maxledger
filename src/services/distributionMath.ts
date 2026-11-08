import type { CashDistribution, DistributionMember } from "../types";

export type PaymentFilter = "all" | "paid" | "partial" | "unpaid";

export const memberPaid = (member: DistributionMember): number =>
  (member.payments || []).reduce(
    (sum, payment) => sum + Number(payment.amount || 0),
    0
  );

export const memberPending = (member: DistributionMember): number =>
  Math.max(
    0,
    Number(member.allocatedAmount || 0) - memberPaid(member)
  );

export const memberStatus = (member: DistributionMember): PaymentFilter => {
  if (memberPending(member) <= 0.009) return "paid";
  if (memberPaid(member) > 0) return "partial";
  return "unpaid";
};

export const statusLabel = (status: PaymentFilter): string => {
  if (status === "paid") return "Paid";
  if (status === "partial") return "Partially paid";
  if (status === "unpaid") return "Unpaid";
  return "All";
};

export const eventAllocated = (event: CashDistribution): number =>
  event.members.reduce(
    (sum, member) => sum + Number(member.allocatedAmount || 0),
    0
  );

export const eventPaid = (event: CashDistribution): number =>
  event.members.reduce((sum, member) => sum + memberPaid(member), 0);

export const eventPending = (event: CashDistribution): number =>
  event.members.reduce((sum, member) => sum + memberPending(member), 0);

export const eventStatus = (event: CashDistribution): PaymentFilter => {
  if (eventPending(event) <= 0.009) return "paid";
  if (eventPaid(event) > 0) return "partial";
  return "unpaid";
};
