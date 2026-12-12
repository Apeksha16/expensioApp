import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React from 'react';
import { BudgetDetailScreen } from '../screens/budgets/BudgetDetailScreen';
import { BudgetsScreen } from '../screens/budgets/BudgetsScreen';
import { NotificationsScreen } from '../screens/notifications/NotificationsScreen';
import type { BudgetItem } from '../types/budgets';

export type BudgetsStackParamList = {
  BudgetsHome: undefined;
  BudgetDetail: { budgetId: string; month: number; year: number; budget?: BudgetItem };
  Notifications: undefined;
};

const Stack = createNativeStackNavigator<BudgetsStackParamList>();

export function BudgetsStack() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="BudgetsHome" component={BudgetsScreen} />
      <Stack.Screen name="BudgetDetail" component={BudgetDetailScreen} />
      <Stack.Screen name="Notifications" component={NotificationsScreen} />
    </Stack.Navigator>
  );
}
