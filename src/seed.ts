import type { Batch, Charge, Line } from './types'
import { valid } from './batch/readiness'

export function seed() {
  const labId = 'LAB-A'
  const batches: Batch[] = [
    { id: 'B-104', labId, status: 'Open', expectedAmount: '505.00' },
    { id: 'B-105', labId, status: 'Posted', expectedAmount: '120.00' },
    { id: 'B-500', labId, status: 'Open', expectedAmount: '500.00' },
  ]
  const date = (day: string) => '2026-10-' + day
  const charges: Charge[] = [
    ['CH-11','C-501','88305','01','250.00'], ['CH-12','C-501','88342','01','150.00'],
    ['CH-21','C-502','88305','01','300.00'], ['CH-31','C-503','88307','01','250.00'],
    ['CH-41','C-504','88305','02','250.00'], ['CH-42','C-504','88305','02','250.00'],
    ['CH-51','C-505','88312','02','95.00'], ['CH-61','C-506','88300','03','40.00'],
  ].map(([id, claimId, code, day, amount]) => ({ id, claimId, code, dateOfService: date(day), amount, labId }))
  const lines: Line[] = [
    ['C-501','88305','01','250.00','120.00','130.00'],
    ['C-501','88342','01','150.00','30.00','120.00'],
    ['C-502','88305','01','-300.00','-200.00','-100.00'],
    ['C-502','88305','01','300.00','180.00','120.00'],
    ['C-503','88305','01','250.00','100.00','150.00','88307'],
    ['C-504','88305','02','500.00','200.00','300.00'],
    ['C-999','88104','02','80.00','50.00','30.00'],
    ['C-505','88312','02','95.00','0.00','95.00'],
    ['C-506','88300','03','40.00','25.00','10.00'],
  ].map(([claimId, code, day, billed, paid, adjustments, originalCode], i) => ({
    id: 'L-' + (i + 1), batchId: 'B-104', claimId, code, originalCode, dateOfService: date(day),
    billed, paid, adjustments, state: 'Unmatched', allocations: [], version: 1,
  }))
  lines[6].remark = '<img src=x onerror=alert(1)>'
  lines.push({ ...lines[0], id: 'P-1', batchId: 'B-105' })
  for (let i = 1; i <= 500; i++) {
    lines.push({ id: 'S-' + String(i).padStart(3, '0'), batchId: 'B-500', claimId: 'DEMO-' + i,
      code: '88305', dateOfService: date('02'), billed: '1.00', paid: '1.00', adjustments: '0.00',
      state: 'Unmatched', version: 1, allocations: [] })
  }
  for (const line of lines) {
    const matches = charges.filter(charge => charge.claimId === line.claimId &&
      charge.dateOfService === line.dateOfService && charge.code === (line.originalCode ?? line.code))
    if (valid(line) && matches.length === 1) {
      line.state = 'Matched'
      line.allocations = [{ chargeId: matches[0].id, amount: line.paid }]
    }
  }
  return { batches, lines, charges }
}
