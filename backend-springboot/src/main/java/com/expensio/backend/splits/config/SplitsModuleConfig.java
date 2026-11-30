package com.expensio.backend.splits.config;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Configuration
@EnableConfigurationProperties(SplitsProperties.class)
public class SplitsModuleConfig {
}
