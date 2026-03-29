const prisma = require('./src/config/database');

async function main() {
  try {
    const org = await prisma.organization.create({
      data: {
        name: 'Test Org ' + Date.now(),
        type: 'BOTH',
        walletBalance: 10000.00
      }
    });
    console.log(org);
  } catch (e) {
    console.error("ERROR:");
    console.error(e);
  } finally {
    await prisma.$disconnect();
  }
}

main();
