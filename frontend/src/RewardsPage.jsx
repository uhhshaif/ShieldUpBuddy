import {useRef,useState} from 'react';
import {Bird,BookHeart,Cat,Check,Coffee,Coins,Star,Fish,Flower2,Gift,Lock,Palette,Play,Sparkles,Printer,ScrollText,ShieldCheck,Sun,TreePalm,X,UserRound,FlaskConical} from 'lucide-react';
import {AVATARS,CERTIFICATE,DEFAULT_THEME,REWARD_TYPES,STORIES,THEMES,THEME_TIERS,rewardById} from './data/rewardsCatalog.js';
import {BADGE_STYLES} from './BadgeArt.jsx';
import StoryPlayer from './StoryPlayer.jsx';
import {useDialogFocus} from './useDialogFocus.js';

const AVATAR_ICONS={Flower2,Coffee,Cat,TreePalm,Bird,Fish,Sun,ShieldCheck};

/** Round profile picture for an avatar reward (or a plain person icon when none is chosen). */
export function AvatarImage({avatarId,size=48,className=''}){
 const avatar=AVATARS.find(item=>item.id===avatarId);
 const Icon=avatar?AVATAR_ICONS[avatar.icon]:UserRound;
 return <span className={`avatar-image ${className}`} aria-hidden="true" style={{width:size,height:size,color:avatar?.colour??'#44659a',background:avatar?.background??'#eaf0ff'}}><Icon size={Math.round(size*.52)}/></span>;
}

/** A tiny app card in a colour style's colours (themeId null = Classic blue). */
export function ThemeSwatch({themeId,size=72}){
 const theme=THEMES.find(item=>item.id===themeId)??DEFAULT_THEME;
 const [dark,main,soft]=theme.swatch;
 return <span className={'theme-art'+(theme.tier==='premium'?` theme-art--premium ${theme.id}`:'')} aria-hidden="true" style={{width:size,height:size,'--sw-dark':dark,'--sw-main':main,'--sw-soft':soft}}><i className="theme-art-card"><b/><b/><em/></i></span>;
}

function RewardArt({item}){
 if(item.type==='avatar')return <AvatarImage avatarId={item.id} size={72}/>;
 if(item.type==='theme')return <ThemeSwatch themeId={item.id}/>;
 if(item.type==='story'){const style=BADGE_STYLES[`topic-${item.topicId}`];return <span className="story-art" aria-hidden="true" style={{background:`linear-gradient(145deg,${style?.from??'#4f8ff7'},${style?.to??'#1c46b3'})`}}><BookHeart size={34}/></span>}
 return <span className="certificate-art" aria-hidden="true"><ScrollText size={36}/></span>;
}

// Accessible modal dialog: focus moves in, Tab stays inside, Escape closes, focus returns to the opener.
function Dialog({labelledBy,onClose,children,className=''}){
 const ref=useRef(null);
 useDialogFocus(ref,onClose);
 return <div className="reward-dialog-backdrop" onClick={onClose}>
  <div className={`reward-dialog ${className}`} ref={ref} role="dialog" aria-modal="true" aria-labelledby={labelledBy} onClick={event=>event.stopPropagation()}>
   <button type="button" className="reward-dialog-close" onClick={onClose} aria-label="Close"><X size={22}/></button>
   {children}
  </div>
 </div>;
}

function Certificate({name,completedTopics,totalPoints,redeemedOn}){
 return <div className="certificate" id="scam-smart-certificate">
  <ShieldCheck className="certificate-seal" aria-hidden="true"/>
  <p className="certificate-kicker">ShieldUpBuddy</p>
  <h2 id="reward-dialog-title" className="certificate-title">Scam Smart Certificate</h2>
  <p>This certificate is proudly presented to</p>
  <p className="certificate-name">{name||'ShieldUpBuddy learner'}</p>
  <p>for learning how to spot and stop online scams.</p>
  <p className="certificate-stats">{completedTopics} of 7 topics completed · {totalPoints} learning points earned</p>
  <p className="certificate-date">{redeemedOn}</p>
 </div>;
}

// shown: the profile picture and colour style currently on screen ({avatar,theme}).
// onChoose(type,id) switches one on: saved to the account, or only a local preview
// when the Settings prototype option is on (preview). In preview every reward can be
// tried for free in this browser; nothing is redeemed, spent or saved, and the server
// still decides real ownership.
export default function RewardsPage({balance,totalPoints,pointsSpent,owned,shown,busy,name,completedTopics,onRedeem,onChoose,preview=false}){
 const [confirming,setConfirming]=useState(null);
 const [reading,setReading]=useState(null);
 const [showCertificate,setShowCertificate]=useState(false);
 const [status,setStatus]=useState({message:'',error:false});
 const [working,setWorking]=useState(false);
 const ownedSet=new Set(owned);

 const redeem=async item=>{
  setWorking(true);setStatus({message:'',error:false});
  try{
   const result=await onRedeem(item.id);
   setConfirming(null);
   const extra=item.type==='avatar'||item.type==='theme'?' It is now switched on. You can change it any time in Settings.':'';
   setStatus({message:result.alreadyOwned?`You already have ${item.name}.`:`You redeemed ${item.name} for ${item.cost} points.${extra}`,error:false});
   if(item.type==='story')setReading(item);
   if(item.type==='certificate')setShowCertificate(true);
  }catch(error){setStatus({message:error?.message||'We could not redeem this reward. Please try again.',error:true});setConfirming(null)}
  finally{setWorking(false)}
 };
 const use=async(type,rewardId,label)=>{
  setWorking(true);setStatus({message:'',error:false});
  try{await onChoose(type,rewardId);setStatus({message:preview?`${label} is now shown, as a preview on this device.`:`${label} is now switched on.`,error:false})}
  catch(error){setStatus({message:error?.message||'We could not switch this on. Please try again.',error:true})}
  finally{setWorking(false)}
 };
 const verb=preview?'Try':'Use';
 const useButton=(type,rewardId,label)=><button type="button" className="reward-button" disabled={working} onClick={()=>use(type,rewardId,label)} aria-label={`${verb} ${label}`}>{verb}</button>;
 const inUseTag=<span className="reward-in-use"><Check aria-hidden="true"/>In use</span>;

 const card=item=>{
  const has=preview||ownedSet.has(item.id);
  const inUse=(item.type==='avatar'||item.type==='theme')&&shown[item.type]===item.id;
  const short=item.cost-balance;
  let action;
  if(!has)action=short>0
   ?<><button type="button" className="reward-button" disabled aria-describedby={`${item.id}-need`}><Lock aria-hidden="true"/>Redeem</button><span className="reward-need" id={`${item.id}-need`}>You need {short} more points</span></>
   :<button type="button" className="reward-button primary" disabled={working} onClick={()=>setConfirming(item)} aria-label={`Redeem ${item.name} for ${item.cost} points`}><Gift aria-hidden="true"/>Redeem</button>;
  else if(item.type==='story')action=<button type="button" className="reward-button" onClick={()=>setReading(item)} aria-label={`Play story: ${item.name}`}><Play aria-hidden="true"/>Play story</button>;
  else if(item.type==='certificate')action=<button type="button" className="reward-button" onClick={()=>setShowCertificate(true)}><Printer aria-hidden="true"/>View and print</button>;
  else action=inUse?inUseTag:useButton(item.type,item.id,item.name);
  const tag=preview&&!ownedSet.has(item.id)?'Free to try':'Yours';
  return <li key={item.id} className={'reward-card'+(has?' is-owned':'')+(inUse?' is-in-use':'')+(item.tier==='premium'?' is-premium':'')}>
   <RewardArt item={item}/>
   <h3>{item.name}</h3>
   {item.person&&<p className="reward-sub">{item.person}</p>}
   {item.tier==='premium'&&<p className="reward-sub reward-premium"><Sparkles aria-hidden="true"/>{item.badge}</p>}
   <p className="reward-cost">{has?<span className="reward-owned-tag">{tag}</span>:<><Coins aria-hidden="true"/>{item.cost} points</>}</p>
   <div className="reward-action">{action}</div>
  </li>;
 };

 const freeCard=(type,art,label)=>{const inUse=!shown[type];return <li className={'reward-card is-owned'+(inUse?' is-in-use':'')}>
  {art}<h3>{label}</h3><p className="reward-cost"><span className="reward-owned-tag">Free</span></p>
  <div className="reward-action">{inUse?inUseTag:useButton(type,null,label)}</div>
 </li>};
 const defaults={
  avatar:freeCard('avatar',<AvatarImage avatarId={null} size={72}/>,'No picture'),
  theme:freeCard('theme',<ThemeSwatch themeId={null}/>,DEFAULT_THEME.name),
 };
 const groups={avatar:AVATARS,theme:THEMES,story:STORIES,certificate:[CERTIFICATE]};
 const sectionIcons={avatar:UserRound,theme:Palette,story:BookHeart,certificate:ScrollText};

 return <div className="rewards-page">
  <p className="eyebrow">SPEND YOUR POINTS</p><h1>Rewards</h1>
  <p className="lead">Use the points you earn from learning to unlock fun extras. Spending points never changes your learning progress or badges.</p>

  <section className="rewards-balance" aria-label="Your points">
   <span className="rewards-balance-icon" aria-hidden="true"><Star/></span>
   <div>
    <p className="rewards-balance-count">{busy?'…':<><strong>{balance}</strong> points to spend</>}</p>
    <p>You have earned {totalPoints} points from learning{pointsSpent>0?` and spent ${pointsSpent} on rewards`:''}.</p>
   </div>
  </section>

  {preview&&<section className="rewards-preview" aria-labelledby="rewards-preview-title">
   <FlaskConical aria-hidden="true"/>
   <div><h2 id="rewards-preview-title">Prototype preview is on</h2>
   <p>Every reward is unlocked so you can try it for free. Nothing is spent or saved to your account. Turn this off in Settings.</p></div>
  </section>}

  <p className={'reward-status'+(status.error?' is-error':'')} role="status">{status.message}</p>

  {REWARD_TYPES.map(({type,title,blurb})=>{const Icon=sectionIcons[type];return <section className="rewards-section" key={type} aria-labelledby={`rewards-${type}`}>
   <h2 id={`rewards-${type}`}><Icon aria-hidden="true"/>{title}</h2>
   <p className="rewards-blurb">{blurb}</p>
   {type==='theme'?THEME_TIERS.map(({tier,title:tierTitle,blurb:tierBlurb})=><div className="reward-tier" key={tier}>
    <h3 className="reward-tier-title">{tier==='premium'&&<Sparkles aria-hidden="true"/>}{tierTitle} <span>· {THEMES.find(item=>item.tier===tier)?.cost} points each</span></h3>
    <p className="rewards-blurb">{tierBlurb}</p>
    <ul className={`reward-grid reward-grid-theme reward-grid-${tier}`}>{tier==='simple'&&defaults.theme}{THEMES.filter(item=>item.tier===tier).map(card)}</ul>
   </div>)
   :<ul className={`reward-grid reward-grid-${type}`}>{defaults[type]}{groups[type].map(card)}</ul>}
  </section>})}

  {confirming&&<Dialog labelledBy="reward-dialog-title" onClose={()=>!working&&setConfirming(null)} className="is-confirm">
   <RewardArt item={confirming}/>
   <h2 id="reward-dialog-title">Redeem {confirming.name}?</h2>
   <p>This will spend <strong>{confirming.cost} points</strong>. You will have <strong>{balance-confirming.cost} points</strong> left to spend.</p>
   <div className="reward-dialog-actions">
    <button type="button" className="btn primary" data-autofocus disabled={working} onClick={()=>redeem(confirming)}>{working?'Redeeming…':`Yes, spend ${confirming.cost} points`}</button>
    <button type="button" className="btn outline" disabled={working} onClick={()=>setConfirming(null)}>Not now</button>
   </div>
  </Dialog>}

  {reading&&<Dialog labelledBy="reward-dialog-title" onClose={()=>setReading(null)} className="is-story">
   <StoryPlayer story={rewardById.get(reading.id)} onClose={()=>setReading(null)}/>
  </Dialog>}

  {showCertificate&&<Dialog labelledBy="reward-dialog-title" onClose={()=>setShowCertificate(false)} className="is-certificate">
   <Certificate name={name} completedTopics={completedTopics} totalPoints={totalPoints} redeemedOn={new Date().toLocaleDateString('en-MY',{day:'numeric',month:'long',year:'numeric'})}/>
   <div className="reward-dialog-actions">
    <button type="button" className="btn primary" data-autofocus onClick={()=>window.print()}><Printer aria-hidden="true"/>Print certificate</button>
    <button type="button" className="btn outline" onClick={()=>setShowCertificate(false)}>Close</button>
   </div>
  </Dialog>}
 </div>;
}
