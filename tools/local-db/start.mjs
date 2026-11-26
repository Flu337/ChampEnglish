import EmbeddedPostgres from 'embedded-postgres';
import { existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = fileURLToPath(new URL('../../.local-postgres/', import.meta.url));
const pg = new EmbeddedPostgres({
  databaseDir: dir, port: 5432, user: 'postgres', password: 'postgres',
  persistent: true, initdbFlags: ['--encoding=UTF8', '--locale=C'],
  postgresFlags: ['-c', 'listen_addresses=localhost']
});
if (!existsSync(`${dir}/PG_VERSION`)) await pg.initialise();
// pg_ctl drops elevated Windows privileges before launching the server.
let winCtl;
if (process.platform==='win32') {
  const require=createRequire(import.meta.url);
  winCtl=join(dirname(require.resolve('@embedded-postgres/windows-x64')), '../native/bin/pg_ctl.exe');
  const logs=resolve(dir,'../.local-logs');
  mkdirSync(logs,{recursive:true});
  execFileSync(winCtl,['start','-D',resolve(dir),'-l',join(logs,'postgres.log'),'-o','-p 5432 -h localhost','-w'],{stdio:'inherit'});
} else await pg.start();
const shutdown=async()=>winCtl?execFileSync(winCtl,['stop','-D',resolve(dir),'-m','fast','-w'],{stdio:'inherit'}):pg.stop();
try {
  const client = pg.getPgClient();
  await client.connect();
  const { rowCount } = await client.query("SELECT 1 FROM pg_database WHERE datname='engy'");
  if (!rowCount) await client.query('CREATE DATABASE engy');
  await client.end();
  console.log('Engy PostgreSQL is ready on localhost:5432. Ctrl+C to stop.');
} catch (e) { await shutdown(); throw e; }
// On Windows pg_ctl already runs PostgreSQL independently of this process.
if(process.argv.includes('--detach') && winCtl){
  console.log('PostgreSQL is running in the background.');
} else {
const keepAlive=setInterval(()=>{},2**30);
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  clearInterval(keepAlive);
  await shutdown();
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
}
