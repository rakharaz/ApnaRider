const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const prisma = new PrismaClient();

// Cities where inDrive operates (from inDrive's Pakistan App Store listing) + Pakpattan (requested by the team).
// Riders on ApnaRider are people who already use inDrive, so these are the cities we serve.
const INDRIVE_CITIES = [
  'Lahore', 'Karachi', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan', 'Peshawar',
  'Hyderabad', 'Sahiwal', 'Sialkot', 'Abbottabad', 'Gujranwala', 'Larkana', 'Kamoke',
  'Sheikhupura', 'Hafizabad', 'Okara', 'Pakpattan'
];
// Seeded earlier but not in inDrive's published list: kept in the database, but switched off
const INACTIVE_CITIES = ['Quetta'];

// SAMPLE data only. Replace with the real government (district administration) rate list from the Admin panel.
const CATALOG = {
  Vegetables: [['Potato', 'kg', 100], ['Onion', 'kg', 120], ['Tomato', 'kg', 150], ['Garlic', 'kg', 450], ['Ginger', 'kg', 600], ['Cauliflower', 'kg', 120]],
  Fruits: [['Banana', 'dozen', 250], ['Apple', 'kg', 300], ['Orange', 'dozen', 280], ['Guava', 'kg', 150]],
  Grocery: [['Sugar', 'kg', 150], ['Wheat flour (atta)', 'kg', 130], ['Rice', 'kg', 280], ['Cooking oil', 'litre', 520], ['Chana daal', 'kg', 280]],
  'Dairy & Eggs': [['Milk', 'litre', 200], ['Eggs', 'dozen', 380], ['Yogurt', 'kg', 250], ['Chicken', 'kg', 520]]
};

// small, repeatable price difference between cities (-5% .. +5%)
function cityFactor(name) {
  const n = [...name].reduce((s, c) => s + c.charCodeAt(0), 0);
  return 1 + ((n % 11) - 5) / 100;
}

async function main() {
  for (const name of INDRIVE_CITIES) {
    await prisma.city.upsert({ where: { name }, update: {}, create: { name } });
  }
  for (const name of INACTIVE_CITIES) {
    await prisma.city.upsert({ where: { name }, update: { isActive: false }, create: { name, isActive: false } });
  }

  const cities = await prisma.city.findMany({ where: { isActive: true } });
  let itemCount = 0;
  for (const [categoryName, items] of Object.entries(CATALOG)) {
    const category = await prisma.category.upsert({ where: { name: categoryName }, update: {}, create: { name: categoryName } });
    for (const [name, unit, basePrice] of items) {
      const item = await prisma.item.upsert({ where: { name }, update: {}, create: { name, unit, categoryId: category.id } });
      itemCount++;
      for (const city of cities) {
        const price = Math.max(5, Math.round((basePrice * cityFactor(city.name)) / 5) * 5);
        // update: {} -> prices edited by the admin are never overwritten when the seed runs again
        await prisma.officialRate.upsert({
          where: { itemId_cityId: { itemId: item.id, cityId: city.id } },
          update: {},
          create: { itemId: item.id, cityId: city.id, price }
        });
      }
    }
  }

  const mobile = process.env.ADMIN_MOBILE || '03000000000';
  const password = process.env.ADMIN_PASSWORD;
  if (!password) throw new Error('ADMIN_PASSWORD is required to seed the admin account');
  const name = process.env.ADMIN_NAME || 'SmartRider Admin';
  const passwordHash = await bcrypt.hash(password, 10);
  await prisma.user.upsert({
    where: { mobile },
    update: {},
    create: { name, mobile, passwordHash, role: 'ADMIN', mobileVerified: true }
  });

  // Phase 4 default system settings (update: {} preserves Admin edits when seed re-runs)
  await prisma.systemSetting.upsert({
    where: { key: 'default' },
    update: {},
    create: {
      key: 'default',
      deliveryFeeFlat: 100,
      deliveryFeeRule: 'FLAT',
      defaultToleranceType: 'PERCENT',
      defaultToleranceValue: 5,
      approvalTimeoutMinutes: 5,
      disputeWindowHours: 24,
      timeoutAction: 'EXPIRED'
    }
  });

  console.log(`Seed done. Active cities: ${cities.length}, items: ${itemCount}. Admin login -> mobile: ${mobile}`);
}
main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
