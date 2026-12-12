package com.expensio.backend.subscriptions.config;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Configuration
@EnableConfigurationProperties(SubscriptionsProperties.class)
public class SubscriptionsModuleConfig {
}
