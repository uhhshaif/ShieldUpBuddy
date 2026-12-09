import {useState} from 'react';
import {ShieldCheck,Settings,ArrowRight,BookOpen,Trophy,Award,Target,ChevronLeft,CheckCircle2,AlertCircle,LockKeyhole,Eye,EyeOff,PhoneCall,Mail,ShoppingBag,Heart,TrendingUp,UsersRound,KeyRound} from 'lucide-react';
import {useEffect} from 'react';
import {browserLocalPersistence,createUserWithEmailAndPassword,onAuthStateChanged,setPersistence,signInWithEmailAndPassword,signOut} from 'firebase/auth';
import {doc,serverTimestamp,setDoc} from 'firebase/firestore';
import {auth,db} from './firebase.js';
import {checkActivityAnswer,loadActivityQuestions,loadLearningProgress,loadTopics,submitActivityAttempt} from './data/learning.js';

const topicIcons={phone:PhoneCall,phishing:Mail,shopping:ShoppingBag,relationship:Heart,investment:TrendingUp,family:UsersRound,passwords:KeyRound};

export default function App(){
 const [page,setPage]=useState('login'),[answer,setAnswer]=useState(null),[questionIndex,setQuestionIndex]=useState(0),[submitted,setSubmitted]=useState(false),[size,setSize]=useState('normal'),[selected,setSelected]=useState(null);
 const [authUser,setAuthUser]=useState(null),[authReady,setAuthReady]=useState(false),[authBusy,setAuthBusy]=useState(false);
 const [authMessage,setAuthMessage]=useState(''),[showPassword,setShowPassword]=useState(false);
 const [topics,setTopics]=useState([]),[contentBusy,setContentBusy]=useState(false),[contentMessage,setContentMessage]=useState('');
 const [activityBusy,setActivityBusy]=useState(false),[answerBusy,setAnswerBusy]=useState(false),[submitBusy,setSubmitBusy]=useState(false),[quizMessage,setQuizMessage]=useState('');
 const [answerResults,setAnswerResults]=useState([]),[answerFeedback,setAnswerFeedback]=useState(null),[attemptResult,setAttemptResult]=useState(null);
 const [learningProgress,setLearningProgress]=useState(null),[progressBusy,setProgressBusy]=useState(false);
 const currentActivity=selected?.activities?.[0],questions=currentActivity?.questions??[],currentQuestion=questions[questionIndex];
 useEffect(()=>{
  let active=true,unsubscribe;
  setPersistence(auth,browserLocalPersistence).then(()=>{
   if(!active)return;
   unsubscribe=onAuthStateChanged(auth,user=>{setAuthUser(user);setPage(user?'home':'login');setAuthReady(true)},()=>{setAuthMessage('We could not check your sign-in status. Please refresh the page or try again.');setAuthReady(true)});
  }).catch(()=>{if(active){setAuthMessage('We could not connect to sign-in. Check your connection and try again.');setAuthReady(true)}});
  return()=>{active=false;unsubscribe?.()};
 },[]);
 useEffect(()=>{
  if(!authUser){setTopics([]);setLearningProgress(null);return}
  let active=true;setContentBusy(true);setContentMessage('');
  loadTopics().then(loaded=>{if(active)setTopics(loaded)}).catch(()=>{if(active)setContentMessage('We could not load learning topics. Please check your connection and try again.')}).finally(()=>{if(active)setContentBusy(false)});
  return()=>{active=false};
 },[authUser]);
 useEffect(()=>{
  if(!authUser)return;
  let active=true;setProgressBusy(true);
  loadLearningProgress(authUser.uid,topics).then(data=>{if(active)setLearningProgress(data)}).catch(()=>{if(active)setContentMessage('We could not load your saved progress. Please try again later.')}).finally(()=>{if(active)setProgressBusy(false)});
  return()=>{active=false};
 },[authUser,topics]);
 const resetQuiz=()=>{setQuestionIndex(0);setAnswer(null);setSubmitted(false);setAnswerResults([]);setAnswerFeedback(null);setAttemptResult(null);setQuizMessage('')};
 const choose=async topic=>{
  resetQuiz();setSelected({...topic,activities:[]});setPage('learning');setContentMessage('');
  const activity=topic.activities?.[0];
  if(!activity)return;
  setActivityBusy(true);
  try{
   const loadedQuestions=await loadActivityQuestions(activity.id,activity.questionIds);
   if(!loadedQuestions.length)throw new Error('No published questions were found.');
   setSelected(current=>current?.id===topic.id?{...topic,activities:[{...activity,questions:loadedQuestions}]}:current);
  }catch{setContentMessage('We could not load this activity. Please return to topics and try again.')}finally{setActivityBusy(false)}
 };
 const submitAnswer=async()=>{
  if(answer===null||submitted||answerBusy||!currentQuestion||!currentActivity)return;
  setAnswerBusy(true);setQuizMessage('');
  try{
   const feedback=await checkActivityAnswer({activityId:currentActivity.id,questionId:currentQuestion.id,selectedOptionId:answer});
   setAnswerFeedback(feedback);
   setAnswerResults(existing=>[...existing.filter(item=>item.questionId!==currentQuestion.id),{questionId:currentQuestion.id,selectedOptionId:answer}]);
   setSubmitted(true);
  }catch(error){setQuizMessage(error?.message||'We could not check this answer. Please try again.')}finally{setAnswerBusy(false)}
 };
 const continueQuiz=async()=>{
  if(!submitted||submitBusy)return;
  if(questionIndex===questions.length-1){
   if(answerResults.length!==questions.length){setQuizMessage('Please check each answer before finishing.');return}
   setSubmitBusy(true);setQuizMessage('');
   try{
    const result=await submitActivityAttempt({activityId:currentActivity.id,attemptId:crypto.randomUUID(),answers:answerResults});
    setAttemptResult(result);setPage('complete');
    try{const refreshed=await loadLearningProgress(authUser.uid,topics);setLearningProgress(refreshed)}
    catch{setContentMessage('Your activity was saved, but the dashboard could not refresh your progress yet.')}
   }catch(error){setQuizMessage(error?.message||'We could not save this attempt. Your answers are still here; please try again.')}finally{setSubmitBusy(false)}
   return;
  }
  setQuestionIndex(i=>i+1);setAnswer(null);setAnswerFeedback(null);setSubmitted(false);setQuizMessage('');
 };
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
  {page!=='login'&&page!=='register'&&<nav className="primary-nav" aria-label="Main navigation">{[['home','Dashboard'],['topics','Learning topics'],['missions','Learning missions'],['progress','My progress'],['badges','My badges'],['settings','Settings']].map(([destination,label])=><button type="button" key={destination} className={page===destination||(destination==='topics'&&['learning','scenario','planned','complete'].includes(page))?'active':''} aria-current={page===destination||(destination==='topics'&&['learning','scenario','planned','complete'].includes(page))?'page':undefined} onClick={()=>{setPage(destination);setAnswer(null)}}>{label}</button>)}</nav>}
  <main className="container">
   {authUser&&authMessage&&<div className="auth-feedback error" role="alert">{authMessage}</div>}
   {authUser&&contentMessage&&<div className="auth-feedback error" role="alert">{contentMessage}</div>}
   {page!=='home'&&page!=='login'&&page!=='register'&&<div className="page-back-group"><button className="back" onClick={()=>{setPage('home');setAnswer(null)}}><ChevronLeft size={19}/> Back to dashboard</button>{['learning','scenario','planned','complete'].includes(page)&&<button className="back" onClick={()=>{setPage('topics');setAnswer(null)}}><ChevronLeft size={19}/> Back to learning topics</button>}</div>}
   {page==='home'&&<>
    <section className="welcome"><div><p className="eyebrow">YOUR ONLINE SAFETY COMPANION</p><h1>Welcome to ShieldUpBuddy</h1><p className="lead">Learn to spot scams and protect yourself, one step at a time.</p></div><div className="hero-shield"><ShieldCheck size={76}/><span>&#10003;</span></div></section>
    <section className="journey"><p className="eyebrow light">YOUR LEARNING JOURNEY</p><h2>Stay scam smart</h2><p>Small steps can help you make safer decisions online.</p><div className="progress-label"><span>{learningProgress?.totalPoints??0} points earned</span><b>{learningProgress?.completedTopics??0} of {topics.length||7} topics</b></div><div className="progress"><i style={{width:`${Math.min(100,((learningProgress?.completedTopics??0)/(topics.length||7))*100)}%`}}/></div><button className="btn white" onClick={()=>setPage('topics')}>Start learning <ArrowRight/></button></section>
    <div className="section-title"><div><p className="eyebrow">YOUR LEARNING SPACE</p><h2>Choose where to begin</h2></div></div>
    <div className="quick-grid">{[['Learning topics',BookOpen,'topics','Browse all 7 safety topics'],['Learning missions',Target,'missions','View the sample mission'],['My progress',Trophy,'progress','View your saved learning progress'],['My badges',Award,'badges','View badges you have earned']].map(([label,Icon,dest,description])=><button className="quick" key={label} onClick={()=>setPage(dest)}><span><Icon/></span><b>{label}</b><small>{description}</small><ArrowRight className="arr"/></button>)}</div>
    <div className="section-title"><div><p className="eyebrow">START HERE</p><h2>Explore learning topics</h2></div><button className="link" onClick={()=>setPage('topics')}>View all &rarr;</button></div>
    {contentBusy?<p className="note" role="status">Loading your learning topics…</p>:topics.length===0?<p className="note">Learning topics are not available yet. Please try again later.</p>:<div className="topic-grid">{topics.slice(0,3).map(t=><Topic key={t.id} t={t} choose={choose}/>)}</div>}
   </>}
   {page==='topics'&&<><p className="eyebrow">LEARN AT YOUR OWN PACE</p><h1>Learning topics</h1><p className="lead">Choose a topic to explore. Take your time.</p>{contentBusy?<p className="note" role="status">Loading your learning topics…</p>:topics.length===0?<p className="note">Learning topics are not available yet. Please try again later.</p>:<div className="topic-grid">{topics.map(t=><Topic key={t.id} t={t} choose={choose}/>)}</div>}</>}
   {page==='learning'&&selected&&<><p className="eyebrow">LEARN AT YOUR OWN PACE</p><h1>{selected.title}</h1><p className="lead">{selected.description}</p><section className="panel learning-section"><h2>What you will learn</h2><ul>{(selected.learningObjectives??[]).map(objective=><li key={objective}>{objective}</li>)}</ul></section><section className="panel learning-section"><h2>Learning guide</h2>{(selected.educationalContent??[]).map(section=><div className="learning-content" key={section.heading}><h3>{section.heading}</h3><p>{section.text}</p></div>)}</section><section className="panel learning-section"><h2>Remember these key points</h2><ul>{(selected.keyTakeaways??[]).map(item=><li key={item}>{item}</li>)}</ul></section>{activityBusy?<p className="note" role="status">Loading approved activity…</p>:currentActivity&&questions.length>0?<button className="btn primary" onClick={()=>{resetQuiz();setPage('scenario')}}>Start learning activity <ArrowRight/></button>:<p className="note" role="status">The learning guide is available. Its activity is waiting for content review and approval.</p>}</>}
   {page==='scenario'&&currentQuestion&&currentActivity&&<>
    <p className="eyebrow">{currentActivity.title.toUpperCase()} &middot; QUESTION {questionIndex+1} OF {questions.length}</p><h1>{selected.title}</h1>
    <div className="quiz-progress" role="progressbar" aria-label="Quiz progress" aria-valuemin="0" aria-valuemax={questions.length} aria-valuenow={questionIndex+1}><div className="quiz-progress-label"><b>Question {questionIndex+1} of {questions.length}</b><span>{Math.round(((questionIndex+1)/questions.length)*100)}% complete</span></div><div className="quiz-progress-track"><i style={{width:`${((questionIndex+1)/questions.length)*100}%`}}/></div></div>
    <section className="scenario"><small>SIMULATED SCENARIO &middot; FICTIONAL EXAMPLE</small><h2>Practice scenario</h2><p>{currentQuestion.scenario||currentActivity.scenario}</p><div className="note">This is a fictional learning example. Never share real passwords, one-time codes or financial information.</div></section>
    <h2>{currentQuestion.prompt}</h2><div className="answers">{currentQuestion.options.map((option,index)=><button type="button" className={'answer '+(answer===option.id?'selected':'')} key={option.id} aria-pressed={answer===option.id} disabled={submitted||answerBusy} onClick={()=>setAnswer(option.id)}><b>{String.fromCharCode(65+index)}</b>{option.text}</button>)}</div>
    {quizMessage&&<div className="auth-feedback error" role="alert">{quizMessage}</div>}
    {!submitted?<button className="btn primary" disabled={answer===null||answerBusy} onClick={submitAnswer}>{answerBusy?'Checking…':'Check my answer'} {!answerBusy&&<ArrowRight/>}</button>:<>
     <section className={'feedback '+(answerFeedback?.isCorrect?'correct':'incorrect')} role="status"><span>{answerFeedback?.isCorrect?<CheckCircle2/>:<AlertCircle/>}</span><p className="eyebrow">{answerFeedback?.isCorrect?'WELL DONE':'GOOD TRY'}</p><h1>{answerFeedback?.isCorrect?'Correct answer':'Incorrect answer'}</h1><p>{answerFeedback?.isCorrect?'You chose a safer action.':"Let's learn from this answer."}</p></section>
     <section className="explanation"><h2>{answerFeedback?.isCorrect?'Why this is safer':'A safer action'}</h2><p>{answerFeedback?.explanation||currentQuestion.explanation}</p></section>
     <button className="btn primary" disabled={submitBusy} onClick={continueQuiz}>{submitBusy?'Saving your result…':questionIndex===questions.length-1?'See my result':'Continue'} {!submitBusy&&<ArrowRight/>}</button>
    </>}
   </>}
   {page==='complete'&&attemptResult&&<><section className="completion"><span className="completion-icon"><CheckCircle2 size={34}/></span><p className="eyebrow">{selected.title.toUpperCase()}</p><h1>Activity completed</h1><div className="completion-score">{attemptResult.score}<small> / {attemptResult.totalQuestions}</small></div><h2>Correct answers: {attemptResult.score}</h2><p>{attemptResult.score===attemptResult.totalQuestions?'Excellent work! You answered every question correctly.':attemptResult.score>0?'Good work! Each answer is a chance to practise safer choices.':'Good try! Practising these steps can help you feel more prepared.'}</p></section><section className="panel"><h2>Points earned: {attemptResult.pointsAwarded}</h2><p>Your total points: {attemptResult.totalPoints}</p>{attemptResult.replayed&&<p>This attempt was already recorded; no points were added again.</p>}{attemptResult.newBadgeIds?.length>0&&<p>New badge earned: {attemptResult.newBadgeIds.join(', ')}</p>}</section><button className="btn primary" onClick={()=>{resetQuiz();setPage('topics')}}>Return to Learning Topics <ArrowRight/></button><button className="btn outline" onClick={()=>{resetQuiz();setPage('scenario')}}>Practise Again <ArrowRight/></button></>}
   {page==='planned'&&<><div className="locked"><LockKeyhole size={40}/></div><p className="eyebrow">PLANNED AP1 ACTIVITY</p><h1>{selected.title}</h1><p className="lead">This topic is part of the seven-topic project scope. A sample activity is planned, but is not available in this prototype yet.</p><p className="note">This is a planned activity. No learning activity is available here yet.</p></>}
   {page==='missions'&&<><p className="eyebrow">PRACTISE AND LEARN</p><h1>Learning missions</h1><section className="panel"><Target/><h2>Pause before you respond</h2><p>Practise checking an unexpected request before taking action.</p><small>Proposed sample mission &middot; 50 points</small></section></>}
   {page==='progress'&&<><p className="eyebrow">YOUR LEARNING JOURNEY</p><h1>My progress</h1>{progressBusy?<p className="note" role="status">Loading your saved progress…</p>:<><div className="stats"><section className="panel"><b>{learningProgress?.totalPoints??0}</b><span>Total points</span></section><section className="panel"><b>{learningProgress?.completedTopics??0} / {topics.length||7}</b><span>Topics completed</span></section><section className="panel"><b>{learningProgress?.totalCorrect??0} / {learningProgress?.totalQuestions??0}</b><span>Correct answers</span></section><section className="panel"><b>{learningProgress?.attempts?.length??0}</b><span>Completed attempts</span></section></div><h2>Topic progress</h2>{(learningProgress?.topicProgress??[]).map(item=><section className="panel" key={item.topicId}><b>{item.title}</b><p>{item.completedActivityIds.length} of {item.requiredActivityIds.length} required activities completed{item.complete?' · Topic badge earned when available':''}</p></section>)}{learningProgress?.totalQuestions===0&&<p className="note">Complete an approved activity to see quiz performance here.</p>}</>}</>}
   {page==='badges'&&<><p className="eyebrow">YOUR ACHIEVEMENTS</p><h1>My badges</h1>{progressBusy?<p className="note" role="status">Loading your earned badges…</p>:learningProgress?.badges?.length?<>{learningProgress.badges.map(badge=><section className="panel badge" key={badge.id}><Award/><div><h2>{badge.title}</h2><p>{badge.description}</p></div></section>)}</>:<p className="note">You have not earned a badge yet. Complete approved activities to work toward one.</p>}</>}
   {page==='settings'&&<><p className="eyebrow">MAKE IT COMFORTABLE</p><h1>Reading settings</h1><p className="lead">Choose a text size that feels comfortable.</p><div className="answers">{[['normal','Normal'],['large','Large'],['extra','Extra large']].map(([v,l])=><button key={v} className={'answer '+(size===v?'selected':'')} onClick={()=>setSize(v)}>{l}{size===v ? ' ✓' : ''}</button>)}</div><section className="panel preview">Text preview: Learn to stay safe online, one step at a time.</section></>}
  </main><footer>ShieldUpBuddy &middot; AP1 demonstration prototype</footer>
 </div>
}
function Topic({t,choose}){const Icon=topicIcons[t.id]||ShieldCheck;const available=t.activities.some(item=>item.status==='published');return <button className="topic" onClick={()=>choose(t)}><span className="topic-emoji" aria-hidden="true"><Icon size={25}/></span><span className="topic-body"><b>{t.title}</b><small>{t.description}</small><em>{available?'Activity available':'Activity awaiting review'}</em></span><ArrowRight className="topic-arrow" aria-hidden="true"/></button>}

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

