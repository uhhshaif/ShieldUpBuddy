import {useState} from 'react';
import {ShieldCheck,Settings,ArrowRight,BookOpen,Trophy,Award,Target,ChevronLeft,CheckCircle2,AlertCircle,LockKeyhole,Eye,EyeOff,PhoneCall,Mail,ShoppingBag,Heart,TrendingUp,UsersRound,KeyRound} from 'lucide-react';
import {useEffect} from 'react';
import {browserLocalPersistence,createUserWithEmailAndPassword,onAuthStateChanged,setPersistence,signInWithEmailAndPassword,signOut} from 'firebase/auth';
import {doc,serverTimestamp,setDoc} from 'firebase/firestore';
import {auth,db} from './firebase.js';
import {topics,phoneCallQuestions} from './data/topics';

const topicIcons={phone:PhoneCall,phishing:Mail,shopping:ShoppingBag,relationship:Heart,investment:TrendingUp,family:UsersRound,passwords:KeyRound};

export default function App(){
 const [page,setPage]=useState('login'),[answer,setAnswer]=useState(null),[questionIndex,setQuestionIndex]=useState(0),[submitted,setSubmitted]=useState(false),[score,setScore]=useState(0),[size,setSize]=useState('normal'),[selected,setSelected]=useState(topics[0]);
 const [authUser,setAuthUser]=useState(null),[authReady,setAuthReady]=useState(false),[authBusy,setAuthBusy]=useState(false);
 const [authMessage,setAuthMessage]=useState(''),[showPassword,setShowPassword]=useState(false);
 useEffect(()=>{
  let active=true,unsubscribe;
  setPersistence(auth,browserLocalPersistence).then(()=>{
   if(!active)return;
   unsubscribe=onAuthStateChanged(auth,user=>{setAuthUser(user);setPage(user?'home':'login');setAuthReady(true)},()=>{setAuthMessage('We could not check your sign-in status. Please refresh the page or try again.');setAuthReady(true)});
  }).catch(()=>{if(active){setAuthMessage('We could not connect to sign-in. Check your connection and try again.');setAuthReady(true)}});
  return()=>{active=false;unsubscribe?.()};
 },[]);
 const resetQuiz=()=>{setQuestionIndex(0);setAnswer(null);setSubmitted(false);setScore(0)};
 const choose=t=>{setSelected(t);resetQuiz();setPage(t.available?'scenario':'planned')};
 const submitAnswer=()=>{if(answer===null||submitted)return;setSubmitted(true);if(answer===phoneCallQuestions[questionIndex].correctIndex)setScore(s=>s+1)};
 const continueQuiz=()=>{if(!submitted)return;if(questionIndex===phoneCallQuestions.length-1){setPage('complete');return}setQuestionIndex(i=>i+1);setAnswer(null);setSubmitted(false)};
 const openAuth=next=>{setAuthMessage('');setShowPassword(false);setPage(next)};
 const friendlyAuthError=error=>{
  switch(error?.code){
   case 'auth/email-already-in-use':return 'An account with this email already exists. Try logging in instead.';
   case 'auth/invalid-email':return 'Enter a valid email address and try again.';
   case 'auth/weak-password':return 'Choose a stronger password with at least 6 characters.';
   case 'auth/invalid-credential':case 'auth/user-not-found':case 'auth/wrong-password':return 'The email address or password is incorrect. Check your details and try again.';
   case 'auth/too-many-requests':return 'There have been too many attempts. Please wait a little while and try again.';
   case 'auth/network-request-failed':return 'We could not connect. Check your internet connection and try again.';
   case 'auth/operation-not-allowed':return 'Email and password sign-in is not enabled for this Firebase project.';
   default:return 'We could not complete that request. Please try again.';
  }
 };
 const handleLogin=async e=>{
  e.preventDefault();if(authBusy)return;
  const form=new FormData(e.currentTarget),email=String(form.get('email')||'').trim(),password=String(form.get('password')||'');
  if(!email||!password){setAuthMessage('Enter your email address and password to continue.');return}
  setAuthBusy(true);setAuthMessage('');
  try{await setPersistence(auth,browserLocalPersistence);await signInWithEmailAndPassword(auth,email,password)}catch(error){setAuthMessage(friendlyAuthError(error))}finally{setAuthBusy(false)}
 };
 const handleRegistration=async e=>{
  e.preventDefault();if(authBusy)return;
  const form=new FormData(e.currentTarget),displayName=String(form.get('displayName')||'').trim(),email=String(form.get('email')||'').trim(),password=String(form.get('password')||''),confirmPassword=String(form.get('confirmPassword')||'');
  if(!displayName||!email||!password||!confirmPassword){setAuthMessage('Complete all fields to create your account.');return}
  if(password!==confirmPassword){setAuthMessage('The passwords do not match. Please check both fields and try again.');return}
  setAuthBusy(true);setAuthMessage('');
  try{
   await setPersistence(auth,browserLocalPersistence);
   const credential=await createUserWithEmailAndPassword(auth,email,password);
   try{await setDoc(doc(db,'users',credential.user.uid),{displayName,textSize:size,totalPoints:0,createdAt:serverTimestamp()})}
   catch{setAuthMessage('Your account was created, but the learning profile could not be saved. You can continue using the app; please check the Firestore security rules.')}
  }catch(error){setAuthMessage(friendlyAuthError(error))}finally{setAuthBusy(false)}
 };
 const handleLogout=async()=>{if(authBusy)return;setAuthBusy(true);setAuthMessage('');try{await signOut(auth)}catch(error){setAuthMessage(friendlyAuthError(error))}finally{setAuthBusy(false)}};
 return <div className={'app size-'+size+((page==='login'||page==='register')?' auth-mode':'')}>
  <header className="topbar"><div className="brand"><span className="brand-icon"><ShieldCheck/></span>ShieldUpBuddy</div>{authUser?<div className="topbar-actions">{page==='home'&&<button className="icon-btn" aria-label="Reading settings" onClick={()=>setPage('settings')}><Settings/></button>}<button className="text-button" disabled={authBusy} onClick={handleLogout}>{authBusy?'Logging out…':'Log out'}</button></div>:<span className="prototype-label">Learning prototype</span>}</header>
  {(page==='login'||page==='register')&&<AuthScreen mode={page} message={authMessage} checking={!authReady} loading={!authReady||authBusy} showPassword={showPassword} setShowPassword={setShowPassword} setPage={openAuth} onLogin={handleLogin} onRegistration={handleRegistration}/>}
  {page!=='login'&&page!=='register'&&<nav className="primary-nav" aria-label="Main navigation">{[['home','Dashboard'],['topics','Learning topics'],['missions','Learning missions'],['progress','My progress'],['badges','My badges'],['settings','Settings']].map(([destination,label])=><button type="button" key={destination} className={page===destination||(destination==='topics'&&['scenario','planned','complete'].includes(page))?'active':''} aria-current={page===destination||(destination==='topics'&&['scenario','planned','complete'].includes(page))?'page':undefined} onClick={()=>{setPage(destination);setAnswer(null)}}>{label}</button>)}</nav>}
  <main className="container">
   {authUser&&authMessage&&<div className="auth-feedback error" role="alert">{authMessage}</div>}
   {page!=='home'&&page!=='login'&&page!=='register'&&<div className="page-back-group"><button className="back" onClick={()=>{setPage('home');setAnswer(null)}}><ChevronLeft size={19}/> Back to dashboard</button>{['scenario','planned','complete'].includes(page)&&<button className="back" onClick={()=>{setPage('topics');setAnswer(null)}}><ChevronLeft size={19}/> Back to learning topics</button>}</div>}
   {page==='home'&&<>
    <section className="welcome"><div><p className="eyebrow">YOUR ONLINE SAFETY COMPANION</p><h1>Welcome to ShieldUpBuddy</h1><p className="lead">Learn to spot scams and protect yourself, one step at a time.</p></div><div className="hero-shield"><ShieldCheck size={76}/><span>&#10003;</span></div></section>
    <section className="journey"><p className="eyebrow light">YOUR LEARNING JOURNEY</p><h2>Stay scam smart</h2><p>Small steps can help you make safer decisions online.</p><div className="progress-label"><span>Illustrative demo progress &middot; not saved</span><b>Example only</b></div><div className="progress"><i/></div><button className="btn white" onClick={()=>setPage('topics')}>Start learning <ArrowRight/></button></section>
    <div className="section-title"><div><p className="eyebrow">YOUR LEARNING SPACE</p><h2>Choose where to begin</h2></div></div>
    <div className="quick-grid">{[['Learning topics',BookOpen,'topics','Browse all 7 safety topics'],['Learning missions',Target,'missions','View the sample mission'],['My progress',Trophy,'progress','See illustrative progress'],['My badges',Award,'badges','View the sample badge']].map(([label,Icon,dest,description])=><button className="quick" key={label} onClick={()=>setPage(dest)}><span><Icon/></span><b>{label}</b><small>{description}</small><ArrowRight className="arr"/></button>)}</div>
    <div className="section-title"><div><p className="eyebrow">START HERE</p><h2>Explore learning topics</h2></div><button className="link" onClick={()=>setPage('topics')}>View all &rarr;</button></div>
    <div className="topic-grid">{topics.slice(0,3).map(t=><Topic key={t.id} t={t} choose={choose}/>)}</div>
   </>}
   {page==='topics'&&<><p className="eyebrow">LEARN AT YOUR OWN PACE</p><h1>Learning topics</h1><p className="lead">Choose a topic to explore. Take your time.</p><div className="topic-grid">{topics.map(t=><Topic key={t.id} t={t} choose={choose}/>)}</div></>}
   {page==='scenario'&&(()=>{const q=phoneCallQuestions[questionIndex];const correct=answer===q.correctIndex;return <><p className="eyebrow">PHONE CALL SCAMS &middot; QUESTION {questionIndex+1} OF {phoneCallQuestions.length}</p><h1>Phone call scams</h1><div className="quiz-progress" role="progressbar" aria-label="Quiz progress" aria-valuemin="0" aria-valuemax={phoneCallQuestions.length} aria-valuenow={questionIndex+1}><div className="quiz-progress-label"><b>Question {questionIndex+1} of {phoneCallQuestions.length}</b><span>{Math.round(((questionIndex+1)/phoneCallQuestions.length)*100)}% complete</span></div><div className="quiz-progress-track"><i style={{width:`${((questionIndex+1)/phoneCallQuestions.length)*100}%`}}/></div></div><section className="scenario"><small>SIMULATED PHONE CALL &middot; EXAMPLE ONLY</small><h2>Unknown caller</h2><p>{q.scenario}</p><div className="note">This is a fictional learning example. Never share real account information.</div></section><h2>{q.prompt}</h2><div className="answers">{q.options.map((option,i)=><button type="button" className={'answer '+(answer===i?'selected':'')+(submitted&&i===q.correctIndex?' answer-correct':'')} key={option} aria-pressed={answer===i} disabled={submitted} onClick={()=>setAnswer(i)}><b>{String.fromCharCode(65+i)}</b>{option}</button>)}</div>{!submitted?<button className="btn primary" disabled={answer===null} onClick={submitAnswer}>Check my answer <ArrowRight/></button>:<><section className={'feedback '+(correct?'correct':'incorrect')} role="status"><span>{correct?<CheckCircle2/>:<AlertCircle/>}</span><p className="eyebrow">{correct?'WELL DONE':'GOOD TRY'}</p><h1>{correct?'Correct answer':'Incorrect answer'}</h1><p>{correct?'You chose a safer action.':"Let's learn from this answer."}</p></section><section className="explanation"><h2>{correct?'Why this is safer':'A safer action'}</h2><p>{q.explanation}</p></section><button className="btn primary" onClick={continueQuiz}>{questionIndex===phoneCallQuestions.length-1?'See my result':'Continue'} <ArrowRight/></button></>}</>})()}
   {page==='complete'&&<><section className="completion"><span className="completion-icon"><CheckCircle2 size={34}/></span><p className="eyebrow">PHONE CALL SCAMS</p><h1>Activity completed</h1><div className="completion-score">{score}<small> / {phoneCallQuestions.length}</small></div><h2>Correct answers: {score}</h2><p>{score===3?'Excellent work! You spotted all three safer actions.':score>0?'Good work! Each answer is a chance to practise safer choices.':'Good try! Practising these steps can help you feel more prepared.'}</p></section><button className="btn primary" onClick={()=>{resetQuiz();setPage('topics')}}>Return to Learning Topics <ArrowRight/></button><button className="btn outline" onClick={()=>{resetQuiz();setPage('scenario')}}>Practise Again <ArrowRight/></button></>}
   {page==='planned'&&<><div className="locked"><LockKeyhole size={40}/></div><p className="eyebrow">PLANNED AP1 ACTIVITY</p><h1>{selected.title}</h1><p className="lead">This topic is part of the seven-topic project scope. A sample activity is planned, but is not available in this prototype yet.</p><p className="note">This is a planned activity. No learning activity is available here yet.</p></>}
   {page==='missions'&&<><p className="eyebrow">PRACTISE AND LEARN</p><h1>Learning missions</h1><section className="panel"><Target/><h2>Pause before you respond</h2><p>Practise checking an unexpected request before taking action.</p><small>Proposed sample mission &middot; 50 points</small></section></>}
   {page==='progress'&&<><p className="eyebrow">YOUR LEARNING JOURNEY</p><h1>My progress</h1><div className="stats"><section className="panel"><b>120</b><span>Sample points</span></section><section className="panel"><b>1 / 7</b><span>Topics shown</span></section></div><p className="note">Illustrative data only. Persistent progress will be implemented later.</p></>}
   {page==='badges'&&<><p className="eyebrow">YOUR ACHIEVEMENTS</p><h1>My badges</h1><section className="panel badge"><Award/><div><h2>First steps</h2><p>Example badge for completing a learning activity.</p></div></section></>}
   {page==='settings'&&<><p className="eyebrow">MAKE IT COMFORTABLE</p><h1>Reading settings</h1><p className="lead">Choose a text size that feels comfortable.</p><div className="answers">{[['normal','Normal'],['large','Large'],['extra','Extra large']].map(([v,l])=><button key={v} className={'answer '+(size===v?'selected':'')} onClick={()=>setSize(v)}>{l}{size===v ? ' ✓' : ''}</button>)}</div><section className="panel preview">Text preview: Learn to stay safe online, one step at a time.</section></>}
  </main><footer>ShieldUpBuddy &middot; AP1 demonstration prototype</footer>
 </div>
}
function Topic({t,choose}){const Icon=topicIcons[t.id]||ShieldCheck;return <button className="topic" onClick={()=>choose(t)}><span className="topic-emoji" aria-hidden="true"><Icon size={25}/></span><span className="topic-body"><b>{t.title}</b><small>{t.description}</small><em>{t.available?'Sample activity available':'Planned activity'}</em></span><ArrowRight className="topic-arrow" aria-hidden="true"/></button>}

function AuthScreen({mode,message,checking,loading,showPassword,setShowPassword,setPage,onLogin,onRegistration}){
 const registering=mode==='register';
 return <main className="auth-shell"><section className="auth-card" aria-labelledby="auth-title">
  <div className="auth-welcome"><div className="auth-shield"><ShieldCheck size={48}/></div><p className="eyebrow light">YOUR ONLINE SAFETY COMPANION</p><h1 id="auth-title">{registering?'Start learning with confidence':'Welcome back'}</h1><p>{registering?'Create an account to begin your learning journey.':'Sign in to continue your cybersecurity learning journey.'}</p><div className="auth-promise"><CheckCircle2 size={20}/><span>Learn at your own pace, one step at a time.</span></div></div>
  <div className="auth-form-wrap"><div className="auth-heading"><span className="eyebrow">{registering?'CREATE AN ACCOUNT':'GOOD TO SEE YOU'}</span><h2>{registering?'Create your account':'Log in'}</h2><p>{registering?'A few details to get started.':'Enter your details below to continue.'}</p></div>
   <p className="demo-notice"><b>Account sign-in</b><br/>Your email and password are processed by Firebase Authentication. Choose a password you do not use for other accounts.</p>
   {checking&&!message&&<p className="note" role="status" aria-live="polite">Checking your sign-in status…</p>}
   <form onSubmit={registering?onRegistration:onLogin}>
    {registering&&<label className="field-label">Your name<input name="displayName" type="text" autoComplete="name" placeholder="For example, Alex" minLength="2" maxLength="60" required disabled={loading}/></label>}
    <label className="field-label">Email address<input name="email" type="email" autoComplete="email" placeholder="you@example.com" required disabled={loading}/></label>
    <label className="field-label">Password<span className="password-input"><input name="password" type={showPassword?'text':'password'} autoComplete={registering?'new-password':'current-password'} placeholder={registering?'At least 8 characters':'Enter your password'} minLength={registering?8:undefined} required disabled={loading}/><button type="button" className="show-password" aria-label={showPassword?'Hide password':'Show password'} disabled={loading} onClick={()=>setShowPassword(!showPassword)}>{showPassword?<EyeOff size={21}/>:<Eye size={21}/>}</button></span></label>
    {registering&&<label className="field-label">Confirm password<span className="password-input"><input name="confirmPassword" type={showPassword?'text':'password'} autoComplete="new-password" placeholder="Enter the same password again" minLength="8" required disabled={loading}/></span></label>}
    {message&&<div className="auth-feedback error" role="alert" aria-live="polite">{message}</div>}
    <button className="btn primary auth-submit" type="submit" disabled={loading}>{loading?(registering?'Creating account…':'Logging in…'):(registering?'Create account':'Log in')} {!loading&&<ArrowRight size={19}/>}</button>
   </form>
   <p className="auth-switch">{registering?'Already have an account?':'New to ShieldUpBuddy?'} <button type="button" disabled={loading} onClick={()=>setPage(registering?'login':'register')}>{registering?'Log in':'Create an account'}</button></p>
  </div>
 </section></main>
}

