import type { ValidationStatus } from '../types/medical';

export const APPROVED_SOURCES = [
  'AHA',
  'ACC',
  'ADA',
  'KDIGO',
  'MAYO',
  'CLEVELAND',
  'WHO',
  'GINA',
  'GOLD',
  'ACR',
  'FDA',
  'EMA',
  'ESC',
] as const;

export const ApprovedSources = {
  list: APPROVED_SOURCES,
  isApproved(source: string): boolean {
    if (!source) return false;
    const upper = source.toUpperCase();
    return APPROVED_SOURCES.some((approved) => upper.includes(approved));
  },
};

export const KnowledgeValidator = {
  isTrusted(source: string): boolean {
    if (!source.trim()) return false;
    return ApprovedSources.isApproved(source);
  },

  evaluate(params: {
    source: string;
    lastUpdated: string;
    status: string;
  }): ValidationStatus {
    const { source, lastUpdated, status } = params;
    const trusted = this.isTrusted(source);
    const updatedDate = new Date(lastUpdated);
    const now = new Date();
    const diffMs = now.getTime() - updatedDate.getTime();
    const days = Number.isNaN(diffMs) ? 999 : Math.floor(diffMs / (1000 * 60 * 60 * 24));
    const dateStr = Number.isNaN(updatedDate.getTime())
      ? lastUpdated
      : updatedDate.toISOString().split('T')[0];

    if (status.includes('ممنوع') || status.includes('مقيد')) {
      return {
        level: 'restricted',
        label: `⛔ ${status} - لا تستخدم - ${source}`,
        daysSinceReview: days,
        trusted,
      };
    }

    if (days > 365) {
      return {
        level: 'stale',
        label: `⚠️ قديم - تحقق - آخر مراجعة: ${dateStr} - لا تعتمد عليه وحده - ${source}`,
        daysSinceReview: days,
        trusted,
      };
    }

    if (status.includes('تحذير') || status.includes('تغير')) {
      return {
        level: 'warning',
        label: `⚠️ ${status} - ${source} - آخر مراجعة: ${dateStr}`,
        daysSinceReview: days,
        trusted,
      };
    }

    return {
      level: 'verified',
      label: `✅ ${status} - ${source} - آخر مراجعة: ${dateStr}`,
      daysSinceReview: days,
      trusted,
    };
  },
};
