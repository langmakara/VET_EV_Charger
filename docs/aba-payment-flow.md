# ABA Mini App Payment Flow

How the **VET EV Charger** Mini App takes payment with ABA and starts a charging session.

The VET backend charges a session from the customer's **wallet**: `POST /sale-order/app-tmp`
refuses the order when the wallet balance is too low. So "Pay with ABA" means:
**top up the wallet with ABA, then start charging from the wallet.**

`getStatus` (frontend) and the Payment Pushback (backend) are **only triggers**. The wallet is
credited only after the VET backend confirms the payment with ABA's Transaction Status API.

---

## Overview

```mermaid
sequenceDiagram
    actor User
    participant UI as chargingInfor/index.vue
    participant Service as chargingInfor.service.ts
    participant ABA as ABA Mobile (bridge)
    participant API as VET API
    participant GW as ABA API Gateway

    User->>UI: Tap Pay / account card
    UI->>Service: PaymentTrigger(useDefault)

    Note over Service,API: 0. Settle an unconfirmed top-up first (never pay twice)
    Service->>API: POST /aba-mini-app/wallet/top-up/status/{pendingId}

    Note over Service,API: 1. Create the top-up
    Service->>API: POST /aba-mini-app/wallet/top-up { amount }
    API-->>Service: { transactionId, doPayment{amount, account, currency, vendorId, additionalKey.hash} }

    Note over Service,ABA: 2. Pay
    Service->>ABA: callHandler("doPayment", { ...doPayment, useDefault })
    ABA->>User: PIN, debit
    ABA-->>Service: getStatus({ transactionId, debitAmount, debitCcy })
    ABA-->>API: Payment Pushback (server to server)

    Note over Service,GW: 3. Verify (server side), poll every 2.5 s up to 2 min
    Service->>API: POST /aba-mini-app/wallet/top-up/status/{transactionId}
    API->>GW: check-payment-status { invoice }
    GW-->>API: state
    API-->>Service: { status, isFinal, walletBalance }

    alt status 2 PAID (wallet credited)
        Service->>API: POST /sale-order/app-tmp
        Service->>Service: WebSocket START_SESSION, go to /charging
    else 3 FAILED / 4 CANCELLED / 5 EXPIRED / 6 MISMATCH
        Service->>UI: error toast
    else still PENDING after 2 min
        Service->>UI: "still being confirmed" (top-up kept, re-checked on next Pay)
    end
```

---

## Step by step

### 0. Settle an unconfirmed top-up (`settlePendingTopUp`)
The id of the last top-up is kept in `sessionStorage` (`vet_ev_aba_pending_topup`) until it is final.
Before opening ABA again, its status is checked:

| Server answer | Mini App does |
|---|---|
| PAID | Wallet already holds it → create the order and start charging, no new payment |
| FAILED / CANCELLED / EXPIRED, or 404 | Forget it, start a new payment |
| PENDING with `abaState` 2002 (ABA has no payment) | Forget it, start a new payment. If it is paid later, the server still credits the wallet |
| PENDING otherwise (3000 processing, 5001 hold) | Wait for it (polling), no new payment |

### 1. Create the top-up
`POST /aba-mini-app/wallet/top-up` with `{ amount }`, the total price rounded up to a whole KHR.
The server creates a PENDING top-up and signs:

```
hash = UPPER(SHA256(UPPER(account + amount + currency + secretKey)))
```

The secret key never reaches the app. If the total is 0 (fully discounted), ABA is skipped.

### 2. Open ABA `doPayment`
`body.doPayment` is passed **unchanged** (only `useDefault` is set from the UI; it is not part of
the hash). Reformatting `amount` (e.g. `12000.00` → `12000`) would break the hash.

### 3. Verify (`verifyPaymentWithBackend`)
Triggered by `getStatus`. Calls `POST /aba-mini-app/wallet/top-up/status/{transactionId}` (sending
the getStatus data once, for the server's support log) every 2.5 s until `isFinal`, for up to 2 min.
The server calls ABA `check-payment-status` and credits the wallet once.

| status | Meaning | Mini App does |
|---|---|---|
| 1 PENDING | Not confirmed yet | keep the processing overlay, poll |
| 2 PAID | Wallet credited | `handlePay()`: `/sale-order/app-tmp`, `START_SESSION`, `/charging` |
| 3 FAILED | ABA declined | "Payment failed" |
| 4 CANCELLED | ABA cancelled | "Payment was cancelled" |
| 5 EXPIRED | No payment after 30 min | "No payment was received" |
| 6 MISMATCH | ABA amount ≠ signed amount | "Contact support" with the reference (not credited) |

### Web view reloaded
On mount, a stored top-up is checked once. If it was paid, the user is told it was added to the
wallet. A charger is never started automatically on page load.

---

## Notes
- The amount is sent in the server's pay currency (`aba.miniapp.currency`, KHR by default).
  The Mini App prices are in KHR, so keep the server on KHR.
- `/sale-order/app-tmp` recalculates the price server-side. If its total is higher than the
  app's estimate and the wallet does not cover the difference, it answers "Insufficient wallet
  balance" after the top-up. The money stays in the wallet.
- `/sale-order/verify` and `/aba-mini-app/payment/hash` no longer exist in the app: they were
  never implemented by the backend.
