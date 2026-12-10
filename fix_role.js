const db = require('./config/db');
async function fix() {
  const permissions = [
    'dashboard',
    'kyc',
    'franchise-pos',
    'franchise-orders',
    'franchise-wallet',
    'franchise-withdraw',
    'franchise-sales-report'
  ];
  
  // Create Franchise role with permissions
  const role = await db.query(
    "INSERT INTO roles (name, description, permissions) VALUES ('Franchise', 'Franchise role', $1::jsonb) RETURNING *",
    [JSON.stringify(permissions)]
  );
  console.log('Created role:', role.rows[0]);
  
  // Update user to have this role_id
  const user = await db.query('UPDATE users SET role_id = $1 WHERE id = 429 RETURNING *', [role.rows[0].id]);
  console.log('Updated user:', user.rows[0]);
}
fix().catch(console.error);