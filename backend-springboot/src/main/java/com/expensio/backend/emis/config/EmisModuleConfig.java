package com.expensio.backend.emis.config;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Configuration
@EnableConfigurationProperties(EmisProperties.class)
public class EmisModuleConfig {
}
