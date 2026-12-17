// Fixture source for `bun scripts/gate/mutation.ts self-test`: every operator of the fixed table appears here, so
// the operator/order/id checks are meaningful. It is never imported by a product test.

export function classify(value: boolean, limit: number): string {
  if (value === true && limit > 0) return "yes";
  if (value !== false || limit <= 0) return "no";
  return limit >= 10 ? "big" : "small";
}

export function window(size: number, atLeast: number): boolean {
  return size > atLeast && size < atLeast * 2;
}
