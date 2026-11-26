import { useCallback, useEffect, useState } from 'react';
import { Award, BookOpen, Compass, Flag, Heart, IdCard, LoaderCircle, Map, RefreshCw, Stamp, Ticket, Trophy } from 'lucide-react';
import { brand, levelNames, type Dashboard, type Finish, type Ranking, type RewardKind, type Session } from '../../shared/course';
import { api, ApiError, initTelegram, tg } from './platform';
import { Hero, Roadmap, Sidebar, Stats } from './Map';
import { Lesson, Modal, Paywall, Victory } from './Activities';

type Page='map'|'league'|'passport';
type Overlay={type:'lesson';s:Session}|{type:'finish';result:Finish}|{type:'pay';kind:RewardKind;id:number};
const pages=[{id:'map',title:'Маршрут',icon:Map},{id:'league',title:'Лига',icon:Trophy},{id:'passport',title:'Паспорт',icon:IdCard}] as const;
function Brand(){return <span className="brand"><img src="/icon.svg" alt=""/><span>{brand.toLowerCase()}<i>.</i></span></span>;}
function League({reload}:{reload:number}){
  const [rows,setRows]=useState<Ranking[]|null>(null),[error,setError]=useState(''),[attempt,retry]=useState(0);
  useEffect(()=>{let live=true;setError('');
    api<Ranking[]>('league').then(r=>{if(live)setRows(r);}).catch(e=>{if(live)setError(e.message);});return()=>{live=false;};
  },[reload,attempt]);
  return <section className="paper alt-card"><span className="square lavender"><Trophy/></span><div className="eyebrow">С ПОНЕДЕЛЬНИКА · UTC</div><h2>Топ-20 недели</h2>
    <p>Каждый пройденный урок добавляет XP в недельный зачёт.</p>
    {error?<button className="btn secondary" onClick={()=>retry(x=>x+1)}>{error} · Повторить</button>:!rows?<LoaderCircle className="spin"/>:rows.length?<ol className="ranking">
      {rows.map((r,i)=><li key={i} className={r.me?'is-me':''}><span>{String(i+1).padStart(2,'0')}</span><b>{r.name} {r.me&&<small>ты</small>}</b><strong>{r.xp} XP</strong></li>)}</ol>:
      <div className="empty"><Flag/><h3>Первая строчка свободна</h3><p>Заверши урок, и твоё имя появится здесь.</p></div>}</section>;
}
function Passport({data}:{data:Dashboard}){
  const u=data.user,done=data.units.flatMap(x=>x.levels).filter(l=>l.status==='done');
  return <section className="paper alt-card passport"><div className="passport-top"><div><div className="eyebrow"><Stamp size={15}/> LANGUAGE CLUB · MEMBER PASS</div><h2>{u.name}</h2>
    <p>{u.englishLevel?`${u.englishLevel} · ${levelNames[u.englishLevel]}`:'Уровень определим после диагностики'}</p></div><div className="round-stamp"><Compass/><span>EXPLORER</span></div></div>
    <Stats u={u}/><div className="passport-lines"><p><Ticket/> Билеты на урок <b>{u.freeLessonPasses}</b></p><p><Award/> План <b>{u.isPro?`PRO до ${u.proUntil!.slice(0,10)}`:'Бесплатный'}</b></p>
      <p><BookOpen/> Пройдено уроков <b>{done.length} / 33</b></p>{u.nextHeartAt&&!u.isPro&&<p><Heart/> Следующее сердце <b>{new Date(u.nextHeartAt).toLocaleTimeString('ru',{hour:'2-digit',minute:'2-digit'})}</b></p>}</div>
    <h3>Штампы маршрута</h3><div className="stamps">{data.units.map(unit=>{const finished=unit.levels.every(l=>l.status==='done');return <div key={unit.id} className={finished?'earned':''}><Flag size={16}/><b>{unit.id===0?'Старт':`0${unit.id}`}</b></div>;})}</div></section>;
}
export default function App(){
  const [data,setData]=useState<Dashboard|null>(null),[page,setPage]=useState<Page>('map'),[overlay,setOverlay]=useState<Overlay|null>(null);
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[toast,setToast]=useState(''),[revision,setRevision]=useState(0);
  const boot=useCallback(async()=>{setError('');try{await initTelegram();setData(await api<Dashboard>('home'));}catch(e){setError(e instanceof Error?e.message:'Не удалось загрузить маршрут.');}},[]);
  const refresh=useCallback(async()=>{const d=await api<Dashboard>('home');setData(d);return d;},[]);
  useEffect(()=>{void boot();},[boot]);
  useEffect(()=>{if(!toast)return;const id=setTimeout(()=>setToast(''),3800);return()=>clearTimeout(id);},[toast]);
  useEffect(()=>{const next=data?.user.nextHeartAt;if(!next)return;
    const timer=setTimeout(()=>{refresh().catch(e=>setToast(e.message));},Math.max(250,Date.parse(next)-Date.now()+150));
    return ()=>clearTimeout(timer);},[data?.user.nextHeartAt,refresh]);
  useEffect(()=>{if(!data)return;const visible=()=>{if(document.visibilityState==='visible')refresh().catch(e=>setToast(e.message));};
    document.addEventListener('visibilitychange',visible);return()=>document.removeEventListener('visibilitychange',visible);},[!!data,refresh]);
  const close=useCallback(()=>{setOverlay(null);refresh().catch(e=>setToast(e.message));setRevision(v=>v+1);},[refresh]);
  useEffect(()=>{const back=tg()?.BackButton;if(!back)return;
    const handler=()=>{if(overlay)close();else setPage('map');};
    if(overlay||page!=='map'){back.show();back.onClick(handler);}else back.hide();
    return ()=>{back.offClick(handler);back.hide();};},[page,overlay,close,data!==null]);
  async function go(id:number){
    setBusy(true);
    try{setOverlay({type:'lesson',s:await api<Session>('lessons/start',{levelId:id})});}
    catch(e){if(e instanceof ApiError && ['HEART','PASS'].includes(e.code))setOverlay({type:'pay',id,kind:e.code==='HEART'?'heart':'pass'});
      else {setOverlay(null);setToast(e instanceof Error?e.message:'Не удалось начать урок.');}}
    finally{setBusy(false);}
  }
  function nav(p:Page){setPage(p);window.scrollTo({top:0,behavior:'instant'});}
  const [title,sub]=page==='map'?['Мой маршрут','Твой путеводитель по английскому — от первых слов до уверенной речи.']:
    page==='league'?['Лига недели','Копи опыт и встречай других участников языкового клуба.']:['Мой паспорт','Твои достижения, уровень и отметки с пройденного маршрута.'];
  return <>
    <header className="site-head"><div className="nav-wrap"><button aria-label={`Главная ${brand}`} onClick={()=>nav('map')}><Brand/></button>
      <span className="brand-caption">LANGUAGE<br/>CLUB</span><nav className="nav-tabs" aria-label="Главное меню">{pages.map(p=><button aria-current={page===p.id?'page':undefined} className={page===p.id?'selected':''} key={p.id} onClick={()=>nav(p.id)}><p.icon size={18}/> {p.title}</button>)}</nav>
      <div className="nav-end"><span className="course-tag"><span className="flag-uk" aria-hidden="true"/> English</span><button className="avatar" aria-label="Открыть мой паспорт" onClick={()=>nav('passport')}><img src="/mascot.png" alt=""/></button></div>
    </div></header>
    <main className="wrap"><div className="page-heading"><div className="eyebrow"><span className="tiny-line"/> ЯЗЫКОВОЙ КЛУБ <span className="eyebrow-slash">/</span> ENGLISH JOURNEY</div>
      <h1>{title}</h1><p>{sub}</p></div>
      {!data?<section className="paper waiting">{error?<><Compass/><h2>Маршрут пока недоступен</h2><p>{error}</p><button className="btn primary" onClick={boot}><RefreshCw size={16}/> Попробовать снова</button></>:<><LoaderCircle className="spin"/><p>Разворачиваем карту…</p></>}</section>:
        <div className="columns"><div className="maincol">{page==='map'?<><Hero data={data} go={go} busy={busy}/><Roadmap data={data} go={go} busy={busy} notify={setToast}/></>:page==='league'?<League reload={revision}/>:<Passport data={data}/>}</div>
          <Sidebar data={data} openLeague={()=>nav('league')}/></div>}
      <footer><span><Compass size={14}/> {brand} Language Club</span><span>ПО ОДНОМУ УРОКУ В ДЕНЬ</span></footer>
    </main>
    {toast&&<div className="toast" role="status">{toast}<button aria-label="Закрыть сообщение" onClick={()=>setToast('')}>×</button></div>}
    {overlay&&data&&<Modal close={close} label={overlay.type==='lesson'?'Урок':overlay.type==='finish'?'Результат':'Доступ к уроку'}>
      {overlay.type==='lesson'?<Lesson key={overlay.s.id} initial={overlay.s} finish={result=>{setOverlay({type:'finish',result});refresh().catch(e=>setToast(e.message));}}
        onGate={id=>setOverlay({type:'pay',id,kind:'heart'})}/>:overlay.type==='finish'?<Victory result={overlay.result} close={close}/>:
        <Paywall key={`${overlay.id}-${overlay.kind}`} data={data} kind={overlay.kind} backToLevel={async()=>{await refresh();await go(overlay.id);}}/>}
    </Modal>}
  </>;
}
