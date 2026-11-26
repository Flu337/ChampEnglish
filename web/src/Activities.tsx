import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Check, Compass, Crown, Flag, Heart, Infinity as InfinityIcon, Layers3, Lightbulb, LoaderCircle, Play, ShieldCheck, Star, Ticket, Timer, X, Zap } from 'lucide-react';
import { brand, levelNames, type Dashboard, type Finish, type Reply, type RewardKind, type Session } from '../../shared/course';
import { api, ApiError, haptic, showAd, tg } from './platform';
import { Mascot } from './Art';

export function Modal({children,close,label}:{children:ReactNode;close:()=>void;label:string}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const el=ref.current!;
    const prev=document.activeElement as HTMLElement|null;
    el.showModal();document.body.style.overflow='hidden';
    return ()=>{el.close();document.body.style.overflow='';prev?.focus();};
  },[]);
  return <dialog className="modal" ref={ref} aria-label={label} onCancel={e=>{e.preventDefault();close();}}>
    <button className="close-btn" onClick={close} aria-label="Вернуться на карту"><X size={19}/></button>{children}</dialog>;
}
export function Lesson({initial,finish,onGate}:{initial:Session;finish:(f:Finish)=>void;onGate:(id:number)=>void}){
  const [s,setS]=useState(initial),[sel,setSel]=useState<number[]>([]),[reply,setReply]=useState<Reply|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const q=s.question,build=q.type==='build';
  function select(i:number){if(reply||busy)return;tg()?.HapticFeedback?.selectionChanged();setSel(old=>build?[...old,i]:[i]);}
  async function check(){
    if(!sel.length||busy)return;setBusy(true);setError('');
    try {
      const r=await api<Reply>('lessons/answer',{id:s.id,questionId:q.id,answer:build?sel.map(i=>q.options[i]):q.options[sel[0]]});
      setReply(r);haptic(r.correct);
    } catch(e){
      if(e instanceof ApiError && e.code==='HEART')onGate(s.levelId);
      else setError(e instanceof Error?e.message:'Не удалось проверить ответ.');
    } finally{setBusy(false);}
  }
  function advance(){
    if(!reply)return;
    if(reply.finish){finish(reply.finish);return;}
    if(reply.needsHeart){onGate(s.levelId);return;}
    if(reply.next){setS(reply.next);setSel([]);setReply(null);setError('');}
  }
  return <div className="activity">
    <div className="eyebrow"><Compass size={16}/>{s.diagnostic?'ДИАГНОСТИКА':'ТРЕНИРОВКА'} · {q.difficulty}</div><h3>{s.title}</h3>
    <div className="activity-meter"><span>{s.index+1} из {s.total}</span><div className="meter"><i style={{width:`${100*(s.index+1)/s.total}%`}}/></div>{s.diagnostic?<ShieldCheck size={18}/>:<Heart size={18} color="#d66566"/>}</div>
    <div className="task-label">{build?'СОБЕРИ ПРЕДЛОЖЕНИЕ':q.type==='gap'?'ВСТАВЬ ПРОПУСК':'ВЫБЕРИ ОТВЕТ'}</div><h2>{q.prompt}</h2>
    {build?<div className="build-area"><div className="word-line" aria-label="Твой ответ">
      {!sel.length&&<small>Нажимай слова в нужном порядке</small>}
      {sel.map(i=><motion.button layoutId={`word-${q.id}-${i}`} key={i} className="word picked" disabled={!!reply||busy} onClick={()=>setSel(old=>old.filter(x=>x!==i))}>{q.options[i]}</motion.button>)}</div>
      <div className="word-bank">{q.options.map((word,i)=>sel.includes(i)?<span key={i} className="word ghost">{word}</span>:
        <motion.button layoutId={`word-${q.id}-${i}`} key={i} className="word" disabled={!!reply||busy} onClick={()=>select(i)}>{word}</motion.button>)}</div></div>:
      <div className="choices">{q.options.map((opt,i)=><button key={`${q.id}-${i}`} className={`choice ${sel[0]===i?'chosen':''} ${reply&&reply.solution===opt?'right':''} ${reply&&!reply.correct&&sel[0]===i?'wrong':''}`} disabled={!!reply||busy} onClick={()=>select(i)}><span>{String.fromCharCode(65+i)}</span>{opt}</button>)}</div>}
    <AnimatePresence>{reply&&<motion.div role="status" initial={{opacity:0,y:5}} animate={{opacity:1,y:0,x:reply.correct?0:[0,-5,5,-3,0]}} className={`feedback ${reply.correct?'yes':'no'}`}>
      <b>{reply.correct?<Check/>:<Lightbulb/>}{reply.correct?'Верно!':`Верный ответ: ${reply.solution}`}</b><p>{reply.explanation}</p></motion.div>}</AnimatePresence>
    {error&&<p className="error" role="alert">{error}</p>}
    <button className="btn primary wide" disabled={busy||!sel.length} onClick={reply?advance:check}>{busy?'Проверяем…':reply?(reply.finish?'Мой результат':'Дальше'):'Проверить'} <ArrowRight size={17}/></button>
  </div>;
}
export function Victory({result,close}:{result:Finish;close:()=>void}){
  return <div className="result-pane">
    <div className="confetti" aria-hidden="true">{Array.from({length:18},(_,i)=><i key={i} style={{left:`${i*5.5}%`,animationDelay:`${i%5*.11}s`,background:['#f4be3c','#49bd91','#65bdd4','#f29b8b'][i%4]}}/>)}</div>
    <div className="result-art"><Mascot mood="cheering"/></div><div className="eyebrow"><Flag size={15}/>{result.placement?'ВЕРДИКТ ТРЕНЕРА':'ШТАМП ПОЛУЧЕН'}</div>
    <h2>{result.placement?`${result.placement} · ${levelNames[result.placement]}`:'Урок пройден!'}</h2>
    <p>{result.placement?'Вот твоя точка старта! Подходящий модуль уже открыт на карте.':'Ещё одна остановка позади. Твой прогресс сохранён в паспорте.'}</p>
    <div className="result-chips"><span><Zap/> +{result.xp} XP</span><span><Check/> {result.score}% верно</span></div>
    <button className="btn primary wide" onClick={close}>К маршруту <ArrowRight size={18}/></button>
  </div>;
}
type TicketData={id:string;mock:boolean;readyAt:string};
export function MockAdModal({readyAt}:{readyAt:string}){
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),200);return ()=>clearInterval(t);},[]);
  const left=Math.max(0,Math.ceil((Date.parse(readyAt)-now)/1000));
  return <div className="mock-ad"><span className="eyebrow"><Timer size={15}/> ТЕСТОВЫЙ РОЛИК</span><Mascot mood="thinking"/><b>{left?`Разминка · ${left} сек`:'Просмотр завершён'}</b><small>Локальный режим AdsGram</small></div>;
}
export function Paywall({data,kind,backToLevel}:{data:Dashboard;kind:RewardKind;backToLevel:()=>Promise<void>}){
  const [ticket,setTicket]=useState<TicketData|null>(null),[phase,setPhase]=useState<'choose'|'mock'|'claim'>('choose');
  const [busy,setBusy]=useState(false),[msg,setMsg]=useState('');
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const [mockReady,setMockReady]=useState(false);
  useEffect(()=>{
    if(phase!=='mock'||!ticket)return;
    setMockReady(false);
    const timer=setTimeout(()=>setMockReady(true),Math.max(0,Date.parse(ticket.readyAt)-Date.now())+150);
    return ()=>clearTimeout(timer);
  },[phase,ticket]);
  async function getReward(t:TicketData){
    setPhase('claim');
    for(let i=0;mounted.current&&i<6;i++){
      try{await api('rewards/claim',{id:t.id});await backToLevel();return;}
      catch(e){if(!(e instanceof ApiError&&e.code==='PENDING'&&i<5))throw e;await new Promise(r=>setTimeout(r,1200));}
    }
  }
  async function reward(){
    setBusy(true);setMsg('');
    try{
      if(ticket&&phase!=='choose')await getReward(ticket);
      else{
        const t=await api<TicketData>('rewards/start',{kind});setTicket(t);
        if(t.mock){setTicket({...t,readyAt:new Date(Date.now()+5000).toISOString()});setPhase('mock');return;}
        await showAd(data.config.blockId);
        await getReward(t);
      }
    }catch(e){setMsg(e instanceof Error?e.message:'Просмотр не завершён. Попробуй ещё раз.');}
    finally{if(mounted.current)setBusy(false);}
  }
  async function buy(){
    if(!tg()?.initData){setMsg('Оплата Stars доступна внутри Telegram. Для проверки здесь можно посмотреть тестовый ролик.');return;}
    setBusy(true);setMsg('');
    try{
      const {url}=await api<{url:string}>('invoice',{});
      const status=await new Promise<string>(resolve=>tg()!.openInvoice(url,resolve));
      if(status==='paid'||status==='pending'){
        for(let i=0;mounted.current&&i<8;i++){
          if((await api<Dashboard>('home')).user.isPro){await backToLevel();return;}
          await new Promise(r=>setTimeout(r,900));
        }
        setMsg('Платёж обрабатывается. Вернись на карту и открой урок снова.');
      }else setMsg(status==='cancelled'?'Оплата отменена.':'Не удалось завершить оплату.');
    }catch(e){setMsg(e instanceof Error?e.message:'Сервис оплаты недоступен.');}
    finally{if(mounted.current)setBusy(false);}
  }
  return <div className="pay-pane"><div className="eyebrow"><Ticket size={15}/> ПУНКТ ПРОПУСКА</div>
    <h2>{kind==='heart'?'Пополнить сердца':'Следующая остановка'}</h2>
    <p>{kind==='heart'?'Одно сердце восстанавливается за 30 минут. Можно продолжить прямо сейчас.':'Выбери, как открыть следующий урок своего маршрута.'}</p>
    {phase==='choose'&&<div className="pro-card"><span className="tag"><Crown size={14}/> {brand.toUpperCase()} PRO</span><h3>30 дней путешествий</h3>
      <p><InfinityIcon/> Безлимитные сердца</p><p><Layers3/> Все игровые уровни</p><p><ShieldCheck/> Без рекламы</p>
      <button className="btn gold wide" disabled={busy} onClick={buy}><Star size={17} fill="currentColor"/> {data.config.price} Stars · на 30 дней</button></div>}
    {phase==='mock'&&ticket&&<MockAdModal readyAt={ticket.readyAt}/>}
    <button className="btn secondary wide" disabled={busy||(phase==='mock'&&!mockReady)} onClick={reward}>{busy?<LoaderCircle className="spin" size={16}/>:<Play size={16}/>}
      {phase==='choose'?(kind==='heart'?'Смотреть за +1 сердце':'Смотреть за билет на урок'):phase==='mock'?'Забрать награду':'Проверить награду'}</button>
    {msg&&<p role="status" className="inline-note">{msg}</p>}
  </div>;
}
