package com.expensio.backend.budgets.repository;

import com.expensio.backend.budgets.domain.BudgetAlertState;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

public class BudgetAlertStateRepositoryImpl implements BudgetAlertStateRepositoryCustom {

    @PersistenceContext
    private EntityManager entityManager;

    @Override
    @SuppressWarnings("unchecked")
    public List<BudgetAlertState> insertAllIfAbsent(List<BudgetAlertState> rows) {
        if (rows == null || rows.isEmpty()) {
            return List.of();
        }
        StringBuilder sql = new StringBuilder("""
                INSERT INTO budget_alert_state (id, budget_id, period_start, threshold, fired_at)
                VALUES
                """);
        for (int i = 0; i < rows.size(); i++) {
            if (i > 0) {
                sql.append(", ");
            }
            sql.append("(?, ?, ?, ?, ?)");
        }
        sql.append("""
                 ON CONFLICT (budget_id, period_start, threshold) DO NOTHING
                RETURNING id, budget_id, period_start, threshold
                """);
        var query = entityManager.createNativeQuery(sql.toString());
        int index = 1;
        for (BudgetAlertState row : rows) {
            UUID id = row.getId() != null ? row.getId() : UUID.randomUUID();
            row.setId(id);
            query.setParameter(index++, id);
            query.setParameter(index++, row.getBudgetId());
            query.setParameter(index++, row.getPeriodStart());
            query.setParameter(index++, row.getThreshold());
            query.setParameter(index++, java.sql.Timestamp.from(row.getFiredAt()));
        }
        List<Object[]> inserted = query.getResultList();
        List<BudgetAlertState> won = new ArrayList<>();
        for (Object[] columns : inserted) {
            UUID id = (UUID) columns[0];
            rows.stream().filter(row -> id.equals(row.getId())).findFirst().ifPresent(won::add);
        }
        return won;
    }
}
