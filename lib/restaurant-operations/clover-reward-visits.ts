export const qualifyingPurchaseMinimumCents = 1500;
export const rewardVisitWindowMs = 60 * 60 * 1000;

export type VerifiedRewardPurchase = {
  orderId: string;
  paidAtMs: number;
  eligibleSubtotalCents: number;
};

export type RewardVisit = {
  startedAtMs: number;
  creditOrderId: string;
  qualifyingOrderIds: string[];
};

/** Group the verified purchases of one member at one restaurant. */
export function groupRewardVisits(purchases: readonly VerifiedRewardPurchase[]): RewardVisit[] {
  const ordered = [...purchases].sort((left, right) =>
    left.paidAtMs - right.paidAtMs || left.orderId.localeCompare(right.orderId));
  const seen = new Set<string>();
  const visits: RewardVisit[] = [];

  for (const purchase of ordered) {
    if (!purchase.orderId || !Number.isSafeInteger(purchase.paidAtMs) || purchase.paidAtMs <= 0 ||
        !Number.isSafeInteger(purchase.eligibleSubtotalCents) ||
        purchase.eligibleSubtotalCents < qualifyingPurchaseMinimumCents ||
        seen.has(purchase.orderId)) continue;
    seen.add(purchase.orderId);

    const current = visits.at(-1);
    if (current && purchase.paidAtMs - current.startedAtMs < rewardVisitWindowMs) {
      current.qualifyingOrderIds.push(purchase.orderId);
    } else {
      visits.push({
        startedAtMs: purchase.paidAtMs,
        creditOrderId: purchase.orderId,
        qualifyingOrderIds: [purchase.orderId],
      });
    }
  }
  return visits;
}
