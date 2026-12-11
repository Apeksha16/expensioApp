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

export type SplitMethodWire = 'EQUAL' | 'EXACT_AMOUNT' | 'PERCENTAGE' | 'SHARES';
export type SplitExpenseStatusWire = 'ACTIVE' | 'VOIDED';
export type ShareReviewStatus = 'PENDING' | 'ACKNOWLEDGED' | 'FLAGGED';
export type GroupMemberRole = 'ADMIN' | 'MEMBER';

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

export interface SplitShareRecord {
  participantId: string;
  displayName: string;
  isGuest: boolean;
  shareMinor: number;
  percentageBps: number | null;
  weight: number | null;
  reviewStatus: ShareReviewStatus;
  flagReason: string | null;
}

export interface SplitExpenseRecord {
  id: string;
  groupId: string | null;
  creatorUserId: string;
  payerParticipantId: string;
  payerName: string;
  title: string;
  totalMinor: number;
  currency: string;
  splitMethod: SplitMethodWire;
  expenseDate: string;
  category: string | null;
  note: string | null;
  receiptRef: string | null;
  status: SplitExpenseStatusWire;
  replacesExpenseId: string | null;
  version: number | null;
  shares: SplitShareRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface SplitShareInputRequest {
  participantId: string;
  shareMinor?: number | null;
  percentageBps?: number | null;
  weight?: number | null;
}

export interface CreateSplitExpensePayload {
  groupId?: string | null;
  payerParticipantId?: string | null;
  title: string;
  totalMinor: number;
  splitMethod: SplitMethodWire;
  expenseDate?: string | null;
  category?: string | null;
  note?: string | null;
  receiptRef?: string | null;
  shares: SplitShareInputRequest[];
}

export interface UpdateSplitExpensePayload {
  payerParticipantId?: string | null;
  title: string;
  totalMinor: number;
  splitMethod: SplitMethodWire;
  expenseDate: string;
  category?: string | null;
  note?: string | null;
  receiptRef?: string | null;
  shares: SplitShareInputRequest[];
  version?: number | null;
}

export interface SplitGroupMember {
  participantId: string;
  displayName: string;
  isGuest: boolean;
  role: GroupMemberRole;
  joinedAt: string;
}

export interface SplitGroupRecord {
  id: string;
  name: string;
  description: string | null;
  createdByUserId: string;
  members: SplitGroupMember[];
  createdAt: string;
}

export interface CreateSplitGroupPayload {
  name: string;
  description?: string | null;
  memberParticipantIds?: string[];
}

export interface SimplifiedTransfer {
  fromParticipantId: string;
  fromName: string;
  toParticipantId: string;
  toName: string;
  amountMinor: number;
}

export interface GroupSimplifyResponse {
  groupId: string;
  suggestedTransfers: SimplifiedTransfer[];
  calculatedAt: string;
}

export interface SplitActivityItem {
  id: string;
  aggregateType: string;
  aggregateId: string;
  actorUserId: string;
  action: string;
  detailsJson: string | null;
  createdAt: string;
}
