import {useEffect,useRef,useState} from 'react';
import {ArrowRight,Award,Sparkles,X} from 'lucide-react';
import BadgeArt from './BadgeArt.jsx';
import {useDialogFocus} from './useDialogFocus.js';

const seenKey=(userId)=>`shieldupbuddy.seenBadges.${userId}`;
function readSeen(userId){try{return new Set(JSON.parse(localStorage.getItem(seenKey(userId))??'[]'))}catch{return new Set()}}
function writeSeen(userId,seen){try{localStorage.setItem(seenKey(userId),JSON.stringify([...seen]))}catch{/* display only */}}
const formatDate=(ms)=>ms?new Date(ms).toLocaleDateString('en-MY',{day:'numeric',month:'long',year:'numeric'}):null;

function howToEarn(badge){
 if(badge.criterionType==='all_topics_complete')return 'Complete all seven learning topics.';
 const total=badge.progress?.total??0;
 return total?`Pass ${total===1?'the level':`all ${total} levels`} in this topic (3 of 5 or more on each).`:'Levels for this topic are coming soon.';
}

function BadgeCard({badge,isNew,onOpen}){
 const ref=useRef(null);
 const tilt=(event)=>{
  const card=ref.current;if(!card||!badge.earned)return;
  const box=card.getBoundingClientRect();
  const x=(event.clientX-box.left)/box.width,y=(event.clientY-box.top)/box.height;
  card.style.setProperty('--rx',`${(0.5-y)*12}deg`);card.style.setProperty('--ry',`${(x-0.5)*14}deg`);
  card.style.setProperty('--mx',`${x*100}%`);card.style.setProperty('--my',`${y*100}%`);
 };
 const reset=()=>{const card=ref.current;if(!card)return;card.style.setProperty('--rx','0deg');card.style.setProperty('--ry','0deg')};
 const {done=0,total=0}=badge.progress??{};
 return <button type="button" ref={ref} className={`badge-card ${badge.earned?'is-earned':'is-locked'}`} onPointerMove={tilt} onPointerLeave={reset} onClick={()=>onOpen(badge)}
  aria-haspopup="dialog">
  {isNew&&<span className="badge-new">NEW</span>}
  <span className="badge-card-art"><BadgeArt badgeId={badge.id} earned={badge.earned} size={104}/></span>
  <b className="badge-card-title">{badge.title}</b>
  {badge.earned
   ?<span className="badge-card-meta is-earned">Earned{badge.earnedAt?` · ${formatDate(badge.earnedAt)}`:''}</span>
   :<span className="badge-card-meta">{total?`${done} of ${total} ${badge.progress.unit} ${badge.progress.unit==='levels'?'passed':'completed'}`:'Coming soon'}</span>}
  {!badge.earned&&total>0&&<span className="badge-card-track" aria-hidden="true"><i style={{width:`${Math.round(done/total*100)}%`}}/></span>}
 </button>;
}

function BadgeDialog({badge,onClose,onContinue}){
 const dialogRef=useRef(null);
 // Focus starts on the close button and returns to the badge when the dialog closes.
 useDialogFocus(dialogRef,onClose);
 const {done=0,total=0}=badge.progress??{};
 return <div className="badge-dialog-backdrop" onClick={onClose}>
  <div className={`badge-dialog ${badge.earned?'is-earned':'is-locked'}`} ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="badge-dialog-title" aria-describedby="badge-dialog-text" onClick={event=>event.stopPropagation()}>
   <button type="button" data-autofocus className="badge-dialog-close" onClick={onClose} aria-label="Close"><X size={22}/></button>
   {badge.earned&&<div className="badge-rays" aria-hidden="true"/>}
   <div className="badge-dialog-art"><BadgeArt badgeId={badge.id} earned={badge.earned} size={170}/></div>
   <p className="eyebrow">{badge.earned?'BADGE EARNED':'BADGE LOCKED'}</p>
   <h2 id="badge-dialog-title">{badge.title}</h2>
   <p id="badge-dialog-text">{badge.earned?badge.description:howToEarn(badge)}</p>
   {badge.earned&&badge.earnedAt&&<p className="badge-dialog-date">Earned on {formatDate(badge.earnedAt)}</p>}
   {!badge.earned&&total>0&&<div className="badge-dialog-progress">
    <div className="badge-card-track" role="progressbar" aria-label="Progress toward this badge" aria-valuemin="0" aria-valuemax={total} aria-valuenow={done}><i style={{width:`${Math.round(done/total*100)}%`}}/></div>
    <span>{done} of {total} {badge.progress.unit} done</span>
   </div>}
   {badge.earned
    ?<button type="button" className="btn primary" onClick={onClose}>Wonderful!</button>
    :<button type="button" className="btn primary" onClick={()=>onContinue(badge)}>Work toward this badge <ArrowRight size={18}/></button>}
  </div>
 </div>;
}

export default function BadgesPage({progress,busy,userId,onOpenTopic,onBrowseTopics}){
 const [open,setOpen]=useState(null);
 const [seen,setSeen]=useState(()=>readSeen(userId));
 useEffect(()=>{setSeen(readSeen(userId))},[userId]);
 if(busy)return <><p className="eyebrow">YOUR ACHIEVEMENTS</p><h1>My badges</h1><p className="note" role="status">Loading your badges…</p></>;
 const catalog=progress?.badgeCatalog??[];
 const earned=catalog.filter(badge=>badge.earned).length;
 const openBadge=(badge)=>{
  setOpen(badge);
  if(badge.earned&&!seen.has(badge.id)){const next=new Set(seen).add(badge.id);setSeen(next);writeSeen(userId,next)}
 };
 const continueBadge=(badge)=>{setOpen(null);if(badge.progress?.topicId)onOpenTopic(badge.progress.topicId);else onBrowseTopics()};

 return <div className="badges-page">
  <p className="eyebrow">YOUR ACHIEVEMENTS</p><h1>My badges</h1>
  <section className="badge-summary" aria-label="Badge summary">
   <span className="badge-summary-icon" aria-hidden="true"><Award size={28}/></span>
   <div>
    <p className="badge-summary-count"><strong>{earned}</strong> of {catalog.length} badges earned</p>
    <p>{earned===0?'Finish every level in a topic to earn your first badge.':earned===catalog.length?'You collected every badge. You are a true ShieldUpBuddy Champion!':'Great work! Tap any badge to see how to earn the next one.'}</p>
    <div className="journey-track" role="progressbar" aria-label="Badges earned" aria-valuemin="0" aria-valuemax={catalog.length||1} aria-valuenow={earned}><i style={{width:`${catalog.length?Math.round(earned/catalog.length*100):0}%`}}/></div>
   </div>
  </section>
  {catalog.length===0?<p className="note">Badges are not available yet. Please try again later.</p>:
   <div className="badge-grid">{catalog.map(badge=><BadgeCard key={badge.id} badge={badge} isNew={badge.earned&&!seen.has(badge.id)} onOpen={openBadge}/>)}</div>}
  <p className="badge-hint"><Sparkles size={16} aria-hidden="true"/> Tap or click a badge to see it up close.</p>
  {open&&<BadgeDialog badge={open} onClose={()=>setOpen(null)} onContinue={continueBadge}/>}
 </div>;
}

/** Shown on the results screen when an attempt earns one or more badges. */
export function BadgeCelebration({badgeIds,catalog}){
 const pieces=Array.from({length:22},(_,i)=>i);
 return <section className="badge-celebration" aria-live="polite">
  <div className="confetti" aria-hidden="true">{pieces.map(i=><i key={i} style={{'--i':i,left:`${(i*37)%100}%`,animationDelay:`${(i%7)*.12}s`}}/>)}</div>
  <p className="eyebrow">{badgeIds.length>1?'NEW BADGES UNLOCKED':'NEW BADGE UNLOCKED'}</p>
  <div className="badge-celebration-list">{badgeIds.map(id=>{
   const badge=catalog?.find(item=>item.id===id);
   return <div className="badge-celebration-item" key={id}>
    <div className="badge-pop"><div className="badge-rays" aria-hidden="true"/><BadgeArt badgeId={id} size={150}/></div>
    <h2>{badge?.title??'New badge'}</h2>
    {badge?.description&&<p>{badge.description}</p>}
   </div>;
  })}</div>
 </section>;
}
