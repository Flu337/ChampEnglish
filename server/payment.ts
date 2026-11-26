import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from './config';
import { db, lock, addDays } from './store';

function sign(text:string){return createHmac('sha256',config.BOT_TOKEN).update('engy-invoice:'+text).digest('base64url');}
export function invoicePayload(id:bigint,amount:number,now=Date.now()){
  const text=`p1:${id}:${amount}:${now}`;
  return `${text}:${sign(text)}`;
}
export function validInvoice(payload:string,id:number,currency:string,amount:number,checkout:boolean,now=Date.now()){
  const [tag,user,price,issued,mac,...rest]=payload.split(':');
  if(rest.length || tag!=='p1' || user!==String(id) || price!==String(amount) || amount<=0 || currency!=='XTR' ||
    !/^\d+$/.test(issued) || (checkout && (Number(issued)>now+60000 || now-Number(issued)>3600000))) return false;
  const expected=Buffer.from(sign([tag,user,price,issued].join(':'))),received=Buffer.from(mac??'');
  return expected.length===received.length && timingSafeEqual(expected,received);
}
export function recordPayment(id:bigint,charge:string,amount:number){
  return db.$transaction(async tx=>{
    await lock(tx,id);
    const user=await tx.user.findUniqueOrThrow({where:{telegramId:id}});
    const inserted=await tx.payment.createMany({data:[{userId:user.id,telegramPaymentChargeId:charge,amountStars:amount,status:'paid'}],skipDuplicates:true});
    if(!inserted.count) return false;
    await tx.user.update({where:{id:user.id},data:{proUntil:addDays(user.proUntil,30,new Date())}});
    return true;
  });
}
