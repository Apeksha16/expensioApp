package com.expensio.backend.expenses.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "expense_participants")
public class ExpenseParticipant {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "expense_id", nullable = false, updatable = false)
    private UUID expenseId;

    @Column(name = "user_id", nullable = false, updatable = false)
    private UUID userId;

    @Column(name = "share_minor", nullable = false)
    private Long shareMinor;

    @Enumerated(EnumType.STRING)
    @Column(name = "role", nullable = false, length = 20)
    private ParticipantRole role;

    @Enumerated(EnumType.STRING)
    @Column(name = "settlement_status", nullable = false, length = 20)
    private SettlementStatus settlementStatus = SettlementStatus.UNSETTLED;

    @Column(name = "assigned_budget_id")
    private UUID assignedBudgetId;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    public ExpenseParticipant() {
    }

    public ExpenseParticipant(
            UUID expenseId,
            UUID userId,
            Long shareMinor,
            ParticipantRole role,
            SettlementStatus settlementStatus) {
        this.expenseId = expenseId;
        this.userId = userId;
        this.shareMinor = shareMinor;
        this.role = role;
        this.settlementStatus = settlementStatus != null ? settlementStatus : SettlementStatus.UNSETTLED;
    }

    @PrePersist
    public void onCreate() {
        if (createdAt == null) {
            createdAt = Instant.now();
        }
    }

    public UUID getId() {
        return id;
    }

    public void setId(UUID id) {
        this.id = id;
    }

    public UUID getExpenseId() {
        return expenseId;
    }

    public UUID getUserId() {
        return userId;
    }

    public Long getShareMinor() {
        return shareMinor;
    }

    public void setShareMinor(Long shareMinor) {
        this.shareMinor = shareMinor;
    }

    public ParticipantRole getRole() {
        return role;
    }

    public void setRole(ParticipantRole role) {
        this.role = role;
    }

    public SettlementStatus getSettlementStatus() {
        return settlementStatus;
    }

    public void setSettlementStatus(SettlementStatus settlementStatus) {
        this.settlementStatus = settlementStatus;
    }

    public UUID getAssignedBudgetId() {
        return assignedBudgetId;
    }

    public void setAssignedBudgetId(UUID assignedBudgetId) {
        this.assignedBudgetId = assignedBudgetId;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
