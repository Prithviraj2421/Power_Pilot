import { useState } from 'react';
import { detectTier, type QualityTier } from './qualityTier';

/** Decides the tier once for this visit. */
export function useQualityTier(): QualityTier {
  const [tier] = useState<QualityTier>(() => detectTier());
  return tier;
}
