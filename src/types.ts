export const states = ['Unmatched', 'Matched', 'Suspense', 'Excluded'] as const
export type State = typeof states[number]
export interface Batch { id: string; labId: string; status: 'Open' | 'Posted'; expectedAmount: string }
export interface Charge { id: string; labId: string; claimId: string; code: string; dateOfService: string; amount: string }
export interface Allocation { chargeId: string; amount: string }
export interface Line {
  id: string; batchId: string; claimId: string; code: string; originalCode?: string; dateOfService: string
  billed: string; paid: string; adjustments: string; state: State; allocations: Allocation[]
  version: number; reason?: string; remark?: string
}
export type Change = { chargeIds: string[] } | { state: Exclude<State, 'Matched'>; reason?: string }
