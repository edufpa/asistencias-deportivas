// Uso: DATABASE_URL=... node scripts/reset-pwd.js <correo> <nueva-contraseña>
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const bcrypt = require('bcryptjs');

const [account, newPassword] = process.argv.slice(2);
if (!account || !newPassword) {
  console.error('Uso: node scripts/reset-pwd.js <correo> <nueva-contraseña>');
  process.exit(1);
}

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

async function main() {
  const hash = await bcrypt.hash(newPassword, 12);
  const user = await prisma.user.update({
    where: { email: account.trim().toLowerCase() },
    data: { passwordHash: hash },
    select: { id: true, email: true, name: true }
  });
  console.log('Contraseña actualizada para:', user);
}

main()
  .catch(e => console.error('Error:', e.message))
  .finally(() => prisma.$disconnect());
