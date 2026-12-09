# Remittance Review

A Vue 3 and TypeScript screen for reviewing insurance payment batches before posting.

## Run

Use Node.js 22 or newer.

```sh
npm ci
npm run dev
npm test
npm run build
```

Open the Vite URL. The root opens B-104. Match L-6 to both charges, send L-7 to suspense, and exclude L-9 with a reason. The batch then becomes ready to post. B-105 is read-only and B-500 contains 500 synthetic lines.

## Decisions

The typed client builds HTTP requests against an injected asynchronous transport. The in-memory mock resets on reload. It exposes manual delays, random delays from 100 to 1,500 ms and a one-shot failure through the controls under the table.

All amount arithmetic uses integer cents. The mock and match preview use one pure allocator, with BigInt for multiplication and division. The allocation applies absolute charge weights, assigns leftover cents in descending weight and ordinal ID order, and reapplies the sign of paid. A split with zero total charge weight uses equal weights.

The header difference is expected payment less the sum over Matched, Suspense and Excluded. Initial auto-match uses original code when present. The mock assumes LAB-A and synthetic records. Row objects retain their identity when a different row changes, so keyed row components receive stable props.

Charge search aborts old requests and checks a generation number before applying a response or error. The optimistic write tracks the version and previous row. Conflicts show both proposals and allow a retry using the server version. Native dialogs trap focus, close with Escape and restore focus to the opening row or table.

## Not done

Posting, persistence, authentication, payment-file ingestion and deployment are outside the scope. The mock has no cross-tab shared state. The tests exercise the concurrent-edit flow against two writes to the same mock.
