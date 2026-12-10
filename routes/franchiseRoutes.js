const express = require("express");
const router = express.Router();
const franchiseController = require("../controllers/franchiseController");
const authMiddleware = require("../middleware/authMiddleware");
const isFranchise = require("../middleware/isFranchise");
const isSuperAdmin = require("../middleware/isSuperAdmin");

router.get(
  "/me/orders",
  [authMiddleware, isFranchise],
  franchiseController.getMyOrders,
);
router.get(
  "/me/orders/:orderRef",
  [authMiddleware, isFranchise],
  franchiseController.getMyOrderDetail,
);
router.get(
  "/me/sales-report",
  [authMiddleware, isFranchise],
  franchiseController.getMySalesReport,
);
router.get(
  "/me/commissions",
  [authMiddleware, isFranchise],
  franchiseController.getMyCommissionHistory,
);
router.get(
  "/me/withdraw-requests",
  [authMiddleware, isFranchise],
  franchiseController.getMyWithdrawRequests,
);

router.post(
  "/pos/orders",
  [authMiddleware, isFranchise],
  franchiseController.posPlaceOrder,
);

// Get customer addresses for POS order
router.get(
  "/customer-addresses/:customerId",
  [authMiddleware, isFranchise],
  franchiseController.getCustomerAddresses,
);

router.get(
  "/me/dashboard",
  [authMiddleware, isFranchise],
  franchiseController.getFranchiseDashboardData,
);

router.get(
  "/commission-settings",
  [authMiddleware, isSuperAdmin],
  franchiseController.getCommissionSettings,
);
router.put(
  "/commission-settings",
  [authMiddleware, isSuperAdmin],
  franchiseController.updateCommissionSettings,
);

router.get("/", [authMiddleware, isSuperAdmin], franchiseController.listFranchises);
router.post("/", [authMiddleware, isSuperAdmin], franchiseController.createFranchise);
router.get("/:id", [authMiddleware, isSuperAdmin], franchiseController.getFranchise);
router.put("/:id", [authMiddleware, isSuperAdmin], franchiseController.updateFranchise);
router.delete(
  "/:id",
  [authMiddleware, isSuperAdmin],
  franchiseController.deactivateFranchise,
);

module.exports = router;
