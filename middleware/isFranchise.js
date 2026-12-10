const db = require("../config/db");

module.exports = async (req, res, next) => {
  const role =
    typeof req.user?.role === "string" ? req.user.role.trim().toLowerCase() : "";

  if (role !== "franchise") {
    return res.status(403).json({
      success: false,
      message: "Access denied: franchise account required",
    });
  }

  try {
    const account = await db.query(
      `SELECT u.is_active
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE u.id = $1 AND LOWER(r.name) = LOWER('Franchise')
       LIMIT 1`,
      [req.user.id],
    );

    if (!account.rows[0]?.is_active) {
      return res.status(403).json({
        success: false,
        message: "Franchise account is inactive or unavailable",
      });
    }

    return next();
  } catch (error) {
    console.error("Franchise authorization error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to verify franchise access",
    });
  }
};
