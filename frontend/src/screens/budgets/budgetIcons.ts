import type { ComponentProps } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';

type IconName = ComponentProps<typeof Ionicons>['name'];

const ICONS: Record<string, IconName> = {
  food: 'restaurant-outline',
  groceries: 'cart-outline',
  shopping: 'bag-handle-outline',
  travel: 'airplane-outline',
  transport: 'car-outline',
  entertainment: 'film-outline',
  healthcare: 'medkit-outline',
  education: 'school-outline',
  bills: 'receipt-outline',
  rent: 'home-outline',
  personal_care: 'sparkles-outline',
  others: 'ellipsis-horizontal',
};

export function budgetIconName(iconId: string | null | undefined): IconName {
  if (!iconId) return 'pie-chart-outline';
  return ICONS[iconId] ?? 'pie-chart-outline';
}
