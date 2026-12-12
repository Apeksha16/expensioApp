package com.expensio.backend.notifications.repository;

import com.expensio.backend.notifications.domain.UserNotification;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface NotificationRepository extends JpaRepository<UserNotification, UUID> {

    @Query("""
            SELECT n FROM UserNotification n
            WHERE n.userId = :userId
            ORDER BY n.createdAt DESC, n.id DESC
            """)
    List<UserNotification> findFirstPage(@Param("userId") UUID userId, Pageable pageable);

    @Query("""
            SELECT n FROM UserNotification n
            WHERE n.userId = :userId
              AND (n.createdAt < :cursorAt OR (n.createdAt = :cursorAt AND n.id < :cursorId))
            ORDER BY n.createdAt DESC, n.id DESC
            """)
    List<UserNotification> findAfterCursor(
            @Param("userId") UUID userId,
            @Param("cursorAt") Instant cursorAt,
            @Param("cursorId") UUID cursorId,
            Pageable pageable
    );

    long countByUserIdAndReadAtIsNull(UUID userId);

    Optional<UserNotification> findByIdAndUserId(UUID id, UUID userId);

    @Modifying
    @Query("UPDATE UserNotification n SET n.readAt = :readAt WHERE n.userId = :userId AND n.readAt IS NULL")
    int markAllRead(@Param("userId") UUID userId, @Param("readAt") Instant readAt);
}
