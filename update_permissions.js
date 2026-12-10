const db = require('./config/db');
async function updatePermissions() {
  const permissions = [
    'dashboard',
    'kyc',
    'franchise-pos',
    'franchise-orders',
    'franchise-wallet',
    'franchise-withdraw',
    'franchise-sales-report'
  ];
  
  const role = await db.query(
    "UPDATE roles SET permissions = $1::jsonb WHERE name = 'Franchise' RETURNING *",
    [JSON.stringify(permissions)]
  );
  console.log('Updated role:', role.rows[0]);
}
updatePermissions().catch(console.error);