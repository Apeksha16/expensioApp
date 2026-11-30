package com.expensio.backend.expenses.config;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Configuration
@EnableConfigurationProperties(ExpensesProperties.class)
public class ExpensesModuleConfig {
}
