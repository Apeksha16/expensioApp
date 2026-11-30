package com.expensio.backend.budgets.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "budget_carry_forward_log")
public class BudgetCarryForwardLog {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false, updatable = false)
    private UUID userId;

    @Column(name = "original_budget_id", nullable = false, updatable = false)
    private UUID originalBudgetId;

    @Column(name = "generated_budget_id", updatable = false)
    private UUID generatedBudgetId;

    @Column(name = "source_month", nullable = false, updatable = false)
    private int sourceMonth;

    @Column(name = "source_year", nullable = false, updatable = false)
    private int sourceYear;

    @Column(name = "target_month", nullable = false, updatable = false)
    private int targetMonth;

    @Column(name = "target_year", nullable = false, updatable = false)
    private int targetYear;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 32, updatable = false)
    private CarryForwardStatus status;

    @Column(name = "reason", columnDefinition = "TEXT", updatable = false)
    private String reason;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    public BudgetCarryForwardLog() {
    }

    public BudgetCarryForwardLog(
            UUID userId,
            UUID originalBudgetId,
            UUID generatedBudgetId,
            int sourceMonth,
            int sourceYear,
            int targetMonth,
            int targetYear,
            CarryForwardStatus status,
            String reason) {
        this.userId = userId;
        this.originalBudgetId = originalBudgetId;
        this.generatedBudgetId = generatedBudgetId;
        this.sourceMonth = sourceMonth;
        this.sourceYear = sourceYear;
        this.targetMonth = targetMonth;
        this.targetYear = targetYear;
        this.status = status;
        this.reason = reason;
    }

    @PrePersist
    public void onCreate() {
        if (this.createdAt == null) {
            this.createdAt = Instant.now();
        }
    }

    public UUID getId() {
        return id;
    }

    public UUID getUserId() {
        return userId;
    }

    public UUID getOriginalBudgetId() {
        return originalBudgetId;
    }

    public UUID getGeneratedBudgetId() {
        return generatedBudgetId;
    }

    public int getSourceMonth() {
        return sourceMonth;
    }

    public int getSourceYear() {
        return sourceYear;
    }

    public int getTargetMonth() {
        return targetMonth;
    }

    public int getTargetYear() {
        return targetYear;
    }

    public CarryForwardStatus getStatus() {
        return status;
    }

    public String getReason() {
        return reason;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
