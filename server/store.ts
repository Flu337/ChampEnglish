import { PrismaClient, type Prisma, type User } from '@prisma/client';
import { type Identity, GameError } from './auth';
import type { Profile } from '../shared/course';

export const db = new PrismaClient();
export type Tx = Prisma.TransactionClient;
export const DAY=86_400_000, HEART_MS=1_800_000;
export const utcDay=(date:Date)=>Math.floor(date.getTime()/DAY);
export const isPro=(u:User, now:Date)=>!!u.proUntil && u.proUntil>now;
export const streakAt=(u:User,now:Date)=>u.lastLessonAt && utcDay(now)-utcDay(u.lastLessonAt)<=1 ? u.streak : 0;
export function regenerate(hearts:number, since:Date, now:Date) {
  const ticks=Math.floor((now.getTime()-since.getTime())/HEART_MS);
  if(hearts>=5 || ticks<=0) return {};
  const next=Math.min(5,hearts+ticks);
  return {hearts:next,lastHeartRegenAt:next===5?now:new Date(since.getTime()+ticks*HEART_MS)};
}
export function profile(u:User,now:Date):Profile {
  return {name:u.firstName, englishLevel:u.englishLevel, diagnosticCompleted:u.diagnosticCompleted, xp:u.xp,
    streak:streakAt(u,now), hearts:u.hearts,nextHeartAt:u.hearts<5?new Date(+u.lastHeartRegenAt+HEART_MS).toISOString():null,
    proUntil:u.proUntil?.toISOString()??null,isPro:isPro(u,now),freeLessonPasses:u.freeLessonPasses};
}
// The same per-user lock serializes API, payment and admin mutations across replicas.
export async function lock(tx:Tx,id:bigint) {await tx.$executeRaw`SELECT pg_advisory_xact_lock(${id}::bigint)`;}
export function withUser<T>(who:Identity, fn:(tx:Tx,user:User,now:Date)=>Promise<T>) {
  return db.$transaction(async tx=>{
    const id=BigInt(who.id);
    await lock(tx,id);
    const now=new Date();
    const names={firstName:who.first_name,username:who.username??null};
    let u=await tx.user.upsert({where:{telegramId:id},create:{telegramId:id,...names},update:{...names,lastActiveAt:now}});
    const regen=regenerate(u.hearts,u.lastHeartRegenAt,now);
    if(regen.hearts!==undefined) u=await tx.user.update({where:{id:u.id},data:regen});
    return fn(tx,u,now);
  },{timeout:10000});
}
export function gate(u:User,now:Date){
  if(u.diagnosticCompleted<3) throw new GameError('DIAGNOSTIC','Сначала пройди три вводных урока.');
  if(isPro(u,now)) throw new GameError('PRO','У тебя уже есть PRO.');
}
export function addDays(proUntil:Date|null,days:number,now:Date){
  return new Date(Math.max(now.getTime(),proUntil?.getTime()??0)+days*DAY);
}
