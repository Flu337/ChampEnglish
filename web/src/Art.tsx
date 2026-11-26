import { useState, useId } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { PawPrint } from 'lucide-react';
type Mood='happy'|'cheering'|'thinking'|'sad';
export const quotes:Record<Mood,string>={happy:'Любое путешествие начинается с первого шага.',cheering:'Отличная работа! Продолжаем маршрут.',thinking:'Присмотрись к контексту. В нём есть подсказка!',sad:'Ошибки тоже помогают учиться.'};

// Outline of the coach on the supplied square illustration (512 × 512 coordinates).
const outline='M143 449 Q137 411 153 355 Q123 346 102 319 L83 297 Q70 283 76 270 L79 265 Q77 248 91 243 Q103 237 111 243 Q124 237 132 246 L141 261 L149 271 L135 252 Q130 246 136 239 L140 235 Q124 229 131 219 Q145 207 150 187 Q142 146 150 116 Q154 94 169 92 Q190 91 214 111 Q223 107 235 106 Q244 90 269 87 Q275 73 286 83 L290 90 Q308 96 314 119 Q340 101 359 101 Q376 100 382 121 Q390 161 378 203 Q382 222 395 234 Q398 239 386 252 Q395 261 383 270 Q363 291 345 302 Q376 317 390 350 Q407 328 428 341 Q449 355 436 382 Q416 422 364 440 L361 452 Q259 501 143 449Z';
export function Mascot({mood='happy',className=''}:{mood?:Mood;className?:string}){
  const [broken,setBroken]=useState(false),id='cut'+useId().replace(/:/g,''),reduce=useReducedMotion();
  const motionProps=reduce?{}:mood==='cheering'?{rotate:[-3,4,-3],y:[0,-6,0]}:
    mood==='thinking'?{rotate:[0,-4,0]}:mood==='sad'?{y:[0,3,0]}:{y:[0,-4,0],rotate:[0,1,0]};
  return <motion.div className={`mascot ${className}`} animate={motionProps} transition={{duration:3.6,repeat:Infinity,ease:'easeInOut'}} title={quotes[mood]}>
    <svg width="0" height="0" aria-hidden="true"><defs><clipPath id={id} clipPathUnits="objectBoundingBox"><path transform="scale(.001953125)" d={outline}/></clipPath></defs></svg>
    {broken?<span className="art-fallback"><PawPrint/></span>:<img src="/mascot.png" alt="Тренер Энги — рыжая панда в кепке" onError={()=>setBroken(true)} style={{clipPath:`url(#${id})`}}/>}
  </motion.div>;
}
export function Landscape(){
  return <svg className="landscape" viewBox="0 0 820 280" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
    <defs><pattern id="heroGrid" width="30" height="30" patternUnits="userSpaceOnUse"><path d="M30 0H0V30" fill="none" stroke="#88c9a9" strokeWidth=".65" opacity=".32"/></pattern></defs>
    <path fill="url(#heroGrid)" d="M0 0h820v280H0z"/>
    <circle cx="687" cy="94" r="59" fill="#ffe29a"/><circle cx="687" cy="94" r="70" fill="none" stroke="#fff3be" strokeDasharray="4 6" strokeWidth="2"/>
    <g fill="#fff" opacity=".85"><path d="M469 63a12 12 0 0 1 17-10 16 16 0 0 1 30 3 9 9 0 0 1 12 8h-59z"/><path d="M726 52a10 10 0 0 1 15-9 14 14 0 0 1 26 6 9 9 0 0 1 12 6h-53z"/></g>
    <path d="M330 280 478 184l39 27 92-99 62 75 60-53 89 54v92z" fill="#a8d9bc"/>
    <path d="m569 155 40-43 37 44-22-12-15 12-13-14z" fill="#eef8df"/>
    <path d="M287 280q78-64 173-31t198-27q87-50 162-23v81z" fill="#83c9a0"/>
    <path d="M429 280q106-33 207-15t184-38v53z" fill="#61ae86"/>
    <path d="M336 257q80-54 135-27t89-17q19-28-8-29t-9 22q16 13 45-9" stroke="#5ba68b" strokeWidth="2" strokeDasharray="5 6" fill="none" strokeLinecap="round"/>
    <g fill="#489778"><path d="m788 220 8-17h-4l8-16 8 16h-4l8 17h-9v8h-6v-8z"/><path d="m764 230 6-12h-3l6-13 7 13h-3l6 12h-7v6h-5v-6z"/></g>
    <g fill="#fff4a6"><path d="m571 63 2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/><path d="m777 112 2 7 7 2-7 2-2 7-2-7-7-2 7-2z"/></g>
  </svg>;
}
export function Pines({x,y,scale=1}:{x:number;y:number;scale?:number}){
  return <g transform={`translate(${x} ${y}) scale(${scale})`}><ellipse cx="13" cy="31" rx="26" ry="5" fill="#dce9d8"/>
    <g stroke="#6d9b86" strokeWidth="2" strokeLinejoin="round"><path d="M0 29V8m21 21V-2" fill="none"/>
    <path d="m-10 19 7-12h-4L0-6 7 7H4l7 12z" fill="#b4d3b6"/><path d="m8 17 9-15h-5l9-17L31 2h-5l9 15z" fill="#88b79c"/></g></g>;
}
