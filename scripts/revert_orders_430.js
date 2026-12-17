/**
 * Revert "yesterday's" orders for distributor_id 430 and their related
 * transaction / wallet updates.
 *
 * Usage:
 *   node scripts/revert_orders_430.js          -> preview mode (no changes)
 *   node scripts/revert_orders_430.js --confirm -> execute the revert inside a transaction
 *
 * What gets reverted (per order):
 *   - mlm_commission_events
 *   - transactions (commission / payment ledger rows tied to the order)
 *   - distributor_order_payments
 *   - coupon_usages
 *   - order_items
 *   - orders row itself
 *   - wallet pending_amount of each commission beneficiary (reverted by the commission amount)
 *
 * NOTE: No inventory deduction was recorded for these franchise_pos orders
 * (distributor_inventory for product 79 was not changed yesterday), so there
 * is nothing to restore on the inventory side.
 */

const db = require("../config/db");

const DISTRIBUTOR_ID = 430;
const YESTERDAY = "2026-12-16"; // kal relative to 12/17/2026
const CONFIRM = process.argv.includes("--confirm");

(async () => {
  const client = await db.connect();
  try {
    // ---- 1. Locate the orders ----
    const orderRes = await client.query(
      `SELECT id, order_id, distributor_id, mlm_source_user_id, total_amount,
              payment_method, payment_status, order_status, created_at
       FROM orders
       WHERE distributor_id::text = $1
         AND created_at::date = $2
       ORDER BY created_at DESC`,
      [String(DISTRIBUTOR_ID), YESTERDAY],
    );
    const orders = orderRes.rows;

    console.log(
      `Found ${orders.length} order(s) for distributor_id ${DISTRIBUTOR_ID} on ${YESTERDAY}`,
    );
    for (const o of orders) {
      console.log(
        `  - id=${o.id} order_id=${o.order_id} total=₹${o.total_amount} ${o.payment_method} ${o.order_status} ${o.created_at}`,
      );
    }

    if (orders.length === 0) {
      console.log("No matching orders. Nothing to revert.");
      return;
    }

    const orderIds = orders.map((o) => o.id);

    // ---- 2. Gather related rows (preview + revert targets) ----
    const [itemsRes, txnsRes, commsRes, paysRes, coupsRes] = await Promise.all([
      client.query(
        `SELECT id, order_id, product_id, qty, total_item_price FROM order_items WHERE order_id = ANY($1)`,
        [orderIds],
      ),
      client.query(
        `SELECT id, user_id, amount, type, category, source_user_id, order_id, status FROM transactions WHERE order_id = ANY($1)`,
        [orderIds],
      ),
      client.query(
        `SELECT id, order_id, source_user_id, beneficiary_user_id, commission_amount, status FROM mlm_commission_events WHERE order_id = ANY($1)`,
        [orderIds],
      ),
      client.query(
        `SELECT id, order_id, user_id, payment_method, amount FROM distributor_order_payments WHERE order_id = ANY($1)`,
        [orderIds],
      ),
      client.query(
        `SELECT id, order_id, user_id, coupon_id FROM coupon_usages WHERE order_id = ANY($1)`,
        [orderIds],
      ),
    ]);

    // Wallet impact: sum of pending commission credited per beneficiary
    const beneficiaryTotals = {};
    for (const c of commsRes.rows) {
      const bid = c.beneficiary_user_id;
      beneficiaryTotals[bid] = (beneficiaryTotals[bid] || 0) + Number(c.commission_amount);
    }

    console.log("\n--- PREVIEW of rows to be reverted ---");
    console.log("Orders:", orders.length);
    console.log("Order items:", itemsRes.rows.length, itemsRes.rows.map((r) => r.id));
    console.log("Transactions:", txnsRes.rows.length, txnsRes.rows.map((r) => r.id));
    console.log("Commission events:", commsRes.rows.length, commsRes.rows.map((r) => r.id));
    console.log("Distributor order payments:", paysRes.rows.length);
    console.log("Coupon usages:", coupsRes.rows.length);
    console.log("Wallet pending reverts (beneficiary_user_id -> amount):", beneficiaryTotals);

    if (!CONFIRM) {
      console.log(
        "\n*** PREVIEW MODE ONLY. Re-run with --confirm to execute the revert. ***",
      );
      return;
    }

    // ---- 3. Execute revert inside a transaction ----
    await client.query("BEGIN");

    // Re-lock and re-verify the orders still match (prevent concurrent changes)
    const verify = await client.query(
      `SELECT id FROM orders WHERE distributor_id::text = $1 AND created_at::date = $2 AND id = ANY($3) FOR UPDATE`,
      [String(DISTRIBUTOR_ID), YESTERDAY, orderIds],
    );
    if (verify.rows.length !== orders.length) {
      await client.query("ROLLBACK");
      throw new Error(
        `Order set changed during revert (expected ${orders.length}, found ${verify.rows.length}). Aborted.`,
      );
    }

    // Delete child rows first (FK safety), then orders
    if (commsRes.rows.length > 0) {
      await client.query(`DELETE FROM mlm_commission_events WHERE order_id = ANY($1)`, [orderIds]);
    }
    if (txnsRes.rows.length > 0) {
      await client.query(`DELETE FROM transactions WHERE order_id = ANY($1)`, [orderIds]);
    }
    if (paysRes.rows.length > 0) {
      await client.query(`DELETE FROM distributor_order_payments WHERE order_id = ANY($1)`, [orderIds]);
    }
    if (coupsRes.rows.length > 0) {
      await client.query(`DELETE FROM coupon_usages WHERE order_id = ANY($1)`, [orderIds]);
    }
    await client.query(`DELETE FROM order_items WHERE order_id = ANY($1)`, [orderIds]);
    await client.query(`DELETE FROM orders WHERE id = ANY($1)`, [orderIds]);

    // Revert wallet pending_amount for each commission beneficiary
    for (const [userId, amount] of Object.entries(beneficiaryTotals)) {
      await client.query(
        `UPDATE wallets
          SET pending_amount = pending_amount - $1,
              updated_at = CURRENT_TIMESTAMP
        WHERE user_id = $2`,
        [amount, parseInt(userId, 10)],
      );
    }

    await client.query("COMMIT");
    console.log("\n*** REVERT EXECUTED SUCCESSFULLY ***");
    console.log("Reverted orders:", orderIds.join(", "));
    console.log("Reverted commission/wallet for beneficiaries:", JSON.stringify(beneficiaryTotals));
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch (_) {
      /* ignore rollback errors */
    }
    console.error("REVERT FAILED:", err);
    process.exit(1);
  } finally {
    client.release();
    db.end();
  }
})();