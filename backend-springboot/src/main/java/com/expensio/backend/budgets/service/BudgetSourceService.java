package com.expensio.backend.budgets.service;

import com.expensio.backend.budgets.config.BudgetsProperties;
import com.expensio.backend.budgets.domain.BudgetSource;
import com.expensio.backend.onboarding.UserEmployment;
import com.expensio.backend.onboarding.UserEmploymentRepository;
import com.expensio.backend.onboarding.UserFinancialProfile;
import com.expensio.backend.onboarding.UserFinancialProfileRepository;
import org.springframework.stereotype.Service;

import java.util.UUID;

@Service
public class BudgetSourceService {

    public record SourceBalance(boolean configured, long totalMinor, String currency) {
    }

    private final UserEmploymentRepository employmentRepository;
    private final UserFinancialProfileRepository financialProfileRepository;
    private final BudgetsProperties properties;

    public BudgetSourceService(
            UserEmploymentRepository employmentRepository,
            UserFinancialProfileRepository financialProfileRepository,
            BudgetsProperties properties) {
        this.employmentRepository = employmentRepository;
        this.financialProfileRepository = financialProfileRepository;
        this.properties = properties;
    }

    public SourceBalance getSourceBalance(UUID userId, BudgetSource source) {
        if (source == BudgetSource.INCOME) {
            UserEmployment emp = employmentRepository.findById(userId).orElse(null);
            if (emp == null || emp.getMonthlyIncomeMinor() == null) {
                return new SourceBalance(false, 0L, properties.getDefaultCurrency());
            }
            return new SourceBalance(true, Math.max(0L, emp.getMonthlyIncomeMinor()), emp.getCurrency());
        }

        UserFinancialProfile fin = financialProfileRepository.findById(userId).orElse(null);
        if (fin == null || fin.getCashBalanceMinor() == null) {
            return new SourceBalance(false, 0L, properties.getDefaultCurrency());
        }
        return new SourceBalance(true, Math.max(0L, fin.getCashBalanceMinor()), fin.getCurrency());
    }
}
