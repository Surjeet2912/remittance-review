# Written answers

## 1. B-104 after import

Matched lines are L-1, L-2, L-3, L-4, L-5 and L-8. Their net paid total is $230.00, including the −$200.00 reversal on L-3. L-5 matches via its original code and L-8 matches with a $0.00 allocation.

L-6 is unmatched because CH-41 and CH-42 are both candidates. L-7 has no candidate. L-9 is invalid because $25.00 plus $10.00 equals $35.00, while billed is $40.00. The unmatched total is $275.00. The batch is not ready because three lines are unmatched and the resolved amount is $275.00 short of the $505.00 expected payment.

## 2. Split rounding

| Case | Shares |
| --- | --- |
| L-6 | CH-41 $100.00, CH-42 $100.00 |
| $100.01 against $60.00 and $40.00 | CH-1 $60.01, CH-2 $40.00 |
| $100.00 against three $33.33 charges | CH-1 $33.34, CH-2 $33.33, CH-3 $33.33 |
| −$100.01 against $60.00 and $40.00 | CH-1 −$60.01, CH-2 −$40.00 |

The allocator floors proportional shares, assigns leftover cents to the largest charge first and breaks ties by ordinal ID. Negative payments use the same absolute allocation before applying the negative sign.

## 3. Concurrent edits

Both reviewers read version 1. A sees Matched with two $100.00 allocations immediately. B sees Suspense immediately. A reaches the server first and receives version 2. B receives HTTP 409 with the current version 2 line, rolls back and sees both proposals. Take theirs adopts the version 2 split. Keep mine sends Suspense with version 2 and receives version 3 if no other write intervenes. Another concurrent edit produces a new conflict.

## 4. Keeping rounding consistent

The preview and mock share the same function. For a real server I would use a read-only quote tied to the line version, selected charge IDs and rule version. The response supplies the preview. The save checks those versions and asks the UI to refresh if the quote has become stale. Finance-approved fixtures would run in CI against both implementations where a local preview is needed.
