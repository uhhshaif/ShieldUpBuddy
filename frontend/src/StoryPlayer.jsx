import {useEffect,useRef,useState} from 'react';
import {AlertTriangle,ArrowRight,BellRing,CheckCircle2,MessageCircle,MessageSquare,PhoneCall,RotateCcw,ShieldCheck,UsersRound,XCircle} from 'lucide-react';

const CHANNELS={
 call:{Icon:PhoneCall,label:'Phone call'},
 sms:{Icon:MessageSquare,label:'SMS message'},
 chat:{Icon:MessageCircle,label:'Chat message'},
 group:{Icon:UsersRound,label:'Group chat'},
 alert:{Icon:BellRing,label:'Account alert'},
};

/**
 * An interactive scam story: messages appear one tap at a time (no timers, so
 * nobody is rushed), the learner chooses what to do at the key moment, then sees
 * what happened, the warning signs and the lesson. Nothing here is scored or saved.
 */
export default function StoryPlayer({story,onClose}){
 const [shown,setShown]=useState(1);
 const [phase,setPhase]=useState('chat');
 const [tried,setTried]=useState([]);
 const nextRef=useRef(null),choiceRef=useRef(null),outcomeRef=useRef(null),endRef=useRef(null),restarted=useRef(false);
 const {Icon,label}=CHANNELS[story.channel]??CHANNELS.chat;
 const total=story.messages.length;
 const options=story.choice.options;
 const solved=tried.some(index=>options[index].safe);
 const latest=tried[tried.length-1];
 const part=phase==='chat'?1:phase==='choice'?2:3;
 const learner=story.person.split(',')[0];

 useEffect(()=>{endRef.current?.scrollIntoView?.({block:'nearest'})},[shown,phase]);
 useEffect(()=>{
  if(phase==='choice')choiceRef.current?.focus();
  else if(phase==='outcome')outcomeRef.current?.focus();
  else if(restarted.current){restarted.current=false;nextRef.current?.focus()}
 },[phase]);

 const choose=index=>{if(!solved&&!tried.includes(index))setTried(list=>[...list,index])};
 const playAgain=()=>{restarted.current=true;setShown(1);setTried([]);setPhase('chat')};

 return <div className="story-player">
  <p className="eyebrow">SCAM STORY · PART {part} OF 3</p>
  <h2 id="reward-dialog-title">{story.name}</h2>
  <p className="story-person">{story.person}</p>

  {phase!=='outcome'&&<div className="story-phone">
   <div className="story-phone-bar"><span className="story-phone-icon" aria-hidden="true"><Icon/></span><span><b>{story.contact}</b><small>{label}</small></span></div>
   <ol className="story-messages" aria-live="polite" aria-label="Messages" tabIndex={0}>
    {story.messages.slice(0,shown).map((message,index)=><li key={index} className={`story-msg from-${message.from}`}>
     {message.from!=='note'&&<span className="sr-only">{message.from==='me'?learner:message.name||story.contact}: </span>}
     {message.name&&<span className="story-msg-name" aria-hidden="true">{message.name}</span>}
     {message.text}
    </li>)}
   </ol>
   <span ref={endRef}/>
  </div>}

  {phase==='chat'&&<div className="story-controls">
   <span className="story-count">Message {shown} of {total}</span>
   <button type="button" ref={nextRef} className={'btn '+(shown<total?'outline':'primary')} data-autofocus onClick={()=>shown<total?setShown(count=>count+1):setPhase('choice')}>
    {shown<total?'Next message':'What would you do?'}<ArrowRight aria-hidden="true"/>
   </button>
  </div>}

  {phase==='choice'&&<div className="story-choice" role="group" aria-labelledby="story-choice-question">
   <h3 id="story-choice-question" tabIndex={-1} ref={choiceRef}>{story.choice.prompt}</h3>
   <ul className="story-options">
    {options.map((option,index)=>{const picked=tried.includes(index);return <li key={index}>
     <button type="button" className={'story-option'+(picked?(option.safe?' is-safe':' is-unsafe'):'')} aria-disabled={solved||picked?'true':undefined} onClick={()=>choose(index)}>
      {picked?(option.safe?<CheckCircle2 aria-hidden="true"/>:<XCircle aria-hidden="true"/>):<span className="story-option-dot" aria-hidden="true"/>}
      <span>{option.text}{picked&&<span className="sr-only">{option.safe?' (safe choice)':' (not safe)'}</span>}</span>
     </button>
     {picked&&<p className={'story-feedback'+(option.safe?' is-safe':'')}>{option.feedback}</p>}
    </li>})}
   </ul>
   <p className="story-choice-status" role="status">{latest===undefined?'':solved?'Good choice! That is the safe thing to do.':'Not quite safe. Have another look and choose again.'}</p>
   {solved&&<div className="story-controls"><button type="button" className="btn primary" onClick={()=>setPhase('outcome')}>See what happened<ArrowRight aria-hidden="true"/></button></div>}
  </div>}

  {phase==='outcome'&&<div className="story-outcome">
   <h3 tabIndex={-1} ref={outcomeRef}><CheckCircle2 aria-hidden="true"/>What happened</h3>
   <p>{story.outcome}</p>
   <h3><AlertTriangle aria-hidden="true"/>Warning signs</h3>
   <ul className="story-signs">{story.signs.map(sign=><li key={sign}>{sign}</li>)}</ul>
   <div className="story-lesson"><ShieldCheck aria-hidden="true"/><div><b>Remember</b><p>{story.lesson}</p></div></div>
   <p className="story-note">A fictional story based on ShieldUpBuddy's safety guidance.</p>
   <div className="reward-dialog-actions">
    <button type="button" className="btn primary" onClick={onClose}>Close story</button>
    <button type="button" className="btn outline" onClick={playAgain}><RotateCcw aria-hidden="true"/>Play again</button>
   </div>
  </div>}
 </div>;
}
