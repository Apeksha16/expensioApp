package com.expensio.backend.splits.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "split_shares")
public class SplitShare {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "split_expense_id", nullable = false, updatable = false)
    private UUID splitExpenseId;

    @Column(name = "participant_id", nullable = false, updatable = false)
    private UUID participantId;

    @Column(name = "share_minor", nullable = false)
    private Long shareMinor;

    @Column(name = "percentage_bps")
    private Integer percentageBps;

    @Column(name = "weight")
    private Integer weight;

    @Enumerated(EnumType.STRING)
    @Column(name = "review_status", nullable = false, length = 20)
    private ShareReviewStatus reviewStatus = ShareReviewStatus.PENDING;

    @Column(name = "flag_reason", length = 300)
    private String flagReason;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    public SplitShare() {
    }

    public SplitShare(UUID splitExpenseId, UUID participantId, Long shareMinor, Integer percentageBps, Integer weight) {
        this.splitExpenseId = splitExpenseId;
        this.participantId = participantId;
        this.shareMinor = shareMinor;
        this.percentageBps = percentageBps;
        this.weight = weight;
    }

    @PrePersist
    public void onCreate() {
        if (createdAt == null) createdAt = Instant.now();
        if (reviewStatus == null) reviewStatus = ShareReviewStatus.PENDING;
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getSplitExpenseId() { return splitExpenseId; }
    public UUID getParticipantId() { return participantId; }
    public Long getShareMinor() { return shareMinor; }
    public void setShareMinor(Long shareMinor) { this.shareMinor = shareMinor; }
    public Integer getPercentageBps() { return percentageBps; }
    public Integer getWeight() { return weight; }
    public ShareReviewStatus getReviewStatus() { return reviewStatus; }
    public void setReviewStatus(ShareReviewStatus reviewStatus) { this.reviewStatus = reviewStatus; }
    public String getFlagReason() { return flagReason; }
    public void setFlagReason(String flagReason) { this.flagReason = flagReason; }
    public Instant getCreatedAt() { return createdAt; }
}
