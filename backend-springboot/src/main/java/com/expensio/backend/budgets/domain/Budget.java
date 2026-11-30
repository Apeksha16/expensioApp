package com.expensio.backend.budgets.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "budgets")
public class Budget {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false, updatable = false)
    private UUID userId;

    @Column(name = "name", nullable = false, length = 100)
    private String name;

    @Column(name = "category_id", nullable = false, length = 64)
    private String categoryId;

    @Column(name = "icon_id", nullable = false, length = 50)
    private String iconId;

    @Column(name = "amount_minor", nullable = false)
    private Long amountMinor;

    @Column(name = "currency", nullable = false, length = 3)
    private String currency = "INR";

    @Enumerated(EnumType.STRING)
    @Column(name = "source", nullable = false, length = 16)
    private BudgetSource source;

    @Column(name = "month", nullable = false)
    private int month;

    @Column(name = "year", nullable = false)
    private int year;

    @Column(name = "carry_forward", nullable = false)
    private boolean carryForward = false;

    @Column(name = "original_budget_id")
    private UUID originalBudgetId;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    public Budget() {
    }

    public Budget(
            UUID userId,
            String name,
            String categoryId,
            String iconId,
            Long amountMinor,
            String currency,
            BudgetSource source,
            int month,
            int year,
            boolean carryForward,
            UUID originalBudgetId) {
        this.userId = userId;
        this.name = name;
        this.categoryId = categoryId;
        this.iconId = iconId;
        this.amountMinor = amountMinor;
        this.currency = currency != null ? currency : "INR";
        this.source = source;
        this.month = month;
        this.year = year;
        this.carryForward = carryForward;
        this.originalBudgetId = originalBudgetId;
    }

    @PrePersist
    public void onCreate() {
        Instant now = Instant.now();
        this.createdAt = now;
        this.updatedAt = now;
        if (this.currency == null) {
            this.currency = "INR";
        }
    }

    @PreUpdate
    public void onUpdate() {
        this.updatedAt = Instant.now();
    }

    public UUID getId() {
        return id;
    }

    public void setId(UUID id) {
        this.id = id;
    }

    public UUID getUserId() {
        return userId;
    }

    public void setUserId(UUID userId) {
        this.userId = userId;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getCategoryId() {
        return categoryId;
    }

    public void setCategoryId(String categoryId) {
        this.categoryId = categoryId;
    }

    public String getIconId() {
        return iconId;
    }

    public void setIconId(String iconId) {
        this.iconId = iconId;
    }

    public Long getAmountMinor() {
        return amountMinor;
    }

    public void setAmountMinor(Long amountMinor) {
        this.amountMinor = amountMinor;
    }

    public String getCurrency() {
        return currency;
    }

    public void setCurrency(String currency) {
        this.currency = currency;
    }

    public BudgetSource getSource() {
        return source;
    }

    public void setSource(BudgetSource source) {
        this.source = source;
    }

    public int getMonth() {
        return month;
    }

    public void setMonth(int month) {
        this.month = month;
    }

    public int getYear() {
        return year;
    }

    public void setYear(int year) {
        this.year = year;
    }

    public boolean isCarryForward() {
        return carryForward;
    }

    public void setCarryForward(boolean carryForward) {
        this.carryForward = carryForward;
    }

    public UUID getOriginalBudgetId() {
        return originalBudgetId;
    }

    public void setOriginalBudgetId(UUID originalBudgetId) {
        this.originalBudgetId = originalBudgetId;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }
}
