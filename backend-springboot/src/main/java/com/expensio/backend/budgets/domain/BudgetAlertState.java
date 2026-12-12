package com.expensio.backend.budgets.domain;

import jakarta.persistence.*;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(
        name = "budget_alert_state",
        uniqueConstraints = @UniqueConstraint(
                name = "uq_budget_alert_state_period_threshold",
                columnNames = {"budget_id", "period_start", "threshold"}
        )
)
public class BudgetAlertState {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "budget_id", nullable = false)
    private UUID budgetId;

    @Column(name = "period_start", nullable = false)
    private LocalDate periodStart;

    @Column(name = "threshold", nullable = false)
    private int threshold;

    @Column(name = "fired_at", nullable = false)
    private Instant firedAt;

    public BudgetAlertState() {
    }

    public BudgetAlertState(UUID budgetId, LocalDate periodStart, int threshold, Instant firedAt) {
        this.budgetId = budgetId;
        this.periodStart = periodStart;
        this.threshold = threshold;
        this.firedAt = firedAt;
    }

    public UUID getId() {
        return id;
    }

    public void setId(UUID id) {
        this.id = id;
    }

    public UUID getBudgetId() {
        return budgetId;
    }

    public LocalDate getPeriodStart() {
        return periodStart;
    }

    public int getThreshold() {
        return threshold;
    }

    public Instant getFiredAt() {
        return firedAt;
    }
}
