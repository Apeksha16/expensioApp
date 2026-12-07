import type { ComponentProps } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';

type IconName = ComponentProps<typeof Ionicons>['name'];

const ICONS: Record<string, IconName> = {
  food: 'restaurant',
  groceries: 'cart',
  shopping: 'bag-handle',
  travel: 'airplane',
  transport: 'car-sport',
  entertainment: 'film',
  healthcare: 'medkit',
  education: 'school',
  bills: 'receipt',
  rent: 'home',
  personal_care: 'sparkles',
  fitness: 'barbell',
  pets: 'paw',
  gifts: 'gift',
  subscriptions: 'card',
  cafe: 'cafe',
  fuel: 'speedometer',
  kids: 'people',
  insurance: 'shield-checkmark',
  savings: 'wallet',
  charity: 'heart',
  utilities: 'flash',
  phone: 'call',
  clothing: 'shirt',
  others: 'ellipsis-horizontal',
};

export const BUDGET_ICON_IDS = Object.keys(ICONS);

export function budgetIconName(iconId: string | null | undefined): IconName {
  if (!iconId) return 'pie-chart';
  return ICONS[iconId] ?? 'pie-chart';
}
