import { createApp, instanceId } from './api';
import { config, polling } from './config';
import { bot, reminders } from './bot';
import { db } from './store';
import fastifyStatic from '@fastify/static';
import { resolve } from 'node:path';
import { access } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

const app=createApp();
if(config.SERVE_WEB==='true'){
  const root=resolve('web/dist');
  await access(resolve(root,'index.html'));
  await app.register(fastifyStatic,{root,serveDotFiles:false,index:['index.html']});
}
await app.listen({port:config.PORT,host:config.HOST});
console.log(`Engy API: http://${config.HOST}:${config.PORT} · bot polling ${polling?'on':'off'}`);
// A disposable tunnel can need a few seconds for DNS. Publish it to Telegram
// only after it serves this process, its database, and the built Mini App.
if(polling && !config.dev && config.SERVE_WEB==='true'){
  let ready=false;
  for(let i=0;i<8&&!ready;i++){
    try{
      const opts={signal:AbortSignal.timeout(6500),redirect:'error' as const};
      const [h,w]=await Promise.all([fetch(new URL('/api/health',config.WEBAPP_URL),opts),fetch(config.WEBAPP_URL,opts)]);
      ready=h.ok && w.ok && (await h.json() as {instance?:string}).instance===instanceId && (await w.text()).includes('id="root"');
    }catch{/* The tunnel may still be connecting. */}
    if(!ready)await delay(1200);
  }
  if(!ready){await app.close();await db.$disconnect();throw new Error('Public tunnel did not reach this Engy instance.');}
  console.log('Public Mini App verified:',config.WEBAPP_URL);
}
const job=polling?reminders():null;
if(polling) bot.start({onStart:async b=>{
  if(config.WEBAPP_URL.startsWith('https://')){
    await bot.api.setChatMenuButton({menu_button:{type:'web_app',text:'Учиться',web_app:{url:config.WEBAPP_URL}}});
  }
  console.log(`Bot @${b.username} ready`);
}}).catch(async err=>{
  console.error('Telegram polling stopped:',err?.description??'network or startup error');
  process.exitCode=1;
  await stop();
});
async function stop(){
  await job?.stop();
  if(bot.isRunning()) await bot.stop();
  await app.close();
  await db.$disconnect();
}
process.once('SIGINT',stop);
process.once('SIGTERM',stop);
