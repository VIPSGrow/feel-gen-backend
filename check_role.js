const db = require('./config/db');
async function check() {
  const role = await db.query("SELECT * FROM roles WHERE name = 'Franchise'");
  console.log('Franchise role:', role.rows[0]);
}
check().catch(console.error);