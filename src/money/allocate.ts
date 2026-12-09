export function allocate(
  paidCents: number, charges: { id: string; amountCents: number }[],
): { chargeId: string; amountCents: number }[] {
  if (!charges.length) return []
  const weights = charges.map(charge => BigInt(Math.abs(charge.amountCents)))
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0n)
  const paid = BigInt(Math.abs(paidCents))
  const shares = weights.map(weight => totalWeight ? paid * weight / totalWeight : paid / BigInt(charges.length))
  const remainder = Number(paid - shares.reduce((sum, share) => sum + share, 0n))
  const order = charges.map((_, index) => index).sort((a, b) => {
    if (weights[a] !== weights[b]) return weights[a] > weights[b] ? -1 : 1
    return charges[a].id < charges[b].id ? -1 : charges[a].id > charges[b].id ? 1 : 0
  })
  for (const index of order.slice(0, remainder)) shares[index]++
  return charges.map((charge, index) => ({
    chargeId: charge.id, amountCents: Number(paidCents < 0 ? -shares[index] : shares[index]),
  }))
}
