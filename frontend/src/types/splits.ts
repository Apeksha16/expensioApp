export type FriendBalanceDirection = 'YOU_OWE' | 'THEY_OWE' | 'SETTLED';
export type FriendHistoryItemType = 'EXPENSE' | 'SETTLEMENT';
export type SplitPaymentMethod = 'UPI' | 'CASH' | 'BANK_TRANSFER' | 'OTHER';
export type SplitPaymentStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'DISPUTED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'FORGIVEN'
  | 'REVERSED';

export interface FriendGroupBalance {
  groupId: string;
  groupName: string;
  netMinor: number;
  direction: FriendBalanceDirection;
}

export interface FriendDetail {
  participantId: string;
  displayName: string;
  username: string | null;
  avatarId: string | null;
  isGuest: boolean;
  relationshipStatus: string;
  canSettle: boolean;
  netMinor: number;
  direction: FriendBalanceDirection;
  currency: string;
  directNetMinor: number;
  pendingIncomingMinor: number;
  pendingOutgoingMinor: number;
  groupBreakdowns: FriendGroupBalance[];
}

export interface FriendHistoryItem {
  id: string;
  itemType: FriendHistoryItemType;
  title: string;
  totalMinor: number;
  currency: string;
  yourShareMinor: number;
  friendShareMinor: number;
  netImpactMinor: number;
  payerParticipantId: string;
  payerName: string;
  groupId: string | null;
  groupName: string | null;
  category: string | null;
  method: SplitPaymentMethod | null;
  paymentStatus: SplitPaymentStatus | null;
  note: string | null;
  occurredDate: string;
  occurredAt: string;
  canUndo: boolean;
}

export interface FriendHistoryPage {
  items: FriendHistoryItem[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface FriendSettleUpRequest {
  amountMinor: number;
  method: SplitPaymentMethod;
  note?: string | null;
  paymentDate?: string | null;
  groupId?: string | null;
}

export interface SplitPayment {
  id: string;
  groupId: string | null;
  payerParticipantId: string;
  payerName: string;
  payeeParticipantId: string;
  payeeName: string;
  amountMinor: number;
  currency: string;
  method: SplitPaymentMethod;
  status: SplitPaymentStatus;
  recordedByCreditor: boolean;
  guestUnverified: boolean;
  reversesPaymentId: string | null;
  proofRef: string | null;
  note: string | null;
  paymentDate: string | null;
  expiresAt: string | null;
  createdAt: string;
}

export interface PersonBalance {
  participantId: string;
  displayName: string;
  isGuest: boolean;
  netMinor: number;
  pendingIncomingMinor: number;
  pendingOutgoingMinor: number;
}

export interface GroupBalanceSummary {
  groupId: string;
  groupName: string;
  netMinor: number;
}

export interface SplitBalancesSummary {
  youOweMinor: number;
  owedToYouMinor: number;
  netMinor: number;
  pendingIncomingMinor: number;
  pendingOutgoingMinor: number;
  calculatedAt: string;
  people: PersonBalance[];
  groups: GroupBalanceSummary[];
}
