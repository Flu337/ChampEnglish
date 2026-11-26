import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const db=new PrismaClient(),schema='engy_test_'+randomUUID().replaceAll('-','');
const url=new URL(process.env.DATABASE_URL);
url.searchParams.set('schema',schema);
const env={...process.env,DATABASE_URL:String(url),DEV_MODE:'true',BOT_TOKEN:'123456:test-token',
  ADMIN_TELEGRAM_ID:'896476621',WEBAPP_URL:'http://localhost:5173',BOT_POLLING:'false',
  ADSGRAM_BLOCK_ID:'',ADSGRAM_CALLBACK_SECRET:'',PRO_PRICE_STARS:'75'};
const run=(...args)=>execFileSync(process.execPath,args,{stdio:'inherit',env});
try{
  await db.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  run(require.resolve('prisma/build/index.js'),'migrate','deploy');
  run('--import','tsx','prisma/seed.ts');
  run('--import','tsx','--test','tests/engy.test.ts');
}finally{
  await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await db.$disconnect();
}
