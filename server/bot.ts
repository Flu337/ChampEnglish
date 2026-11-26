import { Bot, InlineKeyboard, InputFile } from 'grammy';
import { AbortController } from 'abort-controller';
import cron from 'node-cron';
import { existsSync } from 'node:fs';
import { config } from './config';
import { db, withUser, profile, lock, addDays, DAY } from './store';
import { recordPayment, validInvoice } from './payment';
import { brand } from '../shared/course';

// getUpdates normally holds a request for 30 seconds.
export const bot=new Bot(config.BOT_TOKEN,{client:{timeoutSeconds:45}});
const canLaunch=config.WEBAPP_URL.startsWith('https://');
bot.command('start',async ctx=>{
  await withUser(ctx.from!,async()=>undefined);
  const caption=`Привет, ${ctx.from!.first_name}! Я твой тренер ${brand}. 🧢\nТри коротких урока — и мы подберём твой маршрут в английском. Готов к старту?`;
  const reply_markup=canLaunch?new InlineKeyboard().webApp('🚀 Начать маршрут',config.WEBAPP_URL):undefined;
  if(existsSync('web/public/mascot.png')) await ctx.replyWithPhoto(new InputFile('web/public/mascot.png'),{caption,reply_markup});
  else await ctx.reply(caption,{reply_markup});
  if(!canLaunch) await ctx.reply(`Локальный режим: открой ${config.WEBAPP_URL} на компьютере.`);
});
bot.command('profile',async ctx=>{
  const p=await withUser(ctx.from!,async(_tx,u,now)=>profile(u,now));
  await ctx.reply(`Паспорт ${brand} · ${p.name}\nУровень: ${p.englishLevel??`диагностика ${p.diagnosticCompleted}/3`}\n🔥 Серия: ${p.streak} · ⚡ ${p.xp} XP\n${p.isPro?`✦ PRO до ${p.proUntil!.slice(0,10)}`:'Бесплатный план'}`);
});
const admin=(id?:number)=>id!==undefined && BigInt(id)===config.adminId;
bot.command('admin',async ctx=>{
  if(!admin(ctx.from?.id)) return;
  const since=new Date(Date.now()-DAY);
  const [total,active,pro,pay]=await Promise.all([db.user.count(),db.user.count({where:{lastActiveAt:{gte:since}}}),
    db.user.count({where:{proUntil:{gt:new Date()}}}),db.payment.aggregate({where:{status:'paid'},_sum:{amountStars:true}})]);
  await ctx.reply(`Пульт тренера\nВсего учеников: ${total}\nАктивны за 24 ч: ${active}\nАктивных PRO: ${pro}\nОплачено: ${pay._sum.amountStars??0} ⭐`);
});
bot.command('grant_pro',async ctx=>{
  if(!admin(ctx.from?.id)) return;
  const match=/^(\d{1,16})\s+(\d{1,4})$/.exec(ctx.match.trim());
  if(!match || +match[2]<1) {await ctx.reply('Формат: /grant_pro <telegramId> <1–9999 дней>');return;}
  const id=BigInt(match[1]);
  const ok=await db.$transaction(async tx=>{
    await lock(tx,id);
    const u=await tx.user.findUnique({where:{telegramId:id}});
    if(!u) return false;
    await tx.user.update({where:{id:u.id},data:{proUntil:addDays(u.proUntil,+match[2],new Date())}});
    return true;
  });
  await ctx.reply(ok?'Готово! Срок PRO продлён.':'Ученик ещё не заходил в приложение.');
});
bot.command('reset_me',async ctx=>{
  if(!admin(ctx.from?.id)) return;
  await withUser(ctx.from!,async(tx,u,now)=>{
    await tx.attempt.deleteMany({where:{userId:u.id}});
    await tx.adTicket.deleteMany({where:{userId:u.id}});
    await tx.userLevelProgress.deleteMany({where:{userId:u.id}});
    await tx.user.update({where:{id:u.id},data:{englishLevel:null,diagnosticCompleted:0,xp:0,streak:0,hearts:5,freeLessonPasses:0,
      lastLessonAt:null,lastReminderAt:null,lastHeartRegenAt:now}});
  });
  await ctx.reply('Прогресс сброшен. Вводные уроки снова доступны.');
});
bot.on('pre_checkout_query',async ctx=>{
  const q=ctx.preCheckoutQuery;
  const ok=validInvoice(q.invoice_payload,q.from.id,q.currency,q.total_amount,true);
  const request=new AbortController();
  const timeout=setTimeout(()=>request.abort(),8000);
  try{
    await ctx.answerPreCheckoutQuery(ok,ok?{}:{error_message:'Открой новый счёт в приложении.'},request.signal);
  }finally{clearTimeout(timeout);}
});
bot.on('message:successful_payment',async ctx=>{
  const p=ctx.message.successful_payment;
  if(!validInvoice(p.invoice_payload,ctx.from.id,p.currency,p.total_amount,false)) return;
  if(await recordPayment(BigInt(ctx.from.id),p.telegram_payment_charge_id,p.total_amount))
    await ctx.reply('Готово! 30 дней PRO добавлены к твоему паспорту. ✦');
});
bot.command('paysupport',ctx=>ctx.reply(`По вопросам оплаты: tg://user?id=${config.ADMIN_TELEGRAM_ID}. Приложи номер операции из квитанции Telegram Stars.`));
bot.catch(e=>console.error('Bot update failed:',e.ctx.update.update_id,e.error instanceof Error?e.error.name:'unknown'));
export function reminders(){
  return cron.schedule('0 19 * * *',async()=>{
    const now=new Date(),today=new Date(now);
    today.setUTCHours(0,0,0,0);
    const users=await db.user.findMany({where:{streak:{gt:0},lastActiveAt:{lte:new Date(+now-20*3600000)},
      lastLessonAt:{gte:new Date(+today-DAY),lt:today},OR:[{lastReminderAt:null},{lastReminderAt:{lt:today}}]}});
    for(const u of users){
      try {
        await bot.api.sendMessage(String(u.telegramId),`🔥 Твоя серия — ${u.streak}. Один короткий урок сегодня сохранит огонёк!`,
          {reply_markup:canLaunch?new InlineKeyboard().webApp('На тренировку',config.WEBAPP_URL):undefined});
        await db.user.update({where:{id:u.id},data:{lastReminderAt:now}});
      } catch {console.warn('Could not deliver daily reminder:',u.id);}
    }
  },{timezone:'UTC',noOverlap:true});
}
