export interface WeightedProgressItem {
  progress: number;
  weight?: number;
}

function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

/**
 * Generate a 1-based WBS hierarchical code such as "1", "1.2", or "1.2.3".
 */
export function buildWbsCode(parentCode: string | null, index: number): string {
  if (!Number.isInteger(index) || index < 1) {
    throw new RangeError(`WBS index must be a positive integer (1-based), received ${index}`);
  }
  const normalizedParent = parentCode?.trim();
  return normalizedParent ? `${normalizedParent}.${index}` : `${index}`;
}

/**
 * Compare two WBS codes numerically by segment so "1.2" sorts before "1.10".
 */
export function compareWbsCodes(a: string, b: string): number {
  const partsA = a.split(".").map((segment) => Number.parseInt(segment, 10) || 0);
  const partsB = b.split(".").map((segment) => Number.parseInt(segment, 10) || 0);
  const maxLength = Math.max(partsA.length, partsB.length);

  for (let i = 0; i < maxLength; i += 1) {
    const segA = partsA[i] ?? 0;
    const segB = partsB[i] ?? 0;
    if (segA !== segB) {
      return segA - segB;
    }
  }

  return partsA.length - partsB.length;
}

/**
 * Calculate clamped, rounded weighted progress (0-100) from child WBS tasks.
 */
export function calculateWeightedProgress(children: WeightedProgressItem[]): number {
  if (children.length === 0) return 0;

  let weightedSum = 0;
  let totalWeight = 0;

  for (const child of children) {
    const weight = child.weight ?? 1;
    if (!Number.isFinite(weight) || weight <= 0) continue;
    weightedSum += clampProgress(child.progress) * weight;
    totalWeight += weight;
  }

  if (totalWeight <= 0) return 0;
  return Math.round(weightedSum / totalWeight);
}
