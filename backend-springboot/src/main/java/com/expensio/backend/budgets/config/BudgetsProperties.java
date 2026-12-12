package com.expensio.backend.budgets.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.ArrayList;
import java.util.List;

@ConfigurationProperties(prefix = "app.budgets")
public class BudgetsProperties {

    private String defaultIconId = "others";
    private String defaultCurrency = "INR";
    private int nearLimitThresholdPercent = 80;
    private List<String> reservedCategories = new ArrayList<>(List.of("others"));
    private List<String> iconAllowlist = new ArrayList<>(List.of(
            "food", "groceries", "shopping", "travel",
            "transport", "entertainment", "healthcare", "education",
            "bills", "rent", "personal_care", "fitness", "pets",
            "gifts", "subscriptions", "cafe", "fuel", "kids",
            "insurance", "savings", "charity", "utilities", "phone",
            "clothing", "others"
    ));
    private int mutationsPerMinute = 30;

    public String getDefaultIconId() {
        return defaultIconId;
    }

    public void setDefaultIconId(String defaultIconId) {
        this.defaultIconId = defaultIconId;
    }

    public String getDefaultCurrency() {
        return defaultCurrency;
    }

    public void setDefaultCurrency(String defaultCurrency) {
        this.defaultCurrency = defaultCurrency;
    }

    public int getNearLimitThresholdPercent() {
        return nearLimitThresholdPercent;
    }

    public void setNearLimitThresholdPercent(int nearLimitThresholdPercent) {
        this.nearLimitThresholdPercent = nearLimitThresholdPercent;
    }

    public List<String> getReservedCategories() {
        return reservedCategories;
    }

    public void setReservedCategories(List<String> reservedCategories) {
        this.reservedCategories = reservedCategories != null ? reservedCategories : new ArrayList<>();
    }

    public List<String> getIconAllowlist() {
        return iconAllowlist;
    }

    public void setIconAllowlist(List<String> iconAllowlist) {
        this.iconAllowlist = iconAllowlist != null ? iconAllowlist : new ArrayList<>();
    }

    public int getMutationsPerMinute() {
        return mutationsPerMinute;
    }

    public void setMutationsPerMinute(int mutationsPerMinute) {
        this.mutationsPerMinute = mutationsPerMinute;
    }
}
