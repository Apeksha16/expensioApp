import { getPasswordRequirementChecks } from '../../utils/validation';

export type StrengthLevel = 'empty' | 'weak' | 'fair' | 'good' | 'strong';

export function getPasswordStrength(password: string): {
  level: StrengthLevel;
  score: number;
  metCount: number;
  total: number;
  hint: string;
} {
  if (!password) {
    return { level: 'empty', score: 0, metCount: 0, total: 6, hint: 'Use 8+ characters with mixed case, a number, and a symbol.' };
  }
  const checks = getPasswordRequirementChecks(password);
  const metCount = checks.filter((item) => item.met).length;
  const total = checks.length;
  const score = metCount / total;

  if (metCount <= 2) {
    return { level: 'weak', score, metCount, total, hint: 'Too weak — add uppercase, a number, and a symbol.' };
  }
  if (metCount <= 4) {
    return { level: 'fair', score, metCount, total, hint: 'Getting there — cover every requirement.' };
  }
  if (metCount === 5) {
    return { level: 'good', score, metCount, total, hint: 'Almost strong — one more requirement left.' };
  }
  return { level: 'strong', score, metCount, total, hint: 'Strong password.' };
}
