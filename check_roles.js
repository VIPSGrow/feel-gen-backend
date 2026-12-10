const db = require('./config/db');
async function check() {
  const roles = await db.query("SELECT * FROM roles");
  console.log('All roles:', roles.rows);
}
check().catch(console.error);