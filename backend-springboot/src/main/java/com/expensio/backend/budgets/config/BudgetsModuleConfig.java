package com.expensio.backend.budgets.config;

import com.expensio.backend.budgets.policy.BudgetExpenseProvider;
import com.expensio.backend.budgets.policy.DefaultBudgetExpenseProvider;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class BudgetsModuleConfig {

    @Bean
    @ConditionalOnMissingBean(BudgetExpenseProvider.class)
    public BudgetExpenseProvider defaultBudgetExpenseProvider() {
        return new DefaultBudgetExpenseProvider();
    }
}
