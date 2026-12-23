import { prisma } from './db';
import { getOrSet, invalidate } from './cache';

export const SETTINGS_KEY = 'system:settings';
const SETTINGS_TTL = 60; // seconds

export const DEFAULT_SETTINGS = {
  key: 'default',
  deliveryFeeFlat: 100,
  deliveryFeeRule: 'FLAT',
  defaultToleranceType: 'PERCENT',
  defaultToleranceValue: 5,
  approvalTimeoutMinutes: 5,
  disputeWindowHours: 24,
  timeoutAction: 'EXPIRED'
};

export const TOLERANCE_TYPES = ['PERCENT', 'FIXED_PKR'];
export const TIMEOUT_ACTIONS = ['EXPIRED', 'ESCALATED'];

/**
 * Validates tolerance inputs. Pass allowNull=true for Item/Category overrides
 * so passing both null clears the override back to inherited defaults.
 */
export function validateToleranceInput(toleranceType, toleranceValue, allowNull = false) {
  if (allowNull && (toleranceType === null || toleranceType === '') && (toleranceValue === null || toleranceValue === '')) {
    return { toleranceType: null, toleranceValue: null };
  }
  if (!TOLERANCE_TYPES.includes(toleranceType)) {
    return { error: `toleranceType must be one of: ${TOLERANCE_TYPES.join(', ')}` };
  }
  const num = Number(toleranceValue);
  if (!Number.isInteger(num) || num < 0) {
    return { error: 'toleranceValue must be a whole number >= 0' };
  }
  if (toleranceType === 'PERCENT' && num > 100) {
    return { error: 'Percentage tolerance must be between 0 and 100' };
  }
  if (toleranceType === 'FIXED_PKR' && num > 50000) {
    return { error: 'Fixed PKR tolerance must be between 0 and 50000' };
  }
  return { toleranceType, toleranceValue: num };
}

/**
 * Resolves the effective tolerance for an item using priority:
 *   Item override -> Category override -> Global SystemSetting
 */
export function resolveItemTolerance(item, category, settings) {
  if (item && item.toleranceType && item.toleranceValue !== null && item.toleranceValue !== undefined) {
    return { type: item.toleranceType, value: item.toleranceValue, source: 'ITEM' };
  }
  if (category && category.toleranceType && category.toleranceValue !== null && category.toleranceValue !== undefined) {
    return { type: category.toleranceType, value: category.toleranceValue, source: 'CATEGORY' };
  }
  return {
    type: settings.defaultToleranceType,
    value: settings.defaultToleranceValue,
    source: 'GLOBAL'
  };
}

export async function getSystemSettings() {
  const { value } = await getOrSet(SETTINGS_KEY, SETTINGS_TTL, async () => {
    const row = await prisma.systemSetting.findUnique({ where: { key: 'default' } });
    if (row) return row;
    return prisma.systemSetting.upsert({
      where: { key: 'default' },
      update: {},
      create: DEFAULT_SETTINGS
    });
  });
  return value;
}

export function invalidateSystemSettings() {
  return invalidate(SETTINGS_KEY);
}
