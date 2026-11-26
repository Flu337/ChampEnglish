import { type Prisma, type Level, type Question, type User, type Attempt } from '@prisma/client';
import { GameError } from './auth';
import { config } from './config';
import { db, isPro, profile, streakAt, utcDay, type Tx } from './store';
import { placementUnit, type Dashboard, type Session, type Reply, type Task, type Ranking } from '../shared/course';

function available(u:User,l:Level,done:Set<number>){
  if(l.isDiagnostic) return l.order===u.diagnosticCompleted+1;
  if(u.diagnosticCompleted<3) return false;
  return (l.order===1 && l.unitId<=placementUnit(u.englishLevel)) ||
    done.has(l.order===1?(l.unitId-1)*100+6:l.id-1);
}
export async function dashboard(tx:Tx,u:User,now:Date):Promise<Dashboard>{
  const [units,progress,active]=await Promise.all([
    tx.unit.findMany({orderBy:{order:'asc'},include:{levels:{orderBy:{order:'asc'},include:{_count:{select:{questions:true}}}}}}),
    tx.userLevelProgress.findMany({where:{userId:u.id,completed:true}}),
    tx.attempt.findFirst({where:{userId:u.id,finished:false}})
  ]);
  const done=new Set(progress.map(p=>p.levelId)), scores=new Map(progress.map(p=>[p.levelId,p.score]));
  const mapped:Dashboard['units']=units.map(({levels,...unit})=>({...unit,levels:levels.map(l=>({
    id:l.id,title:l.title,order:l.order,isDiagnostic:l.isDiagnostic,xpReward:l.xpReward,count:l._count.questions,
    score:scores.get(l.id)??null,status:done.has(l.id)?'done':active?.levelId===l.id?'active':
      available(u,l,done) || (!l.isDiagnostic && u.diagnosticCompleted===3 && isPro(u,now))?'open':'locked'
  }))}));
  const open=mapped.flatMap(unit=>unit.levels).filter(l=>l.status==='open');
  const preferred=u.diagnosticCompleted===3?placementUnit(u.englishLevel)*100+1:1;
  return {user:profile(u,now),units:mapped,recommendedId:active?.levelId??open.find(l=>l.id>=preferred)?.id??open[0]?.id??null,
    config:{price:config.PRO_PRICE_STARS,blockId:config.ADSGRAM_BLOCK_ID}};
}
type FullLevel=Level&{questions:Question[]};
function session(a:Attempt,level:FullLevel):Session{
  const q=level.questions[a.cursor];
  return {id:a.id,levelId:level.id,title:level.title,diagnostic:level.isDiagnostic,index:a.cursor,total:level.questions.length,
    question:{id:q.id,type:q.type as Task['type'],prompt:q.prompt,options:q.optionsJson as string[],difficulty:q.difficulty}};
}
const withQuestions={questions:{orderBy:{order:'asc' as const}}};
function checkHearts(u:User,now:Date,l:Level){
  if(!l.isDiagnostic && !isPro(u,now) && !u.hearts) throw new GameError('HEART','Нужно ещё одно сердце.');
}
export async function start(tx:Tx,u:User,now:Date,id:number):Promise<Session>{
  const l=await tx.level.findUnique({where:{id},include:withQuestions});
  if(!l?.questions.length) throw new GameError('MISSING','Урок не найден.',404);
  const old=await tx.attempt.findUnique({where:{userId:u.id}});
  if(old && !old.finished){
    if(old.levelId!==id) throw new GameError('ACTIVE','Сначала закончи начатый урок.');
    checkHearts(u,now,l);
    return session(old,l);
  }
  const done=new Set((await tx.userLevelProgress.findMany({where:{userId:u.id,completed:true},select:{levelId:true}})).map(p=>p.levelId));
  if(done.has(id)) throw new GameError('DONE','Этот урок уже пройден.');
  if(!(available(u,l,done) || (!l.isDiagnostic && u.diagnosticCompleted===3 && isPro(u,now))))
    throw new GameError('LOCKED','Этот урок пока закрыт.');
  checkHearts(u,now,l);
  if(!l.isDiagnostic && !isPro(u,now)){
    if(!u.freeLessonPasses) throw new GameError('PASS','Для нового урока нужен билет.');
    await tx.user.update({where:{id:u.id},data:{freeLessonPasses:{decrement:1}}});
  }
  if(old) await tx.attempt.delete({where:{id:old.id}});
  return session(await tx.attempt.create({data:{userId:u.id,levelId:id}}),l);
}
export function placement(percent:number){return percent>=85?'B2':percent>=65?'B1':percent>=40?'A2':'A1';}
export async function answer(tx:Tx,u:User,now:Date,id:string,qid:number,value:string|string[]):Promise<Reply>{
  const a=await tx.attempt.findUnique({where:{id},include:{level:{include:withQuestions}}});
  if(!a || a.userId!==u.id) throw new GameError('MISSING','Занятие не найдено.',404);
  const cached=a.lastReply as unknown as Reply|null;
  if(cached?.questionId===qid) return cached;
  const l=a.level,q=l.questions[a.cursor];
  if(a.finished || q?.id!==qid) throw new GameError('ORDER','Открой текущий вопрос на карте.');
  checkHearts(u,now,l);
  const options=q.optionsJson as string[];
  if(q.type==='build' ? !Array.isArray(value) || !value.length || value.length>options.length ||
    value.some((v,i)=>value.slice(0,i+1).filter(w=>w===v).length>options.filter(w=>w===v).length) :
    typeof value!=='string' || !options.includes(value)) throw new GameError('ANSWER','Выбери ответ из предложенных.',400);
  const correct=JSON.stringify(value)===JSON.stringify(q.correctAnswerJson);
  let hearts=u.hearts;
  if(!correct && !l.isDiagnostic && !isPro(u,now)){
    hearts--;
    await tx.user.update({where:{id:u.id},data:{hearts,...(u.hearts===5?{lastHeartRegenAt:now}:{})}});
  }
  const cursor=a.cursor+1,hits=a.correct+Number(correct),finished=cursor===l.questions.length;
  const reply:Reply={questionId:qid,correct,solution:Array.isArray(q.correctAnswerJson)?q.correctAnswerJson.join(' '):String(q.correctAnswerJson),
    explanation:q.explanation,hearts,needsHeart:!finished&&!l.isDiagnostic&&!isPro(u,now)&&hearts===0,
    next:finished?null:session({...a,cursor},l),finish:null};
  if(finished){
    const score=Math.round(100*hits/cursor);
    await tx.userLevelProgress.create({data:{userId:u.id,levelId:l.id,completed:true,score,xpEarned:l.xpReward,completedAt:now}});
    const streak=u.lastLessonAt && utcDay(u.lastLessonAt)===utcDay(now)?u.streak:streakAt(u,now)+1;
    let verdict:string|null=null;
    if(l.isDiagnostic && u.diagnosticCompleted===2){
      const stats=await tx.userLevelProgress.aggregate({where:{userId:u.id,level:{isDiagnostic:true}},_avg:{score:true}});
      verdict=placement(stats._avg.score??0);
    }
    await tx.user.update({where:{id:u.id},data:{xp:{increment:l.xpReward},streak,lastLessonAt:now,
      ...(l.isDiagnostic?{diagnosticCompleted:{increment:1}}:{}),...(verdict?{englishLevel:verdict}:{})}});
    reply.finish={score,xp:l.xpReward,placement:verdict};
  }
  await tx.attempt.update({where:{id},data:{cursor,correct:hits,finished,lastReply:reply as unknown as Prisma.InputJsonValue}});
  return reply;
}
export async function league(userId:number,now=new Date()):Promise<Ranking[]>{
  const monday=new Date(now);
  monday.setUTCHours(0,0,0,0);
  monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);
  const rows=await db.userLevelProgress.groupBy({by:['userId'],where:{completed:true,completedAt:{gte:monday}},
    _sum:{xpEarned:true},orderBy:[{_sum:{xpEarned:'desc'}},{userId:'asc'}],take:20});
  const users=await db.user.findMany({where:{id:{in:rows.map(r=>r.userId)}},select:{id:true,firstName:true}});
  return rows.map(r=>({name:users.find(u=>u.id===r.userId)?.firstName??'Ученик',xp:r._sum.xpEarned??0,me:r.userId===userId}));
}
