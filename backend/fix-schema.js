const fs = require('fs');
let sql = fs.readFileSync('sql/schema.sql', 'utf8');
sql = sql.replace(/org_type/g, '"OrgType"')
         .replace(/project_status/g, '"ProjectStatus"')
         .replace(/credit_status/g, '"CreditStatus"')
         .replace(/trade_status/g, '"TradeStatus"')
         .replace(/user_role/g, '"UserRole"');
fs.writeFileSync('sql/schema.sql', sql);
console.log('Fixed schema.sql');
