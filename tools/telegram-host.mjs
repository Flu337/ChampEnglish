import 'dotenv/config';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { PrismaClient } from '@prisma/client';

// Run from the project root. Only the built site and API are forwarded;
// neither the development server nor PostgreSQL gets a public listener.
const port=5173;
const children=new Set();
let stopping=false;
function launch(bin,args,opts={}){
  const child=spawn(bin,args,{windowsHide:true,stdio:['ignore','pipe','pipe'],...opts});
  children.add(child);
  child.done=new Promise(resolve=>{
    child.once('error',e=>resolve(e.message));
    child.once('close',(code,signal)=>{children.delete(child);resolve(signal??`exit ${code}`);});
  });
  return child;
}
function stop(){
  stopping=true;
  for(const p of children)p.kill();
}
process.once('SIGINT',stop);
process.once('SIGTERM',stop);

async function checkDatabase(){
  const prisma=new PrismaClient();
  try{
    const count=await prisma.level.count();
    if(!count)throw new Error('No lessons in database. Run npm run db:prepare first.');
  }finally{await prisma.$disconnect();}
}
async function database(){
  try{await checkDatabase();return;}catch(e){
    const url=new URL(process.env.DATABASE_URL);
    if(e.code!=='P1001'||process.platform!=='win32'||!['localhost','127.0.0.1'].includes(url.hostname)||
       (url.port||'5432')!=='5432'||!existsSync('.local-postgres/PG_VERSION'))throw e;
  }
  const db=launch(process.execPath,['tools/local-db/start.mjs','--detach']);
  db.stdout.pipe(process.stdout,{end:false});db.stderr.pipe(process.stderr,{end:false});
  const state=await db.done;
  if(state!=='exit 0')throw new Error(`PostgreSQL startup: ${state}`);
  await checkDatabase();
}
async function freePort(){
  const probe=createServer();
  await new Promise((ok,fail)=>{probe.once('error',fail);probe.listen(port,'127.0.0.1',ok);});
  await new Promise(ok=>probe.close(ok));
}
function savePublicUrl(url){
  const src=readFileSync('.env','utf8');
  let text=src;
  for(const [k,v] of Object.entries({WEBAPP_URL:url,DEV_MODE:'false',BOT_POLLING:'true'})){
    const re=new RegExp(`^${k}=.*$`,'m');
    text=re.test(text)?text.replace(re,`${k}=${v}`):`${text.trimEnd()}\n${k}=${v}\n`;
  }
  if(text!==src){writeFileSync('.env.telegram-tmp',text,{mode:0o600});renameSync('.env.telegram-tmp','.env');}
}
async function run(){
  const ssh=launch('ssh',['-T','-o','BatchMode=yes','-o','IdentitiesOnly=yes','-o','IdentityFile=none',
    '-o','StrictHostKeyChecking=accept-new','-o','ExitOnForwardFailure=yes','-o','ServerAliveInterval=25',
    '-o','ServerAliveCountMax=3','-o','ConnectTimeout=15','-R',`80:127.0.0.1:${port}`,'nokey@localhost.run']);
  let server,timeout;
  try{
    const url=await new Promise((ok,fail)=>{
      let text='';
      const parse=chunk=>{
        text=(text+chunk.toString()).slice(-18000);
        const match=/https:\/\/[a-z0-9-]+(?:\.app)?\.lhr\.life(?=[\s\x1b/]|$)/i.exec(text);
        if(match)ok(match[0]);
      };
      ssh.stdout.on('data',parse);ssh.stderr.on('data',parse);
      ssh.done.then(reason=>fail(new Error(`SSH tunnel: ${reason}`)));
      timeout=setTimeout(()=>fail(new Error('SSH tunnel did not issue an HTTPS address.')),35000);
    });
    clearTimeout(timeout);
    console.log('Connected tunnel:',url);
    if(stopping)return;
    server=launch(process.execPath,['--import','tsx','server/index.ts'],{env:{...process.env,PORT:String(port),
      HOST:'127.0.0.1',SERVE_WEB:'true',BOT_POLLING:'true',DEV_MODE:'false',WEBAPP_URL:url}});
    server.stderr.pipe(process.stderr,{end:false});
    let output='',saved=false;
    server.stdout.on('data',chunk=>{
      process.stdout.write(chunk);
      output=(output+chunk.toString()).slice(-1000);
      if(!saved && /Bot @\w+ ready/.test(output)){
        saved=true;
        try{savePublicUrl(url);}catch{console.warn('Bot is online; could not save the new WEBAPP_URL in .env.');}
      }
    });
    const why=await Promise.race([ssh.done.then(x=>`tunnel ${x}`),server.done.then(x=>`backend ${x}`)]);
    if(!stopping)throw new Error(why);
  }finally{
    clearTimeout(timeout);
    ssh.kill();server?.kill();
    await Promise.all([ssh.done,server?.done]);
  }
}
if(!existsSync('web/dist/index.html'))throw new Error('Build the frontend first: npm run build');
await freePort();
await database();
let backoff=2000;
while(!stopping){
  const started=Date.now();
  try{await run();}catch(e){if(!stopping)console.error('Telegram host:',e.message);}
  if(!stopping){
    if(Date.now()-started>120000)backoff=2000;
    console.log(`Reconnecting in ${backoff/1000}s.`);
    await delay(backoff);
    backoff=Math.min(backoff*2,30000);
  }
}
