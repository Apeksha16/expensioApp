package com.expensio.backend.splits.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "split_group_members")
public class SplitGroupMember {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "group_id", nullable = false, updatable = false)
    private UUID groupId;

    @Column(name = "participant_id", nullable = false, updatable = false)
    private UUID participantId;

    @Enumerated(EnumType.STRING)
    @Column(name = "role", nullable = false, length = 20)
    private GroupMemberRole role = GroupMemberRole.MEMBER;

    @Column(name = "joined_at", nullable = false, updatable = false)
    private Instant joinedAt;

    @Column(name = "left_at")
    private Instant leftAt;

    public SplitGroupMember() {
    }

    public SplitGroupMember(UUID groupId, UUID participantId, GroupMemberRole role) {
        this.groupId = groupId;
        this.participantId = participantId;
        this.role = role != null ? role : GroupMemberRole.MEMBER;
    }

    @PrePersist
    public void onCreate() {
        if (joinedAt == null) joinedAt = Instant.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getGroupId() { return groupId; }
    public UUID getParticipantId() { return participantId; }
    public GroupMemberRole getRole() { return role; }
    public void setRole(GroupMemberRole role) { this.role = role; }
    public Instant getJoinedAt() { return joinedAt; }
    public Instant getLeftAt() { return leftAt; }
    public void setLeftAt(Instant leftAt) { this.leftAt = leftAt; }
    public boolean isActive() { return leftAt == null; }
}
