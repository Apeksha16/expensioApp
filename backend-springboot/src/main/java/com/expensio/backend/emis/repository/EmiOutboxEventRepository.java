package com.expensio.backend.emis.repository;

import com.expensio.backend.emis.domain.EmiOutboxEvent;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface EmiOutboxEventRepository extends JpaRepository<EmiOutboxEvent, UUID> {
}
