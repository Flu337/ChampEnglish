import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createApp } from '../server/api';
import { identify } from '../server/auth';
import { config } from '../server/config';
import { db, DAY, HEART_MS, regenerate, streakAt } from '../server/store';
import { invoicePayload, validInvoice, recordPayment } from '../server/payment';
import { placement } from '../server/game';
import { bot } from '../server/bot';
import type { Dashboard, Reply, Session } from '../shared/course';

const app=createApp(),id=700001;
function signed(user:number,date=Date.now()){
  const p=new URLSearchParams({auth_date:String(Math.floor(date/1000)),user:JSON.stringify({id:user,first_name:'Тестовый ученик'}),query_id:'offline-test'});
  const key=createHmac('sha256','WebAppData').update(config.BOT_TOKEN).digest();
  p.sort();p.set('hash',createHmac('sha256',key).update([...p].map(([k,v])=>`${k}=${v}`).join('\n')).digest('hex'));return p.toString();
}
async function req(path:string,payload?:object,who=id){
  return app.inject({method:payload?'POST':'GET',url:`/api/${path}`,payload,headers:{'x-telegram-init-data':signed(who)}});
}
async function ok<T>(path:string,payload?:object,who=id):Promise<T>{
  const r=await req(path,payload,who);assert.equal(r.statusCode,200,r.body);return r.json<T>();
}
async function code(path:string,payload:object,expected:string){assert.equal((await req(path,payload)).json().code,expected);}
after(async()=>{await app.close();await db.$disconnect();});

test('Telegram identity is signed, fresh and never falls back on invalid data',()=>{
  assert.equal(identify(signed(id)).id,id);
  assert.equal(identify('').id,896476621);
  assert.throws(()=>identify(signed(id).replace(String(id),'999999')));
  assert.throws(()=>identify(signed(id,Date.now()-2*DAY)));
  assert.throws(()=>identify(signed(id)+'&user={}'));
  assert.throws(()=>identify('bad'));
});
test('UTC streak and partial heart intervals survive day boundaries',()=>{
  const t=new Date('2026-03-02T00:01:00Z'),since=new Date(+t-HEART_MS*2-1000);
  assert.deepEqual(regenerate(2,since,t),{hearts:4,lastHeartRegenAt:new Date(+t-1000)});
  assert.equal(regenerate(4,since,t).hearts,5);
  assert.equal(streakAt({lastLessonAt:new Date(+t-DAY),streak:8} as any,t),8);
  assert.equal(streakAt({lastLessonAt:new Date(+t-2*DAY),streak:8} as any,t),0);
  assert.deepEqual([0,40,65,85].map(placement),['A1','A2','B1','B2']);
});
test('full journey: placement, access gates, resume, rewards and one-time XP',async()=>{
  const home=()=>ok<Dashboard>('home');
  const first=await home();
  assert.deepEqual(first.units.map(u=>u.levels.length),[3,6,6,6,6,6]);
  assert.equal(first.recommendedId,1);
  assert.equal(first.units.flatMap(u=>u.levels).reduce((n,l)=>n+l.count,0),125);
  await code('lessons/start',{levelId:401},'LOCKED');
  await code('rewards/start',{kind:'pass'},'DIAGNOSTIC');await code('invoice',{},'DIAGNOSTIC');
  let verdict:string|null=null;
  for(let levelId=1;levelId<=3;levelId++){
    let s=await ok<Session>('lessons/start',{levelId});
    for(let i=0;i<5;i++){
      assert.equal(s.index,i);
      assert.equal('correctAnswerJson' in s.question,false);
      const q=await db.question.findUniqueOrThrow({where:{id:s.question.id}});
      const body={id:s.id,questionId:q.id,answer:levelId===1&&i===0?s.question.options[0]:q.correctAnswerJson};
      if(levelId===1&&i===0){
        assert.equal((await req('lessons/answer',body,700002)).statusCode,404);
        await code('lessons/answer',{...body,questionId:q.id+1},'ORDER');
      }
      const [r,replayed]=await Promise.all([ok<Reply>('lessons/answer',body),ok<Reply>('lessons/answer',body)]);
      assert.deepEqual(r,replayed);
      assert.equal(r.hearts,5);
      if(r.next){s=r.next;if(i===1)assert.deepEqual(await ok('lessons/start',{levelId}),s);}
      if(r.finish)verdict=r.finish.placement;
    }
  }
  assert.equal(verdict,'B2');
  const d=await home();assert.equal(d.user.xp,60);assert.equal(d.user.streak,1);assert.equal(d.recommendedId,401);
  await code('lessons/start',{levelId:401},'PASS');
  const t=await ok<{id:string}>('rewards/start',{kind:'pass'});
  await code('rewards/claim',{id:t.id},'PENDING');
  await db.adTicket.update({where:{id:t.id},data:{createdAt:new Date(Date.now()-5500)}});
  await Promise.all([ok('rewards/claim',{id:t.id}),ok('rewards/claim',{id:t.id})]);
  assert.equal((await home()).user.freeLessonPasses,1);
  const [s,s2]=await Promise.all([ok<Session>('lessons/start',{levelId:401}),ok<Session>('lessons/start',{levelId:401})]);
  assert.equal(s.id,s2.id);assert.equal((await home()).user.freeLessonPasses,0);
  await db.user.update({where:{telegramId:BigInt(id)},data:{hearts:1,lastHeartRegenAt:new Date()}});
  const q=await db.question.findUniqueOrThrow({where:{id:s.question.id}});
  const wrong=s.question.options.find(x=>x!==q.correctAnswerJson)!;
  const miss=await ok<Reply>('lessons/answer',{id:s.id,questionId:q.id,answer:wrong});
  assert.equal(miss.hearts,0);await code('lessons/start',{levelId:401},'HEART');
  const life=await ok<{id:string}>('rewards/start',{kind:'heart'});
  await db.adTicket.update({where:{id:life.id},data:{createdAt:new Date(Date.now()-5500)}});
  await ok('rewards/claim',{id:life.id});
  let rest=await ok<Session>('lessons/start',{levelId:401});assert.equal(rest.index,1);
  for(;;){
    const q=await db.question.findUniqueOrThrow({where:{id:rest.question.id}});
    const body={id:rest.id,questionId:q.id,answer:q.correctAnswerJson};
    const r=await ok<Reply>('lessons/answer',body);
    if(!r.next){assert.deepEqual(r,await ok('lessons/answer',body));break;}rest=r.next;
  }
  assert.equal((await home()).user.xp,90);
  assert.deepEqual((await ok<{xp:number;me:boolean}[]>('league')).map(r=>[r.xp,r.me]),[[90,true]]);
  await db.userLevelProgress.updateMany({where:{levelId:401},data:{completedAt:new Date(Date.now()-8*DAY)}});
  assert.equal((await ok<{xp:number}[]>('league'))[0].xp,60);
});
test('AdsGram requires server confirmation; confirmation and claim are idempotent',async()=>{
  config.ADSGRAM_BLOCK_ID='123';config.ADSGRAM_CALLBACK_SECRET='test-only-secret-at-least-24-chars';
  try{
    const t=await ok<{id:string;mock:boolean}>('rewards/start',{kind:'pass'});assert.equal(t.mock,false);
    await code('rewards/claim',{id:t.id},'PENDING');
    assert.equal((await req(`adsgram/reward?secret=wrong&userId=${id}`)).statusCode,404);
    for(let i=0;i<2;i++)await ok(`adsgram/reward?secret=${config.ADSGRAM_CALLBACK_SECRET}&userId=${id}`);
    await ok('rewards/claim',{id:t.id});await ok('rewards/claim',{id:t.id});
    assert.equal((await ok<Dashboard>('home')).user.freeLessonPasses,1);
  }finally{config.ADSGRAM_BLOCK_ID='';config.ADSGRAM_CALLBACK_SECRET='';}
});
test('Stars invoice binds payer, price and currency; duplicate Telegram updates grant only once',async()=>{
  const payload=invoicePayload(BigInt(id),75);
  assert.ok(validInvoice(payload,id,'XTR',75,true));
  assert.equal(validInvoice(payload,id+1,'XTR',75,true),false);
  assert.equal(validInvoice(payload,id,'USD',75,true),false);
  assert.equal(validInvoice(payload,id,'XTR',1,true),false);
  assert.equal(validInvoice(payload,id,'XTR',75,true,Date.now()+DAY),false);
  const replies:{method:string;payload:any}[]=[];
  bot.botInfo={id:123456,is_bot:true,first_name:'Test',username:'engy_test_bot',can_join_groups:false,
    can_read_all_group_messages:false,supports_inline_queries:false,can_connect_to_business:false,has_main_web_app:true} as typeof bot.botInfo;
  bot.api.config.use(async(_prev,method,p)=>{replies.push({method,payload:p});return {ok:true,result:true} as any;});
  const from={id,first_name:'Test',is_bot:false};
  await bot.handleUpdate({update_id:1,pre_checkout_query:{id:'q1',from,currency:'XTR',total_amount:75,invoice_payload:payload}});
  assert.equal(replies[0].method,'answerPreCheckoutQuery');assert.equal(replies[0].payload.ok,true);
  const msg={message_id:1,date:Math.floor(Date.now()/1000),from,chat:{id,type:'private' as const,first_name:'Test'}};
  const payment={currency:'XTR',total_amount:75,invoice_payload:payload,telegram_payment_charge_id:'test-charge-1',provider_payment_charge_id:''};
  await Promise.all([1,2].map(i=>bot.handleUpdate({update_id:1+i,message:{...msg,successful_payment:payment}})));
  assert.equal(await db.payment.count(),1);
  let d=await ok<Dashboard>('home');const first=Date.parse(d.user.proUntil!);
  assert.ok(Math.abs(first-Date.now()-30*DAY)<60_000);
  await recordPayment(BigInt(id),'test-charge-2',75);
  d=await ok<Dashboard>('home');assert.equal(Date.parse(d.user.proUntil!)-first,30*DAY);
  assert.equal(d.units.at(-1)?.levels.at(-1)?.status,'open');
  await db.user.update({where:{telegramId:BigInt(id)},data:{hearts:0}});
  assert.equal((await ok<Session>('lessons/start',{levelId:506})).levelId,506);
  assert.equal((await ok<Dashboard>('home')).user.freeLessonPasses,1);
});
