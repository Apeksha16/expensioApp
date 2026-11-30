package com.expensio.backend.splits.repository;

import com.expensio.backend.splits.domain.SplitGroupMember;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SplitGroupMemberRepository extends JpaRepository<SplitGroupMember, UUID> {

    List<SplitGroupMember> findByGroupIdAndLeftAtIsNull(UUID groupId);

    List<SplitGroupMember> findByGroupId(UUID groupId);

    Optional<SplitGroupMember> findByGroupIdAndParticipantId(UUID groupId, UUID participantId);

    boolean existsByGroupIdAndParticipantIdAndLeftAtIsNull(UUID groupId, UUID participantId);
}
