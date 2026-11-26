import Fastify from 'fastify';
import { z, ZodError } from 'zod';
import { GameError, identify } from './auth';
import { db, withUser, gate } from './store';
import { dashboard, start, answer, league } from './game';
import { newTicket, claim, confirmView } from './rewards';
import { config } from './config';
import { invoicePayload } from './payment';
import { bot } from './bot';
import { brand } from '../shared/course';
import { randomUUID } from 'node:crypto';

export const instanceId=randomUUID();
export function createApp(){
  const app=Fastify({bodyLimit:32768});
  app.setErrorHandler((err,_req,reply)=>{
    if(err instanceof GameError) return reply.status(err.status).send({code:err.code,message:err.message});
    if(err instanceof ZodError || (err instanceof Error && 'statusCode' in err && err.statusCode===400))
      return reply.status(400).send({code:'INPUT',message:'Проверь данные запроса.'});
    console.error('API error:',err instanceof Error?err.name:'unknown');
    return reply.status(500).send({code:'SERVER',message:'Не удалось связаться с тренером. Попробуй ещё раз.'});
  });
  app.get('/api/health',async(_req,reply)=>{await db.$queryRaw`SELECT 1`;reply.header('cache-control','no-store');return {ok:true,instance:instanceId};});
  const auth=(headers:Record<string,unknown>)=>identify(z.string().max(12000).parse(headers['x-telegram-init-data']??''));
  app.get('/api/home',req=>withUser(auth(req.headers),dashboard));
  app.post('/api/lessons/start',req=>{
    const {levelId}=z.object({levelId:z.number().int().positive()}).parse(req.body);
    return withUser(auth(req.headers),(tx,u,n)=>start(tx,u,n,levelId));
  });
  app.post('/api/lessons/answer',req=>{
    const body=z.object({id:z.string().uuid(),questionId:z.number().int(),answer:z.union([z.string().max(512),z.array(z.string().max(128)).max(50)])}).parse(req.body);
    return withUser(auth(req.headers),(tx,u,n)=>answer(tx,u,n,body.id,body.questionId,body.answer));
  });
  app.get('/api/league',async req=>league(await withUser(auth(req.headers),async(_tx,u)=>u.id)));
  app.post('/api/rewards/start',req=>{
    const {kind}=z.object({kind:z.enum(['heart','pass'])}).parse(req.body);
    return withUser(auth(req.headers),(tx,u,n)=>newTicket(tx,u,n,kind));
  });
  app.post('/api/rewards/claim',req=>{
    const {id}=z.object({id:z.string().uuid()}).parse(req.body);
    return withUser(auth(req.headers),(tx,u,n)=>claim(tx,u,n,id));
  });
  app.get('/api/adsgram/reward',async req=>{
    const {secret,userId}=z.object({secret:z.string().max(512),userId:z.string().regex(/^\d{1,16}$/)}).parse(req.query);
    await confirmView(secret,BigInt(userId)); return {ok:true};
  });
  app.post('/api/invoice',async req=>{
    const id=await withUser(auth(req.headers),async(_tx,u,n)=>{gate(u,n);return u.telegramId;});
    const price=config.PRO_PRICE_STARS;
    const url=await bot.api.createInvoiceLink(`${brand} PRO · 30 дней`,'Все уровни, безлимитные сердца и занятия без рекламы.',
      invoicePayload(id,price),'','XTR',[{label:'PRO на 30 дней',amount:price}]);
    return {url};
  });
  return app;
}
