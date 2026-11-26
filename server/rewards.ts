import type { User } from '@prisma/client';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { config } from './config';
import { GameError } from './auth';
import { gate, lock, db, type Tx } from './store';
import type { RewardKind } from '../shared/course';

const TTL=15*60_000;
export async function newTicket(tx:Tx,u:User,now:Date,kind:RewardKind){
  gate(u,now);
  if(kind==='heart' && u.hearts===5) throw new GameError('FULL','Сердца уже полные.');
  const last=await tx.adTicket.findUnique({where:{userId:u.id}});
  const existing=last && !last.claimedAt && +now-+last.createdAt<TTL && last.kind===kind;
  const data={id:randomUUID(),kind,createdAt:now,verifiedAt:null,claimedAt:null};
  const ticket=existing?last:await tx.adTicket.upsert({where:{userId:u.id},create:{userId:u.id,...data},update:data});
  return {id:ticket.id,mock:!config.ADSGRAM_BLOCK_ID,readyAt:new Date(+ticket.createdAt+5000).toISOString()};
}
export async function confirmView(secret:string,telegramId:bigint){
  const a=Buffer.from(secret),b=Buffer.from(config.ADSGRAM_CALLBACK_SECRET);
  if(!config.ADSGRAM_BLOCK_ID || a.length!==b.length || !timingSafeEqual(a,b)) throw new GameError('MISSING','Not found',404);
  await db.$transaction(async tx=>{
    await lock(tx,telegramId);
    await tx.adTicket.updateMany({where:{user:{telegramId},claimedAt:null,verifiedAt:null,createdAt:{gte:new Date(Date.now()-TTL)}},data:{verifiedAt:new Date()}});
  });
}
export async function claim(tx:Tx,u:User,now:Date,id:string){
  const t=await tx.adTicket.findUnique({where:{id}});
  if(!t || t.userId!==u.id) throw new GameError('TICKET','Сеанс просмотра не найден.');
  if(t.claimedAt) return {granted:true};
  gate(u,now);
  if(+now-+t.createdAt>TTL) throw new GameError('EXPIRED','Сеанс истёк. Открой новый ролик.');
  if(config.ADSGRAM_BLOCK_ID ? !t.verifiedAt : +now-+t.createdAt<5000)
    throw new GameError('PENDING','Ждём подтверждение просмотра.');
  await tx.adTicket.update({where:{id},data:{claimedAt:now}});
  await tx.user.update({where:{id:u.id},data:t.kind==='heart'?{hearts:Math.min(5,u.hearts+1)}:{freeLessonPasses:{increment:1}}});
  return {granted:true};
}
