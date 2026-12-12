/**
 * Neumaier compensated summation reduces accumulated binary rounding error.
 * It does not make binary floats or SQLite REAL exact decimal accounting.
 */
export class CompensatedSum {
  private total = 0;
  private correction = 0;

  add(value: number): number {
    const next = this.total + value;
    if (!Number.isFinite(next) || !Number.isFinite(value) || !Number.isFinite(this.total)) {
      this.total = next;
      this.correction = 0;
      return this.total;
    }
    this.correction +=
      Math.abs(this.total) >= Math.abs(value)
        ? this.total - next + value
        : value - next + this.total;
    this.total = next;
    return this.value();
  }

  value(): number {
    return this.total + this.correction;
  }
}

export function compensatedSum<T>(values: readonly T[], valueOf: (value: T) => number): number {
  const sum = new CompensatedSum();
  for (const value of values) sum.add(valueOf(value));
  return sum.value();
}
