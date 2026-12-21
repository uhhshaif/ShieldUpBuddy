import {useEffect,useId,useState} from 'react';
import {Type,Contrast,Smartphone,UserRound,PhoneCall,LogOut,Check,FlaskConical,Sparkles,Gift} from 'lucide-react';
import {AvatarImage,ThemeSwatch} from './RewardsPage.jsx';
import {AVATARS,DEFAULT_THEME,THEMES} from './data/rewardsCatalog.js';

const TEXT_SIZE_CHOICES=[['normal','Normal','Standard size'],['large','Large','A little bigger'],['extra','Extra large','The biggest text']];

// Accessible on/off switch (WAI-ARIA switch pattern).
function Toggle({label,description,checked,onChange}){
 const id=useId();
 return <div className="setting-row">
  <div><span className="setting-label" id={`${id}-label`}>{label}</span><span className="setting-help" id={`${id}-help`}>{description}</span></div>
  <button type="button" role="switch" aria-checked={checked} aria-labelledby={`${id}-label`} aria-describedby={`${id}-help`} className={'switch'+(checked?' is-on':'')} onClick={()=>onChange(!checked)}>
   <span className="switch-thumb" aria-hidden="true"/><span className="switch-text" aria-hidden="true">{checked?'On':'Off'}</span>
  </button>
 </div>;
}

// A set of picture-card radio buttons: one choice per group, applied as soon as it is picked.
function LookChoices({legend,type,options,current,onPick,busy}){
 return <fieldset className="look-choices">
  <legend>{legend}</legend>
  <div className="look-grid">
   {options.map(option=><label key={option.id??'none'} className={'look-option'+(current===option.id?' is-selected':'')}>
    <input type="radio" name={`look-${type}`} checked={current===option.id} disabled={busy} onChange={()=>onPick(option)}/>
    {type==='avatar'?<AvatarImage avatarId={option.id} size={56}/>:<ThemeSwatch themeId={option.id} size={56}/>}
    <span>{option.name}</span>
    {current===option.id&&<Check className="look-check" aria-hidden="true"/>}
   </label>)}
  </div>
 </fieldset>;
}

// available: reward IDs this learner can use (owned ones, or every one in prototype preview).
function CustomiseSection({shown,available,preview,onChoose,onOpenRewards}){
 const [state,setState]=useState({busy:false,message:'',error:false});
 const owned=new Set(available);
 const avatars=[{id:null,name:'No picture'},...AVATARS.filter(item=>owned.has(item.id))];
 const themes=[{...DEFAULT_THEME},...THEMES.filter(item=>owned.has(item.id))];
 const lockedCount=AVATARS.length+THEMES.length-(avatars.length-1)-(themes.length-1);
 const pick=async(type,option)=>{
  setState({busy:true,message:'',error:false});
  try{await onChoose(type,option.id);setState({busy:false,message:preview?`${option.name} is now shown, as a preview on this device.`:`${option.name} is now switched on.`,error:false})}
  catch(error){setState({busy:false,message:error?.message||'We could not change this. Please try again.',error:true})}
 };
 return <section className="panel settings-section" aria-labelledby="settings-customise">
  <h2 id="settings-customise"><Sparkles aria-hidden="true"/>Customise your account</h2>
  <div className="customise-current">
   <AvatarImage avatarId={shown.avatar} size={64}/>
   <p>Choose the picture shown with your name and the colour style for the app.{preview&&' Prototype preview is on, so every choice is unlocked and only shown on this device.'}</p>
  </div>
  <LookChoices legend="Profile picture" type="avatar" options={avatars} current={shown.avatar??null} busy={state.busy} onPick={option=>pick('avatar',option)}/>
  <LookChoices legend="Colour style" type="theme" options={themes} current={shown.theme??null} busy={state.busy} onPick={option=>pick('theme',option)}/>
  <p className={'setting-status'+(state.error?' is-error':'')} role="status">{state.message}</p>
  {lockedCount>0&&<div className="customise-more"><p className="setting-help">Unlock {lockedCount} more {lockedCount===1?'choice':'choices'} with your learning points.</p><button type="button" className="btn outline" onClick={onOpenRewards}><Gift aria-hidden="true"/>Go to Rewards</button></div>}
 </section>;
}

export default function SettingsPage({size,onSize,display,onDisplay,name,email,onSaveName,onLogout,logoutBusy,shown,available,onChoose,onOpenRewards}){
 const [draft,setDraft]=useState(name??'');
 const [nameStatus,setNameStatus]=useState({busy:false,message:'',error:false});
 useEffect(()=>{setDraft(name??'')},[name]);
 const trimmed=draft.trim();
 const nameValid=trimmed.length>=2&&trimmed.length<=60;
 const saveName=async event=>{
  event.preventDefault();
  if(!nameValid){setNameStatus({busy:false,message:'Please use between 2 and 60 characters.',error:true});return}
  setNameStatus({busy:true,message:'',error:false});
  try{await onSaveName(trimmed);setNameStatus({busy:false,message:'Your name has been saved.',error:false})}
  catch{setNameStatus({busy:false,message:'We could not save your name. Please try again.',error:true})}
 };

 return <div className="settings-page">
  <p className="eyebrow">MAKE IT COMFORTABLE</p><h1>Settings</h1>
  <p className="lead">Adjust the app so it is easy to read and use. Changes apply straight away.</p>

  <section className="panel settings-section" aria-labelledby="settings-name">
   <h2 id="settings-name"><UserRound aria-hidden="true"/>Your name</h2>
   <form className="name-form" onSubmit={saveName} noValidate>
    <label className="field-label" htmlFor="settings-name-input">Name shown on your dashboard</label>
    <div className="name-row">
     <input id="settings-name-input" type="text" autoComplete="name" minLength="2" maxLength="60" value={draft} aria-invalid={!nameValid&&draft!==''?true:undefined} aria-describedby="settings-name-status" onChange={event=>{setDraft(event.target.value);setNameStatus({busy:false,message:'',error:false})}}/>
     <button type="submit" className="btn primary" disabled={nameStatus.busy||trimmed===(name??'').trim()}>{nameStatus.busy?'Saving…':'Save name'}</button>
    </div>
    <p id="settings-name-status" className={'setting-status'+(nameStatus.error?' is-error':'')} role="status">{nameStatus.message}</p>
   </form>
   {email&&<p className="setting-help">Signed in as <strong>{email}</strong></p>}
  </section>

  <section className="panel settings-section" aria-labelledby="settings-text">
   <h2 id="settings-text"><Type aria-hidden="true"/>Text size</h2>
   <p className="setting-help" id="settings-text-help">Choose the size that is most comfortable for you to read. You can change it at any time.</p>
   <div className="size-options" role="group" aria-labelledby="settings-text" aria-describedby="settings-text-help">
    {TEXT_SIZE_CHOICES.map(([value,label,hint])=><button type="button" key={value} className={'size-option size-'+value+(size===value?' selected':'')} aria-pressed={size===value} onClick={()=>onSize(value)}>
     <span className="size-tick" aria-hidden="true">{size===value&&<Check/>}</span>
     <span className="size-words"><b>{label}</b><small>{hint}</small></span>
     <span className="size-sample" aria-hidden="true">Aa</span>
    </button>)}
   </div>
   <div className="settings-preview" aria-label="Preview of your text size" role="note">
    <p className="settings-preview-label">Preview</p>
    <p className="settings-preview-title">Never share your TAC or OTP</p>
    <p className="settings-preview-text">Your bank will never ask for these codes. If someone does, hang up and call your bank yourself.</p>
   </div>
  </section>

  <CustomiseSection shown={shown} available={available} preview={display.tryRewards} onChoose={onChoose} onOpenRewards={onOpenRewards}/>

  <section className="panel settings-section" aria-labelledby="settings-display">
   <h2 id="settings-display"><Contrast aria-hidden="true"/>Display</h2>
   <Toggle label="High contrast" description="Darker text and stronger borders, so everything is easier to see." checked={display.contrast} onChange={value=>onDisplay({...display,contrast:value})}/>
   <Toggle label="Reduce movement" description="Turns off animations such as confetti and moving badges." checked={display.reduceMotion} onChange={value=>onDisplay({...display,reduceMotion:value})}/>
   <p className="setting-note"><Smartphone aria-hidden="true"/>Display settings are saved on this device.</p>
  </section>

  <section className="panel settings-section" aria-labelledby="settings-prototype">
   <h2 id="settings-prototype"><FlaskConical aria-hidden="true"/>Prototype preview</h2>
   <Toggle label="Try all rewards for free" description="Unlocks every reward so you can try profile pictures and colour styles, play every story and see the certificate. Nothing is spent or saved to your account." checked={display.tryRewards} onChange={value=>onDisplay({...display,tryRewards:value})}/>
   <p className="setting-note"><Smartphone aria-hidden="true"/>Only on this device. Your points and real rewards stay the same.</p>
  </section>

  <section className="panel settings-section help-section" aria-labelledby="settings-help">
   <h2 id="settings-help"><PhoneCall aria-hidden="true"/>Need help with a scam?</h2>
   <p>If money has been sent to a scammer, act quickly:</p>
   <ol>
    <li>Call the <strong>National Scam Response Centre (NSRC) on 997</strong> straight away.</li>
    <li>Contact your bank through its official app or the number on the back of your card.</li>
    <li>Tell a family member or someone you trust.</li>
   </ol>
   <a className="btn outline help-call" href="tel:997"><PhoneCall aria-hidden="true"/>Call 997</a>
  </section>

  <section className="panel settings-section" aria-labelledby="settings-account">
   <h2 id="settings-account"><LogOut aria-hidden="true"/>Account</h2>
   <p className="setting-help">Your progress and badges are saved to your account, so you can carry on next time.</p>
   <button type="button" className="btn outline" disabled={logoutBusy} onClick={onLogout}>{logoutBusy?'Logging out…':'Log out'}</button>
  </section>
 </div>;
}
