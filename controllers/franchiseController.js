const db = require("../config/db");
const SelfCommission = require("../services/commission/SelfCommission");
const distributeParentChainCommission = require("../services/commission/ParentChainCommission");

const parseFranchiseId = (value) => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
};

// Get customer addresses for POS order
exports.getCustomerAddresses = async (req, res) => {
  try {
    const { customerId } = req.params;
    
    if (!customerId || isNaN(parseInt(customerId))) {
      return res.status(400).json({ success: false, message: "Valid customer ID is required" });
    }
    
    const customerIdInt = parseInt(customerId);
    
    // Verify customer exists and is active
    const customerRes = await db.query(
      `SELECT id FROM users WHERE id = $1 AND is_active = TRUE`,
      [customerIdInt],
    );
    
    if (customerRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: "Customer not found or inactive" });
    }
    
    // Fetch addresses for this customer (user_id in e_user_addresses)
    const result = await db.query(
      `SELECT * FROM e_user_addresses WHERE user_id = $1 ORDER BY is_default DESC, created_at DESC`,
      [customerIdInt],
    );
    
    res.json({ success: true, data: result.rows });
  } catch (error) {
    console.error("Get customer addresses error:", error.message);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

exports.listFranchises = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
    const offset = (page - 1) * limit;

    const countResult = await db.query(
      `SELECT COUNT(*) FROM franchise_profiles fp
       JOIN users u ON u.id = fp.user_id
       WHERE u.is_active = true`
    );
    const total = parseInt(countResult.rows[0].count, 10);

    const result = await db.query(
      `SELECT u.id, u.username, u.full_name, u.email, u.phone, u.is_active, u.created_at,
              fp.business_name, fp.created_at as franchise_created_at
       FROM franchise_profiles fp
       JOIN users u ON u.id = fp.user_id
       WHERE u.is_active = true
       ORDER BY fp.created_at DESC
       LIMIT $1 OFFSET $2`,
      [limit, offset]
    );

    res.json({
      success: true,
      data: result.rows,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    console.error("listFranchises error:", err);
    res.status(500).json({ success: false, message: "Server error" });
  }
};
exports.createFranchise = async (req, res) => res.status(501).json({ success: false, message: "Not implemented" });
exports.getFranchise = async (req, res) => {
  try {
    const id = parseFranchiseId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: "Invalid franchise ID" });

    const result = await db.query(
      `SELECT u.id, u.username, u.full_name, u.email, u.phone, u.whatsapp_no, u.address, u.district, u.city, u.state, u.pin,
              u.bank_name, u.account_holder_name, u.account_no, u.ifsc_code, u.branch,
              u.referral_code, u.referrer_id, u.referrer_name, u.referrer_contact,
              u.gstin, u.pan_no, u.aadhaar_no, u.dob, u.gender,
              u.nominee_name, u.nominee_relationship, u.nominee_age, u.nominee_contact, u.nominee_aadhaar,
              u.is_active, u.created_at, u.role, u.kyc_status,
              fp.business_name, fp.created_at as franchise_created_at
       FROM franchise_profiles fp
       JOIN users u ON u.id = fp.user_id
       WHERE u.id = $1 AND u.is_active = true`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: "Franchise not found" });
    }

    res.json({ success: true, data: result.rows[0] });
  } catch (err) {
    console.error("getFranchise error:", err);
    res.status(500).json({ success: false, message: "Server error" });
  }
};
exports.updateFranchise = async (req, res) => {
  const client = await db.connect();
  try {
    const id = parseFranchiseId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: "Invalid franchise ID" });

    const {
      business_name,
      full_name,
      email,
      phone,
      whatsapp_no,
      address,
      district,
      city,
      state,
      pin,
      bank_name,
      account_holder_name,
      account_no,
      ifsc_code,
      branch,
      gstin,
      pan_no,
      aadhaar_no,
      dob,
      gender,
      is_active,
      nominee_name,
      nominee_relationship,
      nominee_age,
      nominee_contact,
      nominee_aadhaar,
    } = req.body;

    await client.query("BEGIN");

    // Check franchise exists
    const check = await client.query(
      `SELECT u.id FROM franchise_profiles fp JOIN users u ON u.id = fp.user_id WHERE u.id = $1`,
      [id]
    );
    if (check.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ success: false, message: "Franchise not found" });
    }

    // Update franchise_profiles
    if (business_name !== undefined) {
      await client.query(
        `UPDATE franchise_profiles SET business_name = $1, updated_at = CURRENT_TIMESTAMP WHERE user_id = $2`,
        [business_name, id]
      );
    }

    // Update users table
    const userFields = [];
    const userValues = [];
    let paramIndex = 1;

    const fieldMap = {
      full_name: "full_name",
      email: "email",
      phone: "phone",
      whatsapp_no: "whatsapp_no",
      address: "address",
      district: "district",
      city: "city",
      state: "state",
      pin: "pin",
      bank_name: "bank_name",
      account_holder_name: "account_holder_name",
      account_no: "account_no",
      ifsc_code: "ifsc_code",
      branch: "branch",
      gstin: "gstin",
      pan_no: "pan_no",
      aadhaar_no: "aadhaar_no",
      dob: "dob",
      gender: "gender",
      is_active: "is_active",
      nominee_name: "nominee_name",
      nominee_relationship: "nominee_relationship",
      nominee_age: "nominee_age",
      nominee_contact: "nominee_contact",
      nominee_aadhaar: "nominee_aadhaar",
    };

    for (const [key, column] of Object.entries(fieldMap)) {
      if (req.body[key] !== undefined) {
        userFields.push(`${column} = $${paramIndex}`);
        userValues.push(req.body[key]);
        paramIndex++;
      }
    }

    if (userFields.length > 0) {
      userValues.push(id);
      await client.query(
        `UPDATE users SET ${userFields.join(", ")} WHERE id = $${paramIndex}`,
        userValues
      );
    }

    await client.query("COMMIT");

    // Return updated franchise
    const result = await db.query(
      `SELECT u.id, u.username, u.full_name, u.email, u.phone, u.whatsapp_no, u.address, u.district, u.city, u.state, u.pin,
              u.bank_name, u.account_holder_name, u.account_no, u.ifsc_code, u.branch,
              u.gstin, u.pan_no, u.aadhaar_no, u.dob, u.gender,
              u.nominee_name, u.nominee_relationship, u.nominee_age, u.nominee_contact, u.nominee_aadhaar,
              u.is_active, u.created_at, u.role, u.kyc_status,
              fp.business_name, fp.created_at as franchise_created_at
       FROM franchise_profiles fp
       JOIN users u ON u.id = fp.user_id
       WHERE u.id = $1`,
      [id]
    );

    res.json({ success: true, data: result.rows[0] });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("updateFranchise error:", err);
    res.status(500).json({ success: false, message: "Server error" });
  } finally {
    client.release();
  }
};
exports.deactivateFranchise = async (req, res) => res.status(501).json({ success: false, message: "Not implemented" });
exports.getCommissionSettings = async (req, res) => res.json({ success: true, data: { commission_percent: 0 } });
exports.updateCommissionSettings = async (req, res) => res.status(501).json({ success: false, message: "Not implemented" });
exports.getMyOrders = async (req, res) => res.json({ success: true, data: [] });
exports.getMyOrderDetail = async (req, res) => res.status(501).json({ success: false, message: "Not implemented" });
exports.getMySalesReport = async (req, res) => res.json({ success: true, data: {} });
exports.getMyCommissionHistory = async (req, res) => res.json({ success: true, data: [] });
exports.getMyWithdrawRequests = async (req, res) => res.json({ success: true, data: [] });

// @desc    Get Franchise Dashboard Data
// @route   GET /api/franchise/me/dashboard
exports.getFranchiseDashboardData = async (req, res) => {
  try {
    const franchiseUserId = req.user.id;

    // ─── 1. FRANCHISE PROFILE ───
    const franchiseProfile = await safeQuery(
      `SELECT u.id, u.username, u.full_name, u.email, u.phone, u.whatsapp_no, u.address, u.district, u.city, u.state, u.pin,
              u.bank_name, u.account_holder_name, u.account_no, u.ifsc_code, u.branch,
              u.referral_code, u.referrer_id, u.referrer_name, u.referrer_contact,
              u.gstin, u.pan_no, u.aadhaar_no, u.dob, u.gender,
              u.nominee_name, u.nominee_relationship, u.nominee_age, u.nominee_contact, u.nominee_aadhaar,
              u.is_active, u.created_at, u.role, u.kyc_status,
              fp.business_name, fp.created_at as franchise_created_at
       FROM franchise_profiles fp
       JOIN users u ON u.id = fp.user_id
       WHERE u.id = $1 AND u.is_active = true`,
      [franchiseUserId],
      null,
    );

    // ─── 2. WALLET BALANCE ───
    const walletBalance = await safeQuery(
      `SELECT 
         COALESCE(total_amount, 0) as total_balance,
         COALESCE(pending_amount, 0) as pending_balance,
         COALESCE(withdrawable_amount, 0) as available_balance
       FROM wallets
       WHERE user_id = $1`,
      [franchiseUserId],
      {},
    );

    // ─── 3. POS ORDER STATISTICS ───
    const posOrderStats = await safeQuery(
      `SELECT
         COUNT(*)::int as total_pos_orders,
         COALESCE(SUM(total_amount), 0)::numeric(12,2) as total_pos_sales,
         COALESCE(AVG(total_amount), 0)::numeric(12,2) as avg_pos_order_value,
         COUNT(*) FILTER (WHERE order_status = 'pending')::int as pending_pos_orders,
         COUNT(*) FILTER (WHERE order_status = 'confirmed')::int as confirmed_pos_orders,
         COUNT(*) FILTER (WHERE order_status = 'delivered')::int as delivered_pos_orders,
         COUNT(*) FILTER (WHERE order_status = 'cancelled')::int as cancelled_pos_orders,
         COUNT(*) FILTER (WHERE payment_status = 'paid')::int as paid_pos_orders,
         COUNT(*) FILTER (WHERE payment_status = 'unpaid')::int as unpaid_pos_orders
       FROM orders
       WHERE franchise_id = $1 AND order_for = 'franchise_pos'`,
      [franchiseUserId],
      {},
    );

    // ─── 4. COMMISSION STATISTICS ───
    const commissionStats = await safeQuery(
      `SELECT
         COALESCE(SUM(amount) FILTER (WHERE category = 'commission' AND type = 'credit'), 0)::numeric(15,2) as total_commissions,
         COALESCE(SUM(amount) FILTER (WHERE category = 'commission' AND type = 'credit' AND status = 'pending'), 0)::numeric(15,2) as pending_commissions,
         COALESCE(SUM(amount) FILTER (WHERE category = 'commission' AND type = 'credit' AND status = 'completed'), 0)::numeric(15,2) as completed_commissions,
         COALESCE(SUM(amount) FILTER (WHERE category = 'withdraw' AND type = 'debit'), 0)::numeric(15,2) as total_withdrawals,
         COALESCE(SUM(amount) FILTER (WHERE category = 'franchise_commission' AND type = 'credit'), 0)::numeric(15,2) as total_franchise_commissions
       FROM transactions
       WHERE user_id = $1`,
      [franchiseUserId],
      {},
    );

    // ─── 5. RECENT POS ORDERS ───
    const recentPosOrders = await safeQuery(
      `SELECT 
         id, order_id, total_amount, order_status, payment_status, created_at,
         (SELECT json_agg(json_build_object(
           'product_name', oi.product_name,
           'qty', oi.qty,
           'unit_price', oi.unit_price,
           'total_item_price', oi.total_item_price
         )) FROM order_items oi WHERE oi.order_id = o.id) as items
       FROM orders o
       WHERE franchise_id = $1 AND order_for = 'franchise_pos'
       ORDER BY created_at DESC
       LIMIT 10`,
      [franchiseUserId],
      [],
    );

    // ─── 6. RECENT TRANSACTIONS ───
    const recentTransactions = await safeQuery(
      `SELECT 
         id, amount, type, category, status, remarks, created_at
       FROM transactions
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 10`,
      [franchiseUserId],
      [],
    );

    // ─── 7. CHART DATA - DAILY POS ORDERS (LAST 7 DAYS) ───
    const dailyPosOrders = await safeQuery(
      `SELECT 
         DATE(created_at) as date,
         COUNT(*)::int as orders,
         COALESCE(SUM(total_amount), 0)::numeric(12,2) as sales
       FROM orders
       WHERE franchise_id = $1 AND order_for = 'franchise_pos' AND created_at >= CURRENT_DATE - INTERVAL '6 days'
       GROUP BY DATE(created_at)
       ORDER BY date ASC`,
      [franchiseUserId],
      [],
    );

    // ─── 8. CHART DATA - DAILY TRANSACTIONS (LAST 7 DAYS) ───
    const dailyTransactions = await safeQuery(
      `SELECT 
         DATE(created_at) as date,
         COALESCE(SUM(amount) FILTER (WHERE type = 'credit'), 0)::numeric(15,2) as credits,
         COALESCE(SUM(amount) FILTER (WHERE type = 'debit'), 0)::numeric(15,2) as debits
       FROM transactions
       WHERE user_id = $1 AND created_at >= CURRENT_DATE - INTERVAL '6 days'
       GROUP BY DATE(created_at)
       ORDER BY date ASC`,
      [franchiseUserId],
      [],
    );

    // ─── 9. INVENTORY SUMMARY ───
    const inventorySummary = await safeQuery(
      `SELECT
         COUNT(*)::int as total_products_in_stock,
         COALESCE(SUM(quantity), 0)::int as total_units_in_stock,
         COUNT(*) FILTER (WHERE quantity <= 10)::int as low_stock_products
       FROM distributor_inventory
       WHERE distributor_id = $1 AND quantity > 0`,
      [franchiseUserId],
      {},
    );

    // ─── COMBINE ALL DATA ───
    return res.json({
      success: true,
      data: {
        profile: franchiseProfile.data?.[0] || {},
        wallet: walletBalance.data?.[0] || {},
        pos_orders: posOrderStats.data?.[0] || {},
        commissions: commissionStats.data?.[0] || {},
        inventory: inventorySummary.data?.[0] || {},
        recent: {
          pos_orders: recentPosOrders.data || [],
          transactions: recentTransactions.data || [],
        },
        charts: {
          daily_pos_orders: dailyPosOrders.data || [],
          daily_transactions: dailyTransactions.data || [],
        },
      },
      message: "Franchise dashboard data fetched successfully",
    });
  } catch (error) {
    console.error("Error fetching franchise dashboard data:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

// Helper to safely run a query and return default on error
const safeQuery = async (query, params = [], defaultValue = null) => {
  try {
    const result = await db.query(query, params);
    return { success: true, data: result.rows };
  } catch (error) {
    console.error("Dashboard query error:", error.message);
    return { success: false, error: error.message, data: defaultValue };
  }
};

const generatePosOrderId = () => {
  const now = new Date();
  const dateStr = now.toISOString().slice(2, 8).replace(/-/g, "");
  const randomNum = Math.floor(Math.random() * 10000);
  return `POS-${dateStr}-${randomNum.toString().padStart(4, "0")}`;
};

exports.posPlaceOrder = async (req, res) => {
  const client = await db.connect();
  try {
    await client.query("BEGIN");

    const franchiseUserId = req.user.id;
    const {
      customerId,
      items,
      shipping_address,
      payment_method = "cash",
      payment_status = "paid",
      shipping_charges = 0,
      discount = 0,
      coupon_code,
    } = req.body;

    if (!customerId || isNaN(parseInt(customerId))) {
      throw new Error("Valid customer ID is required");
    }
    const customerIdInt = parseInt(customerId);

    if (!Array.isArray(items) || items.length === 0) {
      throw new Error("Items are required");
    }

    const customerRes = await client.query(
      `SELECT id, username, full_name FROM users WHERE id = $1 AND is_active = TRUE`,
      [customerIdInt],
    );
    if (customerRes.rows.length === 0) {
      throw new Error("Customer not found or inactive");
    }

    await client.query(
      `INSERT INTO wallets (user_id, total_amount, pending_amount, left_count, right_count, paid_pairs, company_fund, withdrawable_amount)
       VALUES ($1, 0, 0, 0, 0, 0, 0, 0)
       ON CONFLICT (user_id) DO NOTHING`,
      [franchiseUserId],
    );

    let subTotal = 0;
    let totalTax = 0;
    let totalBV = 0;
    const validatedItems = [];

    for (const item of items) {
      const { product_id, variant_id, quantity: qty } = item;
      const q = parseInt(qty);
      if (!product_id || !q || q <= 0) {
        throw new Error("Each item needs a valid product_id and quantity");
      }

      let productData;
      let taxRate = 0;

      if (variant_id) {
        const variantRes = await client.query(
          `SELECT pv.sku, pv.price, pv.bv_point, p.name as product_name,
                  p.f_image as product_image,
                  t.tax_percentage as tax_rate
           FROM pro_variants pv
           JOIN products p ON pv.product_id = p.id
           LEFT JOIN tax_settings t ON t.id = p.tax_id
           WHERE pv.id = $1 AND p.id = $2 AND p.status = 'active'`,
          [variant_id, product_id],
        );
        productData = variantRes.rows[0];
      } else {
        const productRes = await client.query(
          `SELECT
             p.id::text as sku,
             t.tax_percentage as tax_rate,
             CASE WHEN p.discounted_price > 0 THEN p.discounted_price ELSE p.base_price END as price,
             p.name as product_name,
             p.f_image as product_image,
             '[]'::jsonb as attributes
           FROM products p
           LEFT JOIN tax_settings t ON t.id = p.tax_id
           WHERE p.id = $1 AND p.status = 'active'`,
          [product_id],
        );
        productData = productRes.rows[0];
      }

      if (!productData) {
        throw new Error(`Product/Variant ${product_id} not found or inactive`);
      }

      const price = parseFloat(productData.price);
      taxRate = parseFloat(productData.tax_rate || 0);
      const itemTax = ((price * taxRate) / 100) * q;
      const itemTotal = price * q;
      const unitBV = parseFloat(productData.bv_point) || 0;
      const itemBV = unitBV * q;

      const invRes = await client.query(
        `SELECT quantity FROM distributor_inventory
         WHERE distributor_id = $1 AND product_id = $2
           AND (variant_id = $3 OR (variant_id IS NULL AND $3 IS NULL))`,
        [franchiseUserId, product_id, variant_id || null],
      );
      const availableQty = invRes.rows[0]?.quantity || 0;
      if (availableQty < q) {
        throw new Error(`Insufficient stock for ${productData.product_name}. Available: ${availableQty}`);
      }

      validatedItems.push({
        product_id,
        variant_id: variant_id || null,
        product_name: productData.product_name,
        product_image: productData.product_image,
        variant_sku: productData.sku,
        variant_details: {},
        qty: q,
        unit_price: price,
        unit_bv_points: unitBV,
        total_item_price: itemTotal,
        total_item_bv: itemBV,
        item_tax: itemTax,
      });

      subTotal += itemTotal;
      totalTax += itemTax;
      totalBV += itemBV;
    }

    const taxAmount = Math.round(totalTax * 100) / 100;
    const manualDiscount = parseFloat(discount) || 0;
    const shippingCharges = parseFloat(shipping_charges) || 0;

    // Coupon discount — validated and recorded here (same rules as checkout).
    // Base = payable amount incl. tax, before any discount.
    let couponDiscount = 0;
    let appliedCouponCode = null;
    const payableBeforeDiscount = subTotal + taxAmount + shippingCharges;
    if (coupon_code) {
      const code = String(coupon_code).trim().toUpperCase();
      const couponRes = await client.query(
        `SELECT * FROM coupons
         WHERE code = $1 AND status = 'active' AND used_count < usage_limit`,
        [code],
      );
      const c = couponRes.rows[0];
      if (!c) throw new Error("Invalid or inactive coupon");

      const now = new Date();
      if (c.valid_from && new Date(c.valid_from) > now) {
        throw new Error("Coupon not yet valid");
      }
      if (c.expires_at && new Date(c.expires_at) < now) {
        throw new Error("Coupon expired");
      }
      if (payableBeforeDiscount < parseFloat(c.min_order_amount || 0)) {
        throw new Error(`Minimum order ${c.min_order_amount} required`);
      }
      if (c.applicable_products && c.applicable_products.length > 0) {
        const productIds = items.map((it) => parseInt(it.product_id));
        if (!c.applicable_products.every((id) => productIds.includes(id))) {
          throw new Error("Coupon not applicable to these products");
        }
      }
      if (
        c.applicable_users &&
        c.applicable_users.length > 0 &&
        !c.applicable_users.includes(customerIdInt)
      ) {
        throw new Error("Coupon not applicable to this user");
      }
      const customerPhone = shipping_address?.phone || null;
      const usageCheck = await client.query(
        `SELECT 1 FROM coupon_usages
         WHERE coupon_id = $1 AND (user_id = $2 OR phone = $3)`,
        [c.id, customerIdInt, customerPhone],
      );
      if (usageCheck.rows.length > 0) {
        throw new Error("Coupon already used by this customer");
      }

      if (c.discount_type === "percentage") {
        couponDiscount =
          (parseFloat(c.discount_amount) / 100) * payableBeforeDiscount;
      } else {
        couponDiscount = parseFloat(c.discount_amount);
      }
      if (c.max_discount_amount) {
        couponDiscount = Math.min(
          couponDiscount,
          parseFloat(c.max_discount_amount),
        );
      }
      couponDiscount = parseFloat(couponDiscount.toFixed(2));
      appliedCouponCode = code;

      await client.query(
        `UPDATE coupons SET used_count = used_count + 1 WHERE id = $1`,
        [c.id],
      );
      await client.query(
        `INSERT INTO coupon_usages
           (coupon_id, user_id, username, phone, ip_address, user_agent)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [c.id, customerIdInt, null, customerPhone, null, null],
      );
    }

    const discountAmount = manualDiscount + couponDiscount;
    const totalAmount = Math.max(0, payableBeforeDiscount - discountAmount);

    const orderRef = generatePosOrderId();

    const orderInsert = await client.query(
      `INSERT INTO orders (order_id, user_id, distributor_id, franchise_id, sub_total,
        tax_amount, shipping_charges, total_amount, total_bv_points, shipping_address,
        payment_method, payment_status, paid_amount, order_status, order_for,
        mlm_source_user_id, mlm_eligible, mlm_order_type, coupon_code)
       VALUES ($1, NULL, $2, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'franchise_pos', $13, TRUE, 'franchise_pos', $14)
       RETURNING id, order_id`,
      [
        orderRef,
        franchiseUserId,
        subTotal,
        taxAmount,
        shippingCharges,
        totalAmount,
        totalBV,
        shipping_address || null,
        payment_method,
        payment_status,
        totalAmount,
        payment_status === "paid" ? "confirmed" : "pending",
        customerIdInt,
        appliedCouponCode,
      ],
    );
    const dbOrderId = orderInsert.rows[0].id;

    for (const item of validatedItems) {
      await client.query(
        `INSERT INTO order_items (
          order_id, product_id, variant_id, product_name, variant_sku,
          variant_details, qty, unit_price, unit_bv_points,
          total_item_price, total_item_bv
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          dbOrderId,
          item.product_id,
          item.variant_id,
          item.product_name,
          item.variant_sku,
          item.variant_details,
          item.qty,
          item.unit_price,
          item.unit_bv_points,
          item.total_item_price,
          item.total_item_bv,
        ],
      );

      await client.query(
        `UPDATE distributor_inventory
         SET quantity = quantity - $1, updated_at = CURRENT_TIMESTAMP
         WHERE distributor_id = $2 AND product_id = $3
           AND (variant_id = $4 OR (variant_id IS NULL AND $4 IS NULL))`,
        [item.qty, franchiseUserId, item.product_id, item.variant_id],
      );
    }

    await SelfCommission(client, customerIdInt, {
      amount: totalAmount,
      order_id: orderRef,
      orderDbId: dbOrderId,
    });

    await distributeParentChainCommission(client, {
      sourceUserId: customerIdInt,
      orderId: dbOrderId,
      baseAmount: totalAmount,
      mlmOrderType: "franchise_pos",
    });

    const rateRes = await client.query(
      `SELECT commission_percent FROM franchise_commission_settings WHERE id = 1`,
    );
    const franchiseRate = Number(rateRes.rows[0]?.commission_percent || 0);
    const franchiseCommission = Number((subTotal * franchiseRate / 100).toFixed(2));

    if (franchiseCommission > 0) {
      const planRes = await client.query(
        `SELECT id FROM mlm_plan_settings WHERE is_active = TRUE ORDER BY effective_from DESC LIMIT 1`,
      );
      const planId = planRes.rows[0]?.id;

      const txn = await client.query(
        `INSERT INTO transactions (user_id, amount, type, category, source_user_id, order_id, status, remarks)
         VALUES ($1, $2, 'credit', 'commission', $3, $4, 'pending', $5)
         RETURNING id`,
        [franchiseUserId, franchiseCommission, customerIdInt, dbOrderId, `Franchise commission (${franchiseRate}%) on POS order ${orderRef}`],
      );

      await client.query(
        `INSERT INTO mlm_commission_events (
          order_id, source_user_id, beneficiary_user_id, commission_type,
          generation_level, base_amount, commission_percent, commission_amount,
          plan_settings_id, status, mlm_order_type, is_self_commission
        ) VALUES ($1, $2, $3, 'franchise_commission', 0, $4, $5, $6, $7, 'pending', 'franchise_pos', FALSE)`,
        [dbOrderId, customerIdInt, franchiseUserId, subTotal, franchiseRate, franchiseCommission, planId],
      );

      await client.query(
        `UPDATE wallets SET pending_amount = COALESCE(pending_amount, 0) + $1, updated_at = CURRENT_TIMESTAMP WHERE user_id = $2`,
        [franchiseCommission, franchiseUserId],
      );
    }

    await client.query("COMMIT");

    res.status(201).json({
      success: true,
      message: "POS order created successfully",
      data: {
        order_id: orderRef,
        order_id_db: dbOrderId,
        customer_id: customerIdInt,
        franchise_id: franchiseUserId,
        sub_total: subTotal,
        tax_amount: taxAmount,
        shipping_charges: shippingCharges,
        discount: discountAmount,
        coupon_code: appliedCouponCode,
        coupon_discount: couponDiscount,
        total_amount: totalAmount,
        payment_method,
        payment_status,
        order_status: payment_status === "paid" ? "confirmed" : "pending",
        self_commission: 0,
        franchise_commission: franchiseCommission,
        items: validatedItems,
      },
    });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("POS Order Place Error:", error.message);
    res.status(400).json({ success: false, message: error.message });
  } finally {
    client.release();
  }
};
