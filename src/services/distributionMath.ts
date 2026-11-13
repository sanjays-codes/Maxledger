import type { CashDistribution, DistributionMember } from "../types";
import { subMoney, sumMoney } from "./money";

export type PaymentFilter = "all" | "paid" | "partial" | "unpaid";

export const memberPaid = (member: DistributionMember): number =>
  sumMoney((member.payments || []).map(payment => payment.amount));

export const memberPending = (member: DistributionMember): number =>
  Math.max(0, subMoney(member.allocatedAmount, memberPaid(member)));

export const memberStatus = (member: DistributionMember): PaymentFilter => {
  if (memberPending(member) <= 0) return "paid";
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
  sumMoney(event.members.map(member => member.allocatedAmount));

export const eventPaid = (event: CashDistribution): number =>
  sumMoney(event.members.map(memberPaid));

export const eventPending = (event: CashDistribution): number =>
  sumMoney(event.members.map(memberPending));

export const eventStatus = (event: CashDistribution): PaymentFilter => {
  if (eventPending(event) <= 0) return "paid";
  if (eventPaid(event) > 0) return "partial";
  return "unpaid";
};
