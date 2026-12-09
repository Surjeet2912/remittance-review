export function parseCents(s: string): number {
  if (s !== s.trim() || !/^-?\d+\.\d{2}$/.test(s)) throw new TypeError('Expected an amount with two decimals')
  const result = Number(BigInt(s.replace('.', '')))
  if (!Number.isSafeInteger(result)) throw new RangeError('Amount exceeds safe integer cents')
  return result
}

export function decimalCents(c: number): string {
  const digits = String(Math.abs(c)).padStart(3, '0')
  return (c < 0 ? '-' : '') + digits.slice(0, -2) + '.' + digits.slice(-2)
}

export function formatCents(c: number): string {
  const [whole, cents] = decimalCents(Math.abs(c)).split('.')
  return (c < 0 ? '−' : '') + '$' + whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + cents
}
