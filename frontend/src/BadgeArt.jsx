import {useId} from 'react';
import {Crown,Heart,KeyRound,LockKeyhole,Mail,PhoneCall,ShieldCheck,ShoppingBag,TrendingUp,UsersRound} from 'lucide-react';

// Custom medal artwork for every badge, drawn in SVG so it stays sharp at any
// text size and needs no image files. Each topic has its own colours and symbol.
export const BADGE_STYLES={
 'topic-phone':{from:'#4f8ff7',to:'#1c46b3',ribbon:'#f5b83d',Icon:PhoneCall},
 'topic-phishing':{from:'#2cc4bd',to:'#0a6d78',ribbon:'#ffcf5a',Icon:Mail},
 'topic-shopping':{from:'#ffa443',to:'#c2560c',ribbon:'#3f7be8',Icon:ShoppingBag},
 'topic-relationship':{from:'#f6739a',to:'#ad2458',ribbon:'#ffd166',Icon:Heart},
 'topic-investment':{from:'#4cc788',to:'#176c41',ribbon:'#f5b83d',Icon:TrendingUp},
 'topic-family':{from:'#a684ff',to:'#5530b0',ribbon:'#4fd1c5',Icon:UsersRound},
 'topic-passwords':{from:'#f26b5b',to:'#9a2419',ribbon:'#ffd166',Icon:KeyRound},
 'all-topics':{from:'#ffe27a',to:'#d08400',ribbon:'#d6334a',Icon:Crown,champion:true},
};
const fallbackStyle={from:'#7d97c4',to:'#34507f',ribbon:'#f5b83d',Icon:ShieldCheck};

const SHIELD='M60 8 L102 23 V60 C102 89 84 109 60 121 C36 109 18 89 18 60 V23 Z';
const INNER='M60 17 L94 29 V60 C94 84 79 101 60 111 C41 101 26 84 26 60 V29 Z';

function Sparkle({x,y,size=7,delay=0}){
 return <path className="badge-sparkle" style={{animationDelay:`${delay}s`}} transform={`translate(${x} ${y})`} fill="#fff"
  d={`M0 ${-size} C${size*.18} ${-size*.18} ${size*.18} ${-size*.18} ${size} 0 C${size*.18} ${size*.18} ${size*.18} ${size*.18} 0 ${size} C${-size*.18} ${size*.18} ${-size*.18} ${size*.18} ${-size} 0 C${-size*.18} ${-size*.18} ${-size*.18} ${-size*.18} 0 ${-size} Z`}/>;
}

// A wreath branch following an arc around the medal; mirrored for the right side.
function Laurel({side}){
 const flip=side==='left'?1:-1;
 const leaves=[0,1,2,3,4,5].map(i=>{
  const angle=118+i*21,rad=angle*Math.PI/180;
  return {x:60+49*Math.cos(rad),y:66+49*Math.sin(rad),angle};
 });
 return <g transform={`translate(60 0) scale(${flip} 1) translate(-60 0)`}>
  <path d={`M${leaves[0].x} ${leaves[0].y} A49 49 0 0 1 ${leaves[5].x} ${leaves[5].y}`} fill="none" stroke="#b07400" strokeWidth="2"/>
  {leaves.map(({x,y,angle},i)=><ellipse key={i} cx={x} cy={y} rx="4" ry="8.5" fill="#f2c94c" stroke="#b07400" strokeWidth=".8" transform={`rotate(${angle+25} ${x} ${y})`}/>)}
 </g>;
}

export default function BadgeArt({badgeId,earned=true,size=120,className=''}){
 const uid=useId().replace(/:/g,'');
 const style=BADGE_STYLES[badgeId]??fallbackStyle;
 const {Icon}=style;
 const g=(name)=>`${name}-${badgeId}-${uid}`;
 return <svg className={`badge-art ${earned?'is-earned':'is-locked'} ${className}`} width={size} height={size*140/120} viewBox="0 0 120 140" role="img" aria-hidden="true" focusable="false">
  <defs>
   <linearGradient id={g('fill')} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={style.from}/><stop offset="1" stopColor={style.to}/></linearGradient>
   <linearGradient id={g('rim')} x1="0" y1="0" x2="0" y2="1"><stop className="badge-rim-1" offset="0" stopColor="#fff6d5"/><stop className="badge-rim-2" offset=".5" stopColor="#f1c24e"/><stop className="badge-rim-3" offset="1" stopColor="#b8810f"/></linearGradient>
   <linearGradient id={g('gloss')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".55"/><stop offset="1" stopColor="#fff" stopOpacity="0"/></linearGradient>
   <filter id={g('shadow')} x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="4" stdDeviation="4" floodColor="#10264a" floodOpacity=".28"/></filter>
  </defs>
  {/* Premium colour style frames: hidden unless the matching style is on (see styles.css). */}
  <g className="badge-frame badge-frame-orchid">{[0,120,240].map(angle=><ellipse key={angle} cx="60" cy="24" rx="24" ry="22" transform={`rotate(${angle} 60 64)`}/>)}</g>
  <g className="badge-frame badge-frame-lotus">{[-96,-64,-32,0,32,64,96].map(angle=><path key={angle} d="M60 64 C46 46 48 20 60 6 C72 20 74 46 60 64 Z" transform={`rotate(${angle} 60 64)`}/>)}</g>
  <g className="badge-frame badge-frame-jasmine">{[0,45,90,135,180,225,270,315].map(angle=><g key={angle} transform={`rotate(${angle} 60 64)`}>{[0,72,144,216,288].map(p=><ellipse key={p} cx="60" cy="10" rx="3.2" ry="5.5" transform={`rotate(${p} 60 16)`}/>)}<circle cx="60" cy="16" r="2.2" className="badge-frame-jasmine-centre"/></g>)}</g>
  <g className="badge-frame badge-frame-petal">{[0,72,144,216,288].map(angle=><ellipse key={angle} cx="60" cy="22" rx="17" ry="20" transform={`rotate(${angle} 60 64)`}/>)}</g>
  {/* ribbon tails */}
  <path d="M38 104 L30 136 L42 129 L50 138 L56 110 Z" fill={style.ribbon}/>
  <path d="M82 104 L90 136 L78 129 L70 138 L64 110 Z" fill={style.ribbon}/>
  <path d="M38 104 L30 136 L42 129 Z" fill="#000" opacity=".12"/>
  <path d="M82 104 L90 136 L78 129 Z" fill="#000" opacity=".12"/>
  {style.champion&&<><Laurel side="left"/><Laurel side="right"/></>}
  {/* medal */}
  <g filter={`url(#${g('shadow')})`}>
   <path d={SHIELD} fill={`url(#${g('rim')})`}/>
   <path d={INNER} fill={`url(#${g('fill')})`}/>
  </g>
  <path d={INNER} fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="1.5" strokeDasharray="2 3"/>
  <path d="M26 29 L60 17 L94 29 V52 C78 46 42 46 26 56 Z" fill={`url(#${g('gloss')})`}/>
  {/* symbol */}
  <circle cx="60" cy="63" r="23" fill="#fff" fillOpacity=".18"/>
  <Icon x="41" y="44" width="38" height="38" color="#fff" strokeWidth={2.2}/>
  {style.champion&&<g fill="#fff" opacity=".9">{[42,60,78].map((x,i)=><path key={x} transform={`translate(${x} ${i===1?95:93}) scale(.5)`} d="M0 -10 L3 -3 L10 -3 L4.5 1.5 L6.5 9 L0 4.5 L-6.5 9 L-4.5 1.5 L-10 -3 L-3 -3 Z"/>)}</g>}
  {earned&&<><Sparkle x={97} y={18} size={7}/><Sparkle x={21} y={40} size={5} delay={.6}/><Sparkle x={100} y={78} size={4.5} delay={1.1}/></>}
  {!earned&&<g transform="translate(86 96)">
   <circle r="15" fill="#fff" stroke="#c6d0de" strokeWidth="2"/>
   <LockKeyhole x="-9" y="-9" width="18" height="18" color="#61738e" strokeWidth={2.4}/>
  </g>}
 </svg>;
}
