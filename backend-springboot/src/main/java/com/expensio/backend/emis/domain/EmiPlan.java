package com.expensio.backend.emis.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "emi_plans")
public class EmiPlan {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false, updatable = false)
    private UUID userId;

    @Column(name = "title", nullable = false, length = 50)
    private String title;

    @Column(name = "category", nullable = false, length = 64)
    private String category = "General";

    @Column(name = "icon", length = 64)
    private String icon;

    @Column(name = "lender_label", length = 100)
    private String lenderLabel;

    @Column(name = "notes", length = 300)
    private String notes;

    @Column(name = "monthly_amount_minor", nullable = false)
    private Long monthlyAmountMinor;

    @Column(name = "currency", nullable = false, length = 3)
    private String currency = "INR";

    @Column(name = "due_day", nullable = false)
    private short dueDay;

    @Column(name = "total_months", nullable = false)
    private int totalMonths;

    @Column(name = "first_installment_month", nullable = false, length = 7)
    private String firstInstallmentMonth;

    @Column(name = "last_installment_month", nullable = false, length = 7)
    private String lastInstallmentMonth;

    @Column(name = "timezone", nullable = false, length = 64)
    private String timezone = "Asia/Kolkata";

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private EmiPlanStatus status = EmiPlanStatus.ACTIVE;

    @Column(name = "historical_paid_count", nullable = false)
    private int historicalPaidCount = 0;

    @Version
    @Column(name = "version", nullable = false)
    private Long version = 0L;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "archived_at")
    private Instant archivedAt;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    public EmiPlan() {
    }

    public EmiPlan(
            UUID userId,
            String title,
            String category,
            String icon,
            String lenderLabel,
            String notes,
            Long monthlyAmountMinor,
            String currency,
            short dueDay,
            int totalMonths,
            String firstInstallmentMonth,
            String lastInstallmentMonth,
            String timezone,
            int historicalPaidCount) {
        this.userId = userId;
        this.title = title;
        this.category = category != null ? category : "General";
        this.icon = icon;
        this.lenderLabel = lenderLabel;
        this.notes = notes;
        this.monthlyAmountMinor = monthlyAmountMinor;
        this.currency = currency != null ? currency : "INR";
        this.dueDay = dueDay;
        this.totalMonths = totalMonths;
        this.firstInstallmentMonth = firstInstallmentMonth;
        this.lastInstallmentMonth = lastInstallmentMonth;
        this.timezone = timezone != null ? timezone : "Asia/Kolkata";
        this.historicalPaidCount = historicalPaidCount;
    }

    @PrePersist
    public void onCreate() {
        Instant now = Instant.now();
        if (createdAt == null) createdAt = now;
        if (updatedAt == null) updatedAt = now;
        if (version == null) version = 0L;
        if (status == null) status = EmiPlanStatus.ACTIVE;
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
    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }
    public String getIcon() { return icon; }
    public void setIcon(String icon) { this.icon = icon; }
    public String getLenderLabel() { return lenderLabel; }
    public void setLenderLabel(String lenderLabel) { this.lenderLabel = lenderLabel; }
    public String getNotes() { return notes; }
    public void setNotes(String notes) { this.notes = notes; }
    public Long getMonthlyAmountMinor() { return monthlyAmountMinor; }
    public void setMonthlyAmountMinor(Long monthlyAmountMinor) { this.monthlyAmountMinor = monthlyAmountMinor; }
    public String getCurrency() { return currency; }
    public short getDueDay() { return dueDay; }
    public void setDueDay(short dueDay) { this.dueDay = dueDay; }
    public int getTotalMonths() { return totalMonths; }
    public void setTotalMonths(int totalMonths) { this.totalMonths = totalMonths; }
    public String getFirstInstallmentMonth() { return firstInstallmentMonth; }
    public String getLastInstallmentMonth() { return lastInstallmentMonth; }
    public void setLastInstallmentMonth(String lastInstallmentMonth) { this.lastInstallmentMonth = lastInstallmentMonth; }
    public String getTimezone() { return timezone; }
    public void setTimezone(String timezone) { this.timezone = timezone; }
    public EmiPlanStatus getStatus() { return status; }
    public void setStatus(EmiPlanStatus status) { this.status = status; }
    public int getHistoricalPaidCount() { return historicalPaidCount; }
    public Long getVersion() { return version; }
    public void setVersion(Long version) { this.version = version; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getArchivedAt() { return archivedAt; }
    public void setArchivedAt(Instant archivedAt) { this.archivedAt = archivedAt; }
    public Instant getDeletedAt() { return deletedAt; }
    public void setDeletedAt(Instant deletedAt) { this.deletedAt = deletedAt; }
    public boolean isDeleted() { return deletedAt != null || status == EmiPlanStatus.DELETED; }
}
