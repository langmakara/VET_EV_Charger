# ABA Mini App Payment Flow

This document describes the end-to-end payment flow for the **VET EV Charger** ABA Mini App, covering frontend checkout, ABA native bridge `doPayment`, `getStatus` trigger handling, and backend verification.

---

## Overview

```mermaid
sequenceDiagram
    actor User
    participant UI as chargingInfor/index.vue
    participant Service as chargingInfor.service.ts
    participant Bridge as useNativeBridge.ts / ABA App
    participant Backend as Backend API
    participant ABA_API as ABA Server

    User->>UI: Tap Pay / Select Account
    UI->>Service: PaymentTrigger(useDefault)

    Note over Service,Backend: Step 1: Create / Reuse Pending Order
    Service->>Backend: POST /sale-order/app-tmp
    Backend-->>Service: { orderId, transactionId, hash? }

    Note over Service,Backend: Step 2: Get Payment Hash (if not returned in Step 1)
    Service->>Backend: POST /aba-mini-app/wallet/top-up ({ account: orderId, amount, currency })
    Backend-->>Service: { hash }

    Note over Service,Bridge: Step 3: Trigger ABA Native Payment
    Service->>Bridge: executePayment({ account: orderId, amount, currency, useDefault, additionalKey: { hash } })
    Bridge->>User: ABA PIN & debit screen
    Bridge-->>Service: JS listener "getStatus"({ transactionId })
    ABA_API-->>Backend: Payment Pushback webhook ({ transactionId })

    Note over UI,Backend: Step 4: Show Processing UI & Verify via Backend
    Service->>UI: isVerifyingPayment = true (overlay + disabled button)
    Service->>Backend: POST /sale-order/verify ({ transactionId })
    Backend->>ABA_API: ABA Transaction Status API (using transactionId)
    ABA_API-->>Backend: Confirmed status

    alt status === "success" | "completed" | true
        Backend-->>Service: { status: "success", transactionId }
        Service->>Service: WebSocket START_SESSION + navigateTo('/charging')
    else status === "processing" | "verifying"
        Backend-->>Service: { status: "processing" }
        Service->>UI: Keep processing state
    else status === "failed" | false
        Backend-->>Service: { status: "failed", message }
        Service->>UI: Show error toast
    end
```

---

## Step-by-Step Flow

### 1. User Taps Pay (`app/pages/chargingInfor/index.vue`)

- Tapping the account selector card calls `PaymentTrigger(false)`.
- Tapping the **Pay** button calls `PaymentTrigger(true)`.
- The Pay button is disabled while `isSubmittingOrder`, `isVerifyingPayment`, or `paymentVerifyResult === 'processing'`.

### 2. Create / Reuse Pending Order (`app/services/chargingInfor.service.ts`)

- `PaymentTrigger()` validates that `chargerUsername` and `plugId` are present.
- Calls `createTempOrder.mutateAsync(orderParams)` → `POST /sale-order/app-tmp` (`app/api/modules/saleOrder.api.ts`).
- Extracts:
  - `orderId`: `String(orderData?.orderId ?? orderData?.id ?? orderData?.transactionId ?? '')` — passed as `account` in `doPayment` per ABA's specification.
  - `pendingOrderTxId`: `orderData?.transactionId` — stored as the internal order transaction reference for the charging session.

> **Why `account = orderId`?**
> In ABA's `doPayment` bridge API, `account` is the merchant's unique order reference ID (not the user's bank account number). It links the ABA payment to the pending order in the backend and prevents duplicate payments for the same order.

### 3. Obtain Payment Hash from Server (`app/services/chargingInfor.service.ts`)

- Formats `stringifiedAmount = totalPrice.value.toFixed(2)` and `currency = accountCurrency.value || 'KHR'`.
- If `orderData?.hash` is already returned by `/sale-order/app-tmp`, it is used directly.
- Otherwise, `PaymentTrigger()` calls `generatePaymentHashMutation.mutateAsync({ account: orderId, amount: stringifiedAmount, currency })` (`app/api/modules/aba.api.ts`).
- Payment hashing is handled exclusively on the backend so the ABA payment secret key is never exposed in the frontend bundle.

### 4. Launch ABA `doPayment` (`app/composables/useNativeBridge.ts`)

- Stores `vet_ev_total_kwh` and `vet_ev_price_per_kwh` in `sessionStorage`.
- Resets `paymentStatus.value = null` and `paymentVerifyResult.value = null`.
- Calls `executePayment(paymentPayload)` which invokes the ABA native bridge `doPayment` handler:

```ts
{
  amount: stringifiedAmount,
  account: orderId,
  currency: currency as 'USD' | 'KHR',
  useDefault: useDefault,
  additionalKey: {
    hash: paymentHash
  }
}
```

### 5. Receive `getStatus` Trigger & Show Processing UI

- After the user enters their PIN and ABA debits the account, ABA notifies both sides:
  - **Frontend:** Native bridge fires the `getStatus` event (`observeNativeEvent('getStatus', ...)` in `useABAMiniApp()`), setting `paymentStatus.value` with `{ transactionId, ... }`.
  - **Backend:** ABA sends a Payment Pushback webhook with `transactionId`.
- `watch(paymentStatus, ...)` in `chargingInfor.service.ts` extracts `abaTransactionId` (`status.transactionId || status.transaction_id`) and calls `verifyPaymentWithBackend(abaTransactionId)`.
- While `isVerifyingPayment` is `true` or `paymentVerifyResult === 'processing'`, `chargingInfor/index.vue` displays a full-screen processing overlay (`payment-verifying-overlay` with `<ion-spinner>`) and sets the Pay button label to `"Verifying payment..."`.

### 6. Backend Verification & Service Delivery (`verifyPaymentWithBackend`)

> **Important:** `getStatus` and Payment Pushback are **only triggers**, not final confirmation. Service delivery (`START_SESSION`) only happens after the backend verifies the payment via ABA's Transaction Status API.

`verifyPaymentWithBackend(abaTransactionId)` calls `POST /sale-order/verify` with `{ transactionId: abaTransactionId }`:

- **`status` is `'success'`, `'completed'`, or `true`:**
  - Sets `paymentVerifyResult = 'success'` and shows `"Payment successful!"` toast.
  - Sends WebSocket `START_SESSION` command with `internalTxId = data?.transactionId || pendingOrderTxId.value || abaTransactionId`.
  - Navigates to `/charging` after 500 ms.
- **`status` is `'failed'` or `false`:**
  - Sets `paymentVerifyResult = 'failed'` and displays the failure toast.
- **`status` is `'processing'` / `'verifying'` (or request error):**
  - Sets `paymentVerifyResult = 'processing'` and keeps the processing UI/toast active.

---

## API Contracts

| Step                        | Endpoint                                                                                 | Request Payload                   | Expected Response                                                             |
| --------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------- |
| Create / reuse order        | `POST /sale-order/app-tmp`                                                             | `CreateSaleOrderAppTmpParams`   | `{ orderId, transactionId, hash? }`                                         |
| Generate `doPayment` hash | `POST /aba-mini-app/wallet/top-up` *(verify path if `/aba-mini-app/payment/hash`)* | `{ account, amount, currency }` | `{ hash }`                                                                  |
| Verify payment              | `POST /sale-order/verify`                                                              | `{ transactionId }`             | `{ status: 'success' \| 'processing' \| 'failed', transactionId?, message? }` |

---

## Backend Requirements

For both the frontend `getStatus` trigger (`POST /sale-order/verify`) and ABA's **Payment Pushback** webhook:

1. Call the **ABA Transaction Status API** using `transactionId`.
2. If **success**: fulfill the order and mark it **Completed**.
3. If **still verifying**: keep the order in **Verifying** state and respond as `processing`.
4. If **already Completed**: return `success` idempotently.

---

## Related Files

- `app/pages/chargingInfor/index.vue` — Checkout UI, Pay button, and verification processing overlay.
- `app/services/chargingInfor.service.ts` — `PaymentTrigger`, `paymentStatus` watcher, `verifyPaymentWithBackend`, and WebSocket `START_SESSION`.
- `app/composables/useNativeBridge.ts` — `useABAMiniApp()` (`executePayment`, `getStatus` native event listener).
- `app/api/modules/saleOrder.api.ts` — `createSaleOrderAppTmp`, `verifyPayment`.
- `app/api/modules/aba.api.ts` — `generatePaymentHash`.
- `app/composables/queries/useSaleOrder.ts` — `useCreateSaleOrderAppTmpMutation`, `useVerifyPaymentMutation`.
- `app/api/types.ts` — `SaleOrderAppTmpData`, `VerifyPaymentParams`, `VerifyPaymentData`.
