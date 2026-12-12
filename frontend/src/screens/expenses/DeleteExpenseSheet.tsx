import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { BottomSheet } from '../../components/BottomSheet';
import { PrimaryButton } from '../../components/PrimaryButton';
import { expensesApi } from '../../services/api/expensesApi';
import { refreshBudgetAlerts } from '../../services/budgetAlertRefresh';
import { colors, radius, spacing, typography } from '../../theme';
import type { ExpenseItem } from '../../types/expenses';
import { formatINR } from '../../utils/format';

export function DeleteExpenseSheet({
  expense,
  onClose,
  onDeleted,
}: {
  expense: ExpenseItem | null;
  onClose: () => void;
  onDeleted: () => Promise<void> | void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const displayAmount = expense
    ? formatINR(expense.isSplit ? expense.userShare : expense.amount)
    : '';

  return (
    <BottomSheet
      visible={expense !== null}
      onClose={busy ? () => {} : onClose}
      accessibilityLabel="Delete expense"
    >
      <View style={styles.sheet}>
        <View style={styles.header}>
          <View style={styles.iconTile}>
            <Ionicons name="trash-outline" size={22} color={colors.expense} />
          </View>
          <View style={styles.titleBlock}>
            <Text style={styles.title}>Delete {expense?.name}?</Text>
            {displayAmount ? (
              <Text style={styles.amount}>{displayAmount}</Text>
            ) : null}
          </View>
        </View>
        <Text style={styles.subtitle}>
          {expense?.isSplit
            ? 'This also removes it for everyone in the split.'
            : 'This removes it from the month and from the matching budget.'}
        </Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={styles.actions}>
          <PrimaryButton
            title="Cancel"
            variant="secondary"
            disabled={busy}
            onPress={onClose}
            style={styles.flex}
          />
          <PrimaryButton
            title="Delete"
            variant="danger"
            loading={busy}
            disabled={busy}
            style={styles.flex}
            onPress={() => {
              if (!expense) return;
              setBusy(true);
              setError('');
              void expensesApi.remove(expense.id)
                .then(async () => {
                  refreshBudgetAlerts();
                  await onDeleted();
                })
                .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Unable to delete.'))
                .finally(() => setBusy(false));
            }}
          />
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheet: { gap: spacing.lg, paddingBottom: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  iconTile: {
    width: 48,
    height: 48,
    borderRadius: radius.lg,
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleBlock: { flex: 1, gap: 2 },
  title: { ...typography.h2, color: colors.accentDark },
  amount: { ...typography.captionMedium, color: colors.textSecondary, fontVariant: ['tabular-nums'] },
  subtitle: { ...typography.body, color: colors.textSecondary },
  error: { ...typography.caption, color: colors.expense },
  actions: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
});
