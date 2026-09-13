const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function main() {
  console.log("[SEED] Initializing GaungNusa default tenant & administrator...");

  try {
    // 1. Ensure Default Tenant
    let tenant = await prisma.tenant.findFirst();
    if (!tenant) {
      tenant = await prisma.tenant.create({
        data: {
          name: "GaungNusa",
          slug: "gaungnusa",
        },
      });
      console.log("[SEED] Created default Tenant:", tenant.name, `(${tenant.slug})`);
    } else {
      console.log("[SEED] Using existing Tenant:", tenant.name, `(${tenant.slug})`);
    }

    // 2. Ensure Default Admin User
    const adminEmail = "admin@gaungnusa.com";
    let admin = await prisma.user.findUnique({
      where: { email: adminEmail },
    });

    if (!admin) {
      const hashedPassword = await bcrypt.hash("admin123", 10);
      admin = await prisma.user.create({
        data: {
          name: "Administrator",
          email: adminEmail,
          password: hashedPassword,
          role: "ADMIN",
          tenantId: tenant.id,
        },
      });
      console.log("[SEED] Default admin user created successfully!");
      console.log("[SEED] Email    : admin@gaungnusa.com");
      console.log("[SEED] Password : admin123");
    } else {
      console.log("[SEED] Admin user already exists:", admin.email);
    }
  } catch (err) {
    console.error("[SEED ERROR]", err.message);
  } finally {
    await prisma.$disconnect();
  }
}

main();
