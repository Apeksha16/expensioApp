import type { CountryCode, OnboardingSlide } from '../types';

export const onboardingSlides: OnboardingSlide[] = [
  {
    id: '1',
    titleLine1: 'Take control of',
    titleAccent: 'your money',
    subtitle: 'A clear overview of what you earn, spend, and save — so decisions feel easy.',
    features: [
      { icon: 'trendingUp', label: 'See spending patterns as they move' },
      { icon: 'target', label: 'Set goals and build better habits' },
      { icon: 'activity', label: 'Know where every rupee goes' },
    ],
    visual: 'overview',
  },
  {
    id: '2',
    titleLine1: 'Split expenses',
    titleAccent: 'with ease',
    subtitle: 'Share bills with friends and settle balances without awkward follow-ups.',
    features: [
      { icon: 'users', label: 'Split dinners, trips, and rent fairly' },
      { icon: 'user', label: 'Track who owes what in real time' },
      { icon: 'checkCircle', label: 'Settle up in a tap when ready' },
    ],
    visual: 'split',
  },
  {
    id: '3',
    titleLine1: 'Budget with',
    titleAccent: 'purpose',
    subtitle: 'Plan categories that match your life, then stay on track with gentle guardrails.',
    features: [
      { icon: 'pieChart', label: 'Create budgets for what matters' },
      { icon: 'target', label: 'Watch progress toward each goal' },
      { icon: 'calendar', label: 'Adjust plans as your month changes' },
    ],
    visual: 'budget',
  },
  {
    id: '4',
    titleLine1: 'Everything money.',
    titleAccent: 'One place.',
    subtitle: 'Expenses, subscriptions, goals, and savings — unified so nothing slips through.',
    features: [
      { icon: 'bookmark', label: 'Track expenses and recurring bills' },
      { icon: 'barChart', label: 'Manage goals and savings together' },
      { icon: 'shield', label: 'One calm home for your finances' },
    ],
    visual: 'allinone',
  },
];

export const countryCodes: CountryCode[] = [
  { code: 'IN', dial: '+91', flag: '🇮🇳', name: 'India' },
  { code: 'US', dial: '+1', flag: '🇺🇸', name: 'United States' },
  { code: 'GB', dial: '+44', flag: '🇬🇧', name: 'United Kingdom' },
  { code: 'AE', dial: '+971', flag: '🇦🇪', name: 'UAE' },
  { code: 'SG', dial: '+65', flag: '🇸🇬', name: 'Singapore' },
];
