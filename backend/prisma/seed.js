const bcrypt = require('bcryptjs');
const prisma = require('../src/config/database');

async function seed() {
  console.log('🌱 Seeding EcoSync database...\n');

  // Create Organizations
  const greenCorp = await prisma.organization.create({
    data: {
      name: 'GreenCorp Industries',
      type: 'BOTH',
      walletBalance: 100000.00,
    },
  });

  const ecoVentures = await prisma.organization.create({
    data: {
      name: 'EcoVentures Ltd',
      type: 'BOTH',
      walletBalance: 75000.00,
    },
  });

  const carbonNeutral = await prisma.organization.create({
    data: {
      name: 'CarbonNeutral Co',
      type: 'BUYER',
      walletBalance: 50000.00,
    },
  });

  const solarFirst = await prisma.organization.create({
    data: {
      name: 'SolarFirst Energy',
      type: 'SELLER',
      walletBalance: 25000.00,
    },
  });

  console.log('✅ Organizations created');

  // Create Users
  const passwordHash = await bcrypt.hash('password123', 12);

  await prisma.user.createMany({
    data: [
      { email: 'admin@ecosync.com', passwordHash, name: 'System Admin', role: 'ADMIN', orgId: greenCorp.orgId },
      { email: 'manager@greencorp.com', passwordHash, name: 'Green Manager', role: 'ORG_MANAGER', orgId: greenCorp.orgId },
      { email: 'trader@ecoventures.com', passwordHash, name: 'Eco Trader', role: 'TRADER', orgId: ecoVentures.orgId },
      { email: 'manager@carbonneutral.com', passwordHash, name: 'Carbon Manager', role: 'ORG_MANAGER', orgId: carbonNeutral.orgId },
      { email: 'manager@solarfirst.com', passwordHash, name: 'Solar Manager', role: 'ORG_MANAGER', orgId: solarFirst.orgId },
    ],
  });

  console.log('✅ Users created (password: password123)');

  // Create Projects
  const amazonProject = await prisma.offsetProject.create({
    data: {
      name: 'Amazon Reforestation Initiative',
      location: 'Amazon Basin, Brazil',
      method: 'Reforestation',
      capacity: 500,
      orgId: greenCorp.orgId,
    },
  });

  const solarFarm = await prisma.offsetProject.create({
    data: {
      name: 'Sahara Solar Farm',
      location: 'Sahara Desert, Morocco',
      method: 'Solar Energy',
      capacity: 300,
      orgId: ecoVentures.orgId,
    },
  });

  const windProject = await prisma.offsetProject.create({
    data: {
      name: 'North Sea Wind Park',
      location: 'North Sea, Netherlands',
      method: 'Wind Energy',
      capacity: 200,
      orgId: solarFirst.orgId,
    },
  });

  const mangroveProject = await prisma.offsetProject.create({
    data: {
      name: 'Mangrove Conservation',
      location: 'Sundarbans, Bangladesh',
      method: 'Conservation',
      capacity: 150,
      orgId: greenCorp.orgId,
    },
  });

  console.log('✅ Projects created');

  // Create Carbon Credits
  const credits = [];
  const projects = [
    { project: amazonProject, org: greenCorp, count: 20 },
    { project: solarFarm, org: ecoVentures, count: 15 },
    { project: windProject, org: solarFirst, count: 10 },
    { project: mangroveProject, org: greenCorp, count: 8 },
  ];

  for (const { project, org, count } of projects) {
    for (let i = 0; i < count; i++) {
      credits.push({
        projectId: project.projectId,
        serialNumber: `EC-${project.name.substring(0, 3).toUpperCase()}-${String(i + 1).padStart(4, '0')}`,
        expiryDate: new Date('2028-12-31'),
        price: parseFloat((Math.random() * 150 + 50).toFixed(2)),
        ownerOrgId: org.orgId,
        status: 'AVAILABLE',
      });
    }
  }

  await prisma.carbonCredit.createMany({ data: credits });
  console.log(`✅ ${credits.length} Carbon credits created`);

  // Create Verification Logs
  await prisma.verificationLog.createMany({
    data: [
      { projectId: amazonProject.projectId, verifiedBy: 'Dr. Jane Smith (ISO Auditor)', status: 'VERIFIED', notes: 'Full compliance with ISO 14064. Carbon sequestration rates verified on-site.' },
      { projectId: solarFarm.projectId, verifiedBy: 'Green Standards Ltd', status: 'VERIFIED', notes: 'Solar panel efficiency verified. Energy output meets projected capacity.' },
      { projectId: windProject.projectId, verifiedBy: 'EU Carbon Registry', status: 'VERIFIED', notes: 'Wind energy generation confirmed. Grid integration verified.' },
      { projectId: mangroveProject.projectId, verifiedBy: 'UNEP Assessment Team', status: 'VERIFIED', notes: 'Biodiversity assessment complete. Carbon absorption rates exceed projections.' },
    ],
  });

  console.log('✅ Verification logs created');

  console.log('\n🌿 Seed complete! Use these credentials to login:');
  console.log('   Admin: admin@ecosync.com / password123');
  console.log('   Manager: manager@greencorp.com / password123');
  console.log('   Trader: trader@ecoventures.com / password123\n');
}

seed()
  .catch((e) => {
    console.error('❌ Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
