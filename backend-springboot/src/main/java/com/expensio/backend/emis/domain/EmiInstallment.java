package com.expensio.backend.emis.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "emi_installments")
public class EmiInstallment {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "emi_id", nullable = false, updatable = false)
    private UUID emiId;

    @Column(name = "sequence_number", nullable = false)
    private int sequenceNumber;

    @Column(name = "installment_month", nullable = false, length = 7)
    private String installmentMonth;

    @Column(name = "due_date", nullable = false)
    private LocalDate dueDate;

    @Column(name = "expected_amount_minor", nullable = false)
    private Long expectedAmountMinor;

    @Column(name = "historical_paid", nullable = false)
    private boolean historicalPaid = false;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    public EmiInstallment() {
    }

    public EmiInstallment(
            UUID emiId,
            int sequenceNumber,
            String installmentMonth,
            LocalDate dueDate,
            Long expectedAmountMinor,
            boolean historicalPaid) {
        this.emiId = emiId;
        this.sequenceNumber = sequenceNumber;
        this.installmentMonth = installmentMonth;
        this.dueDate = dueDate;
        this.expectedAmountMinor = expectedAmountMinor;
        this.historicalPaid = historicalPaid;
    }

    @PrePersist
    public void onCreate() {
        Instant now = Instant.now();
        if (createdAt == null) createdAt = now;
        if (updatedAt == null) updatedAt = now;
    }

    @PreUpdate
    public void onUpdate() {
        updatedAt = Instant.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getEmiId() { return emiId; }
    public int getSequenceNumber() { return sequenceNumber; }
    public String getInstallmentMonth() { return installmentMonth; }
    public LocalDate getDueDate() { return dueDate; }
    public void setDueDate(LocalDate dueDate) { this.dueDate = dueDate; }
    public Long getExpectedAmountMinor() { return expectedAmountMinor; }
    public void setExpectedAmountMinor(Long expectedAmountMinor) { this.expectedAmountMinor = expectedAmountMinor; }
    public boolean isHistoricalPaid() { return historicalPaid; }
    public void setHistoricalPaid(boolean historicalPaid) { this.historicalPaid = historicalPaid; }
}
