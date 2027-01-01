export function calculateWeightedAverageCost(
  oldQuantity: number,
  oldAverageCost: string | number,
  addedQuantity: number,
  unitCost: number,
): string {
  if (!Number.isInteger(oldQuantity) || oldQuantity < 0) {
    throw new Error(`Invalid oldQuantity: ${oldQuantity}`);
  }
  if (!Number.isInteger(addedQuantity) || addedQuantity <= 0) {
    throw new Error(`Invalid addedQuantity: ${addedQuantity}`);
  }
  if (!Number.isFinite(unitCost) || unitCost < 0) {
    throw new Error(`Invalid unitCost: ${unitCost}`);
  }

  const parsedOldCost =
    typeof oldAverageCost === 'number'
      ? oldAverageCost
      : Number.parseFloat(oldAverageCost);
  const safeOldCost = Number.isFinite(parsedOldCost) && parsedOldCost >= 0 ? parsedOldCost : 0;

  const totalQuantity = oldQuantity + addedQuantity;
  const weighted =
    (oldQuantity * safeOldCost + addedQuantity * unitCost) / totalQuantity;

  return weighted.toFixed(4);
}
