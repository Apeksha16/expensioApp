package com.expensio.backend.subscriptions.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "subscriptions")
public class Subscription {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false, updatable = false)
    private UUID userId;

    @Column(name = "title", nullable = false, length = 160)
    private String title;

    @Column(name = "amount_minor", nullable = false)
    private Long amountMinor;

    @Column(name = "currency", nullable = false, length = 3)
    private String currency = "INR";

    @Column(name = "category", nullable = false, length = 100)
    private String category = "Others";

    @Column(name = "icon", length = 100)
    private String icon;

    @Column(name = "billing_day", nullable = false)
    private short billingDay;

    @Column(name = "billing_timezone", nullable = false, length = 64)
    private String billingTimezone = "Asia/Kolkata";

    @Column(name = "last_paid_month", length = 7)
    private String lastPaidMonth;

    @Version
    @Column(name = "version", nullable = false)
    private Long version = 0L;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    public Subscription() {
    }

    public Subscription(
            UUID userId,
            String title,
            Long amountMinor,
            String currency,
            String category,
            String icon,
            short billingDay,
            String billingTimezone) {
        this.userId = userId;
        this.title = title;
        this.amountMinor = amountMinor;
        this.currency = currency != null ? currency : "INR";
        this.category = category != null ? category : "Others";
        this.icon = icon;
        this.billingDay = billingDay;
        this.billingTimezone = billingTimezone != null ? billingTimezone : "Asia/Kolkata";
    }

    @PrePersist
    public void onCreate() {
        Instant now = Instant.now();
        if (createdAt == null) createdAt = now;
        if (updatedAt == null) updatedAt = now;
        if (version == null) version = 0L;
    }

    @PreUpdate
    public void onUpdate() {
        updatedAt = Instant.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getUserId() { return userId; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public Long getAmountMinor() { return amountMinor; }
    public void setAmountMinor(Long amountMinor) { this.amountMinor = amountMinor; }
    public String getCurrency() { return currency; }
    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }
    public String getIcon() { return icon; }
    public void setIcon(String icon) { this.icon = icon; }
    public short getBillingDay() { return billingDay; }
    public void setBillingDay(short billingDay) { this.billingDay = billingDay; }
    public String getBillingTimezone() { return billingTimezone; }
    public void setBillingTimezone(String billingTimezone) { this.billingTimezone = billingTimezone; }
    public String getLastPaidMonth() { return lastPaidMonth; }
    public void setLastPaidMonth(String lastPaidMonth) { this.lastPaidMonth = lastPaidMonth; }
    public Long getVersion() { return version; }
    public void setVersion(Long version) { this.version = version; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getDeletedAt() { return deletedAt; }
    public void setDeletedAt(Instant deletedAt) { this.deletedAt = deletedAt; }
    public boolean isDeleted() { return deletedAt != null; }
}
