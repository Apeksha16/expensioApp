package com.expensio.backend.splits.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "split_expenses")
public class SplitExpense {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "group_id")
    private UUID groupId;

    @Column(name = "creator_user_id", nullable = false, updatable = false)
    private UUID creatorUserId;

    @Column(name = "payer_participant_id", nullable = false)
    private UUID payerParticipantId;

    @Column(name = "title", nullable = false, length = 120)
    private String title;

    @Column(name = "total_minor", nullable = false)
    private Long totalMinor;

    @Column(name = "currency", nullable = false, length = 3)
    private String currency = "INR";

    @Enumerated(EnumType.STRING)
    @Column(name = "split_method", nullable = false, length = 20)
    private SplitMethod splitMethod;

    @Column(name = "expense_date", nullable = false)
    private LocalDate expenseDate;

    @Column(name = "category", length = 64)
    private String category;

    @Column(name = "note", length = 500)
    private String note;

    @Column(name = "receipt_ref", length = 255)
    private String receiptRef;

    @Column(name = "linked_expense_id")
    private UUID linkedExpenseId;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private SplitExpenseStatus status = SplitExpenseStatus.ACTIVE;

    @Column(name = "replaces_expense_id")
    private UUID replacesExpenseId;

    @Version
    @Column(name = "version", nullable = false)
    private Long version = 0L;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    public SplitExpense() {
    }

    public SplitExpense(
            UUID groupId,
            UUID creatorUserId,
            UUID payerParticipantId,
            String title,
            Long totalMinor,
            String currency,
            SplitMethod splitMethod,
            LocalDate expenseDate,
            String category,
            String note,
            String receiptRef) {
        this.groupId = groupId;
        this.creatorUserId = creatorUserId;
        this.payerParticipantId = payerParticipantId;
        this.title = title;
        this.totalMinor = totalMinor;
        this.currency = currency != null ? currency : "INR";
        this.splitMethod = splitMethod;
        this.expenseDate = expenseDate;
        this.category = category;
        this.note = note;
        this.receiptRef = receiptRef;
    }

    @PrePersist
    public void onCreate() {
        Instant now = Instant.now();
        if (createdAt == null) createdAt = now;
        if (updatedAt == null) updatedAt = now;
        if (version == null) version = 0L;
        if (status == null) status = SplitExpenseStatus.ACTIVE;
    }

    @PreUpdate
    public void onUpdate() {
        updatedAt = Instant.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getGroupId() { return groupId; }
    public void setGroupId(UUID groupId) { this.groupId = groupId; }
    public UUID getCreatorUserId() { return creatorUserId; }
    public UUID getPayerParticipantId() { return payerParticipantId; }
    public void setPayerParticipantId(UUID payerParticipantId) { this.payerParticipantId = payerParticipantId; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public Long getTotalMinor() { return totalMinor; }
    public void setTotalMinor(Long totalMinor) { this.totalMinor = totalMinor; }
    public String getCurrency() { return currency; }
    public SplitMethod getSplitMethod() { return splitMethod; }
    public void setSplitMethod(SplitMethod splitMethod) { this.splitMethod = splitMethod; }
    public LocalDate getExpenseDate() { return expenseDate; }
    public void setExpenseDate(LocalDate expenseDate) { this.expenseDate = expenseDate; }
    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }
    public String getNote() { return note; }
    public void setNote(String note) { this.note = note; }
    public String getReceiptRef() { return receiptRef; }
    public void setReceiptRef(String receiptRef) { this.receiptRef = receiptRef; }
    public UUID getLinkedExpenseId() { return linkedExpenseId; }
    public void setLinkedExpenseId(UUID linkedExpenseId) { this.linkedExpenseId = linkedExpenseId; }
    public SplitExpenseStatus getStatus() { return status; }
    public void setStatus(SplitExpenseStatus status) { this.status = status; }
    public UUID getReplacesExpenseId() { return replacesExpenseId; }
    public void setReplacesExpenseId(UUID replacesExpenseId) { this.replacesExpenseId = replacesExpenseId; }
    public Long getVersion() { return version; }
    public void setVersion(Long version) { this.version = version; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
