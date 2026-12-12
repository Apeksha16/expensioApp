package com.expensio.backend.subscriptions.repository;

import com.expensio.backend.subscriptions.domain.SubscriptionOutboxEvent;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface SubscriptionOutboxEventRepository extends JpaRepository<SubscriptionOutboxEvent, UUID> {
}
