package com.expensio.backend.splits.repository;

import com.expensio.backend.splits.domain.SplitShare;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SplitShareRepository extends JpaRepository<SplitShare, UUID> {

    List<SplitShare> findBySplitExpenseId(UUID splitExpenseId);

    List<SplitShare> findBySplitExpenseIdIn(Collection<UUID> splitExpenseIds);

    Optional<SplitShare> findBySplitExpenseIdAndParticipantId(UUID splitExpenseId, UUID participantId);

    void deleteBySplitExpenseId(UUID splitExpenseId);
}
