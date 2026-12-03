import React from 'react';
import { AuthHeroVisual } from './AuthHeroVisual';

/** @deprecated Prefer AuthHeroVisual kind="phone" — kept for existing imports. */
export function MobileHeroVisual() {
  return <AuthHeroVisual kind="phone" />;
}
