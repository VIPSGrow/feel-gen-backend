# Franchise POS and Commission Flow

## Purpose

Define how a franchise store can make a POS sale for an existing `users` account
while preserving the customer's existing MLM commission flow. The franchise's
own commission is a separate commission stream controlled by a global rate set
by Super Admin.

This document describes the intended flow. Backend foundation APIs are
implemented; POS order creation and commission calculations are still pending.

## Backend implementation status

- [x] Add an additive migration for the Franchise role, profile, global
  commission-rate setting/history, and nullable order attribution.
- [x] Add Super Admin APIs to list, create, view, update, and deactivate
  franchise accounts.
- [x] Add Super Admin APIs to read and update the one global franchise rate;
  rate changes are recorded in setting history.
- [x] Add franchise-scoped APIs for own orders/details, sales summary,
  commission transaction history, and withdrawal-request history.
- [x] Reuse the existing authenticated wallet balance/history and withdrawal
  request endpoints; new franchise endpoints scope queries to the signed-in
  account.
- [ ] Implement POS order creation and invoke existing customer MLM commission
  logic without changing existing order routes.
- [ ] Implement separate franchise commission creation, hold/release,
  cancellation/return adjustments, and TDS settlement.
- [ ] Confirm POS payment recording and how to recover franchise commissions
  already released before a later refund.
- [x] Run the new migration and verify against the deployed database. Migration
  completed successfully.
- [x] Keep frontend unchanged in this backend task; the Super Admin and
  franchise screens belong in `apps/admin`.

### Backend API routes added

- `GET /api/franchises` - Super Admin franchise list/search/status filter.
- `POST /api/franchises` - Super Admin creates a franchise account.
- `GET /api/franchises/:id` - Super Admin franchise details.
- `PUT /api/franchises/:id` - Super Admin updates account/profile fields.
- `DELETE /api/franchises/:id` - Super Admin deactivates; it does not delete
  the account or its history.
- `GET /api/franchises/commission-settings` and
  `PUT /api/franchises/commission-settings` - global rate and update history.
- `GET /api/franchises/me/orders` and
  `GET /api/franchises/me/orders/:orderRef` - signed-in franchise's orders.
- `GET /api/franchises/me/sales-report` - signed-in franchise's sales summary.
- `GET /api/franchises/me/commissions` - signed-in franchise's separate
  commission transaction history (empty until POS commission creation exists).
- `GET /api/franchises/me/withdraw-requests` - signed-in franchise's request
  history.

New franchise accounts start with KYC unapproved because the existing auth
middleware blocks API access until KYC is approved. Super Admin must use the
existing KYC approval process before the franchise can sign in to these
franchise APIs. The global commission rate starts at 0%, so no franchise
commission is implied before Super Admin configures a rate and POS commission
creation is implemented.

## POS rules confirmed

- Franchise commission base: product subtotal after discount; tax and shipping
  excluded.
- Franchise commission becomes eligible after the order is delivered, then
  follows the existing configured holding period.
- POS stock is deducted from the franchise's own inventory.
- Customer eligibility and customer MLM calculation follow the current MLM
  rules; the franchise must not replace the customer as the source.
- Franchise orders are view-only for the franchise in the first release.

## Existing backend flow reviewed before this implementation

- `POST /api/orders` is the retail e-commerce order endpoint. Its active order
  flow does not call the MLM self/upline commission services.
- `POST /api/orders/distributor-place` and `POST /api/orders/d_p_o` are
  distributor self-purchase flows. Both use the authenticated user's ID as the
  purchaser/source; they do not accept a separate POS customer ID and franchise
  ID as distinct parties.
- The two distributor purchase paths do not use the same commission base:
  `distributor-place` calculates using `totalAmount`, while `d_p_o` passes
  `subTotal` to the commission services. This must not be silently changed or
  assumed to be the POS rule.
- The existing commission services create customer/self and upline commission
  entries. Pending entries are released by the hold cron based on the configured
  holding period (5 minutes by default); monthly TDS settlement later moves
  eligible net amounts to `withdrawable_amount`.
- The existing distributor sales report filters by `order_for` values matching
  `distributor_<id>`. The two self-purchase endpoints save different
  `order_for` values, so the report is not a reliable template for franchise
  POS sales as-is.
- The existing hold-release cron does not check whether the related order was
  delivered, cancelled, or returned. Existing cancellation/return paths also do
  not appear to reverse the MLM commission events. POS commissions must not
  assume that the current hold alone protects against returns.
- Before this work, roles were managed generically and the backend had no
  dedicated franchise POS or commission-setting flow. This work adds the
  management/rate foundation APIs; POS order creation remains pending.

Relevant existing code:

- `routes/orderRoutes.js`
- `controllers/orderController.js`
- `controllers/distributor_OrderController.js`
- `services/commission/SelfCommission.js`
- `services/commission/ParentChainCommission.js`
- `utils/releaseHoldCron.js`
- `utils/monthlyTdsCron.js`
- `controllers/reportsController.js`

## Intended POS flow

### 1. Franchise signs in

The franchise signs in with its own account. The backend verifies that the
account is active and has the franchise role/permission. The franchise panel
must not let the caller choose another franchise's identity.

### 2. Franchise starts a POS sale

The franchise opens POS, enters the customer's `users.id`, and adds products
and quantities. The backend validates the customer ID against the `users`
table and validates product prices, taxes, discounts, stock, and payment using
server-side data. The customer is not created or changed just because their ID
was entered at POS.

### 3. Keep buyer and seller attribution separate

Each POS order must identify both parties independently:

- **Buyer / MLM source:** the customer `users.id` entered at POS.
- **Selling franchise:** the authenticated franchise account.

The franchise ID must never be substituted for the customer's MLM source ID.
Otherwise the existing self/upline commission flow would calculate against
the franchise account and its referral tree instead of the customer.

### 4. Confirm payment and create the order

The order is created using the existing order and order-item concepts, with
explicit franchise attribution. The backend records the final product
subtotal, discount, tax, shipping, total, payment method/status, customer ID,
and franchise ID. Payment must be verified by the backend; a client-provided
payment-success flag is not sufficient.

POS quantity is deducted from the franchise's own inventory. The backend must
reject sales when that franchise lacks sufficient stock.

### 5. Run the customer's existing MLM flow

For an eligible POS order, invoke the existing MLM commission rules with the
customer's `users.id` as the source:

- Apply the same existing eligibility, self-commission, direct-partner, and
  generation/upline rules as the existing distributor flow.
- Use the order ID to tie commission events and transactions to this POS sale.
- Do not create a second copy of the same customer/upline commission if payment
  retries or POS requests are repeated.
- Do not alter the referral tree or use the franchise as the customer.

The customer's existing commission rates and qualification behavior should
remain unchanged. POS-specific order metadata can identify the sale channel
without changing who receives the MLM commission.

### 6. Calculate franchise commission separately

After the applicable POS order is accepted for commission, calculate the
franchise's commission using the one global rate configured by Super Admin.
This must be a separate commission entry with the franchise as beneficiary and
the POS order as its source reference. It must not be mixed into the customer's
MLM self/upline entries.

The franchise commission base is the discounted product subtotal, excluding
tax and shipping. Customer MLM commissions must still use the existing MLM
calculation/rules; the two existing distributor purchase paths use different
bases (`subTotal` versus `totalAmount`), so POS must reuse the selected customer
commission implementation without changing either existing route.

### 7. Wallet and release

Customer MLM and franchise commission entries must remain identifiable as
separate categories/reasons in transaction history and reports. The intended
lifecycle is:

1. Commission is recorded as pending and linked to its order.
2. The order's payment, fulfilment, cancellation, and return state is checked.
3. Eligible commission is released according to the agreed hold/settlement
   policy.
4. Franchise commission appears in the franchise's wallet/history; customer
   MLM commission remains in the customer's wallet/history.

The current hold cron alone is not sufficient for POS return safety because it
releases by age and transaction status, not by order status. A POS design must
prevent release for cancelled/refunded orders and define adjustments for
returns after commission has already been released. Franchise commission tax
settlement/reporting must also be considered separately from existing MLM
categories.

## Franchise panel: orders, reports, wallet, and withdrawals

The franchise panel should provide the following self-service sections in
addition to POS. Every data query must be scoped using the authenticated
franchise account ID; the panel must not accept a different franchise ID from
the client to widen access.

### My orders

- List and open details only for orders attributed to the signed-in franchise.
- Support practical filters such as date, order status, payment status, and
  order number.
- Show the buyer, items, amounts, payment state, fulfilment state, and any
  cancellation/return state.
- Permit only explicitly authorized order actions. A franchise must not be
  able to arbitrarily mark an order delivered, paid, refunded, or cancelled.
- Do not reuse the existing e-commerce `/api/orders/my` route as-is: it uses
  e-commerce authentication. Do not rely on the current distributor
  `order_for` report convention to identify franchise sales.

### My sales reports

- Show only the signed-in franchise's POS-attributed orders.
- Include date-range summary, order count, sales amount, payment/status
  breakdown, and product-wise quantities/revenue.
- Keep cancelled/refunded/returned orders visible in their own statuses and
  reconcile them in net sales rather than silently counting them as completed
  sales.
- Keep franchise sales reporting separate from the customer's MLM commission
  report and from other franchises' data.

### My wallet and commission history

- Show the franchise's own pending, released, and withdrawable balances, plus
  paginated transaction history.
- Identify franchise commission entries separately from customer MLM
  self/upline commissions, with order reference, commission base/rate, amount,
  date, and status.
- Use the authenticated franchise ID for balance and history queries; never
  allow a request parameter to select another user's wallet.
- Distinguish the existing wallet fields accurately: pending and released
  `total_amount` are not the same as `withdrawable_amount`. The current
  withdrawal endpoint checks `withdrawable_amount`.
- Before franchise commissions can be included in monthly TDS settlement,
  define their transaction category/tax handling. The current TDS cron only
  includes its configured existing MLM categories.

### My withdrawal requests

- Let the franchise submit a request only against its own withdrawable balance.
- Reuse the current withdrawal safeguards where applicable: withdrawals must
  be enabled in settings, pass transfer-limit checks, have bank details and a
  valid transaction PIN, and have sufficient `withdrawable_amount`.
- The existing flow deducts the requested amount immediately and records a
  `pending_approval` withdrawal transaction.
- Show the franchise its own request status and history. Super Admin retains
  the existing approve, paid, and reject workflow; rejection restores the
  deducted amount.
- Do not expose Super Admin's all-user withdrawal-request list or decision
  actions to franchise accounts.

The existing backend has wallet balance/history routes and a withdrawal request
workflow, but franchise-specific order/report scoping and franchise commission
history/category handling still need to be designed and authorized.

## Example

Assume:

- Franchise: `F-51`
- Customer: `U-205`
- Product subtotal after discount: Rs 1,000
- GST: Rs 180
- Shipping: Rs 50
- Customer pays: Rs 1,230
- Example franchise rate: 5% (illustrative only, not a configured project rate)

The POS order records `U-205` as the buyer/MLM source and `F-51` as the seller.
The customer's existing MLM commission rules run for `U-205`; the franchise
does not replace the customer in those calculations. Separately, if the agreed
franchise commission base is the Rs 1,000 product subtotal, the franchise
commission is Rs 50. The actual franchise rate and base must come from the
approved Super Admin setting and business rule.

If `F-51` instead submits the sale through today's `d_p_o` self-purchase route,
the backend treats the authenticated franchise account as the purchaser/source;
that is not the desired POS behavior. If the customer places it through the
retail `/api/orders` route, that route does not currently invoke the MLM
commission services. A distinct POS flow is therefore needed; reusing either
route unchanged would not satisfy the requirement.

If the order is cancelled or refunded, pending customer and franchise
commissions must not be released. If already released, each stream needs a
separately traceable reversal/adjustment tied to the same order.

## Deployed-data and compatibility guardrails

- Keep the existing retail and distributor order routes and MLM commission
  behavior unchanged.
- Add franchise POS behavior as a separate, explicitly authorized flow.
- Use additive schema changes only when required; do not drop/rename existing
  columns or rewrite existing users, orders, wallets, or transactions.
- Keep existing orders valid when new franchise attribution is absent.
- Enforce idempotency so a retry cannot create duplicate orders or commissions.
- Do not hard-delete a franchise account with related order/commission history;
  deactivate it instead.
- Test that existing distributor self-purchase behavior and commission
  calculations remain unchanged.

## Decisions needed before POS implementation

1. Which in-store payment methods can a franchise record as received (for
   example cash/UPI/card), and which methods require backend payment
   verification?
2. If a delivered order is refunded after franchise commission has moved to
   withdrawable or has already been withdrawn, should it be offset against
   future franchise commissions, or handled another way?

The UI is intentionally out of scope for this backend work; it belongs in
`apps/admin`.
