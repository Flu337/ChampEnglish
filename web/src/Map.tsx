import { useEffect, useState } from 'react';
import { ArrowRight, BookOpen, Check, ChevronDown, Compass, Flag, Footprints, Heart, LockKeyhole, MountainSnow, Sparkles, Star, Trophy, Zap, Flame, Route } from 'lucide-react';
import { brand, type Dashboard, type MapLevel, type MapUnit, type Profile } from '../../shared/course';
import { Landscape, Mascot, Pines } from './Art';

export function Hero({data,go,busy}:{data:Dashboard;go:(id:number)=>void;busy:boolean}){
  const {user:u,recommendedId:id}=data;
  const current=data.units.flatMap(x=>x.levels).find(l=>l.id===id),intro=u.diagnosticCompleted<3;
  return <section className="hero">
    <Landscape/><div className="hero-coach"><Mascot/></div><span className="hero-sticker" aria-hidden="true">✦ LET’S GO!</span>
    <div className="hero-copy"><span className="tag hero-tag"><Compass size={14}/> {intro?'СТАРТОВАЯ ЭКСПЕДИЦИЯ':'ЭКСПЕДИЦИЯ ПРОДОЛЖАЕТСЯ'}</span>
      <h2>{intro?<>Найдём твою<br/>точку старта!</>:current?<>Время нового<br/>открытия!</>:<>Маршрут<br/>пройден!</>}</h2>
      <p>{intro?'Пройди три коротких урока, чтобы узнать свой уровень английского.':current?`Следующая остановка — «${current.title}».`:'Все отметки уже в твоём паспорте.'}</p>
      {current&&<button className="btn primary" disabled={busy} onClick={()=>go(current.id)}>{current.status==='active'?'Продолжить урок':intro&&u.diagnosticCompleted===0?'Начать диагностику':'Начать урок'} <ArrowRight size={18}/></button>}
    </div>
  </section>;
}
export function Stats({u}:{u:Profile}){
  return <div className="stats-grid">
    <div><span className="stat-icon orange"><Flame fill="currentColor"/></span><b>{u.streak}</b><small>Серия, дни</small></div>
    <div><span className="stat-icon yellow"><Zap fill="currentColor"/></span><b>{u.xp}</b><small>Опыт, XP</small></div>
    <div><span className="stat-icon coral"><Heart fill="currentColor"/></span><b>{u.isPro?'∞':u.hearts}</b><small>Сердца</small></div>
  </div>;
}
export function Sidebar({data,openLeague}:{data:Dashboard;openLeague:()=>void}){
  const {user:u}=data,done=data.units.flatMap(x=>x.levels).filter(l=>l.status==='done').length;
  return <aside className="side">
    <section className="paper stats-card"><div className="eyebrow"><span className="live-dot"/> ЛИЧНЫЙ ДНЕВНИК</div><h2>Мой прогресс</h2>
      <Stats u={u}/><div className="progress-label"><span>{u.diagnosticCompleted<3?'Вводные уроки':'Весь маршрут'}</span><b>{u.diagnosticCompleted<3?`${u.diagnosticCompleted} / 3`:`${done} / 33`}</b></div>
      <div className="meter"><i style={{width:`${u.diagnosticCompleted<3?100*u.diagnosticCompleted/3:100*done/33}%`}}/></div>
    </section>
    <section className="coach-note"><span className="tape"/><div className="eyebrow"><Sparkles size={15}/> ПОЛЕВЫЕ ЗАМЕТКИ</div><h2>Совет тренера</h2>
      <p>{u.diagnosticCompleted<3?'Не бойся ошибок! В первых трёх уроках сердца не тратятся. Просто отвечай как умеешь.':'Попробуй произнести готовое предложение вслух. Так новую фразу будет проще вспомнить в разговоре.'}</p>
      <div className="signature"><span className="avatar coach-avatar"><img src="/mascot.png" alt=""/></span><span><b>Тренер {brand}</b><small>Твой напарник</small></span><Footprints className="note-print"/></div>
    </section>
    <button className="league-link paper" onClick={openLeague}><span className="square lavender"><Trophy/></span><span><b>Лига недели</b><small>Таблица лидеров</small></span><ArrowRight size={18}/></button>
  </aside>;
}
const locs=[42,55,43,54,40,50];
function Trail({unit,go,busy,notify}:{unit:MapUnit;go:(id:number)=>void;busy:boolean;notify:(msg:string)=>void}){
  const levels=unit.levels,h=levels.length*99+42;
  const pts=levels.map((_,i)=>({x:locs[i]*6,y:44+i*99}));
  const path=pts.map((p,i)=>i===0?`M${p.x} ${p.y}`:`C${pts[i-1].x} ${p.y-46},${p.x} ${p.y-58},${p.x} ${p.y}`).join(' ');
  function choose(l:MapLevel){
    if(l.status==='done'){notify(`Урок пройден · точность ${l.score}% · +${l.xpReward} XP`);return;}
    if(l.status==='locked'){notify('Пройди предыдущие остановки, чтобы открыть этот урок.');return;}
    go(l.id);
  }
  return <div className="trail" style={{height:h}}>
    <svg viewBox={`0 0 600 ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={path} stroke="#e2e6d9" strokeWidth="10" fill="none" strokeLinecap="round"/>
      <path d={path} stroke="#fff" strokeWidth="2" strokeDasharray="4 8" fill="none"/>
      <Pines x={70} y={116} scale={.72}/><Pines x={495} y={220} scale={.58}/>
      {levels.length>3&&<Pines x={95} y={450} scale={.75}/>}
      <g fill="none" stroke="#b6ccb9" strokeWidth="2" opacity=".8"><path d="m440 79 8-13 7 10 7-12 11 17h-34z"/><path d="m116 256 4-5 4 5m-2-7 3-4 3 4"/></g>
    </svg>
    {levels.map((l,i)=>{const Icon=l.status==='done'?Check:l.status==='locked'?LockKeyhole:i===levels.length-1?Flag:i===0?Star:BookOpen;
      return <div key={l.id} className={`stop ${l.status} ${i%2?'label-left':''}`} style={{left:`${locs[i]}%`,top:pts[i].y}}>
        <button disabled={busy} className="node" onClick={()=>choose(l)} aria-label={`${i+1}. ${l.title} — ${{done:'пройден',open:'доступен',active:'начат',locked:'закрыт'}[l.status]}`}>
          <Icon size={25} fill={Icon===Star?'currentColor':'none'} strokeWidth={2.7}/></button>
        <div className="node-label"><span>{l.status==='done'?'ПРОЙДЕНО':l.status==='active'?'В ПРОЦЕССЕ':i===levels.length-1?'ЧЕКПОИНТ':`УРОК ${String(i+1).padStart(2,'0')}`}</span><b>{l.title}</b><small>{l.count} заданий · {l.xpReward} XP</small></div>
      </div>;})}
  </div>;
}
export function Roadmap({data,go,busy,notify}:{data:Dashboard;go:(id:number)=>void;busy:boolean;notify:(m:string)=>void}){
  const suggested=data.units.find(x=>x.levels.some(l=>l.id===data.recommendedId))?.id??0;
  const [selected,setSelected]=useState(suggested);
  useEffect(()=>setSelected(suggested),[suggested]);
  const unit=data.units.find(x=>x.id===selected)!;
  return <section className="road">
    <div className="section-title"><h2><Route/> Карта уроков</h2><label className="unit-select"><select value={selected} aria-label="Выбрать модуль" onChange={e=>setSelected(+e.target.value)}>
      {data.units.map(x=><option key={x.id} value={x.id}>{x.id===0?'Вводный модуль':`Модуль ${x.id} · ${x.requiredLevel}`}</option>)}</select><ChevronDown size={14}/></label></div>
    <div className="paper trail-card"><div className="trail-head"><span className="square mint"><MountainSnow/></span><div><div className="eyebrow">{unit.id===0?'ДИАГНОСТИКА':`МОДУЛЬ 0${unit.id} · ${unit.requiredLevel}`}</div><h3>{unit.title}</h3></div><span className="fraction"><Flag size={13}/>{unit.levels.filter(l=>l.status==='done').length} / {unit.levels.length}</span></div>
      <Trail unit={unit} go={go} busy={busy} notify={notify}/>
    </div>
  </section>;
}
