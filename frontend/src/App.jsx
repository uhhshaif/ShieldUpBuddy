import {Component,useEffect,useRef,useState} from 'react';
import {ShieldCheck,Settings,ArrowRight,BookOpen,Trophy,Award,ChevronLeft,CheckCircle2,AlertCircle,Eye,EyeOff,Star,Gift,House,ChartNoAxesColumn} from 'lucide-react';
import {browserLocalPersistence,createUserWithEmailAndPassword,onAuthStateChanged,setPersistence,signInWithEmailAndPassword,signOut} from 'firebase/auth';
import {auth,isLocalEmulator} from './firebase.js';
import ProgressPage from './ProgressPage.jsx';
import AttemptResult from './AttemptResult.jsx';
import {BONUS_ACTIVITY_TYPES,LEVEL_NAMES,PASS_BONUS,POINTS_PER_CORRECT_ANSWER,attemptSize,passMark} from './data/progressSummary.js';
import BadgesPage from './BadgesPage.jsx';
import SettingsPage from './SettingsPage.jsx';
import RewardsPage,{AvatarImage} from './RewardsPage.jsx';
import {AVATARS,REWARDS,THEMES,spendableBalance} from './data/rewardsCatalog.js';
import {LevelRing,LevelRingLegend,levelStatusText} from './LevelRing.jsx';
import {TOPIC_ICONS} from './topicIcons.js';
import {withShuffledOptions} from './data/questionValidation.js';
import {checkActivityAnswer,ensureUserProfile,loadActivityQuestions,loadLearningProgress,loadTopics,saveDisplayName,saveReadingPreference,startActivityAttempt,submitActivityAttempt,loadOwnedRewards,redeemReward,equipReward,TEXT_SIZES} from './data/learning.js';

const DISPLAY_KEY='shieldupbuddy.display';
// Pages that belong to an open topic: the main navigation keeps Learning topics highlighted on them.
const TOPIC_PAGES=['learning','scenario','complete'];
// The published activity for one difficulty of a topic. Older Easy sets may have no difficulty or 'beginner'.
const levelActivity=(topic,difficulty)=>{
 const published=(topic.activities??[]).filter(activity=>activity.status==='published');
 return published.find(item=>item.difficulty===difficulty)
  ??(difficulty==='easy'?published.find(item=>!item.difficulty||item.difficulty==='beginner'):null)??null;
};
const logFirebaseError=(operation,error)=>{if(import.meta.env.DEV)console.error(`[Firebase] ${operation}`,{code:error?.code??'unknown',message:error?.message??String(error)})};
function AppContent(){
 const [page,setPage]=useState('login'),[answer,setAnswer]=useState(null),[questionIndex,setQuestionIndex]=useState(0),[submitted,setSubmitted]=useState(false),[size,setSize]=useState('normal'),[selected,setSelected]=useState(null),[selectedActivityId,setSelectedActivityId]=useState(null);
 const [authUser,setAuthUser]=useState(null),[authReady,setAuthReady]=useState(false),[authBusy,setAuthBusy]=useState(false);
 const [authMessage,setAuthMessage]=useState(''),[showPassword,setShowPassword]=useState(false);
 const [topics,setTopics]=useState([]),[contentBusy,setContentBusy]=useState(false),[contentMessage,setContentMessage]=useState('');
 const [activityBusy,setActivityBusy]=useState(false),[activityError,setActivityError]=useState(''),[answerBusy,setAnswerBusy]=useState(false),[submitBusy,setSubmitBusy]=useState(false),[quizMessage,setQuizMessage]=useState('');
 const [answerResults,setAnswerResults]=useState([]),[answerFeedback,setAnswerFeedback]=useState(null),[attemptResult,setAttemptResult]=useState(null);
 const [display,setDisplay]=useState(()=>{try{const saved=JSON.parse(localStorage.getItem(DISPLAY_KEY)??'{}');const previewAvatar=saved.previewAvatar===null||AVATARS.some(item=>item.id===saved.previewAvatar)?saved.previewAvatar:undefined;const previewTheme=saved.previewTheme===null||THEMES.some(item=>item.id===saved.previewTheme)?saved.previewTheme:undefined;return {contrast:saved.contrast===true,reduceMotion:saved.reduceMotion===true,tryRewards:saved.tryRewards===true,previewAvatar,previewTheme}}catch{return {contrast:false,reduceMotion:false,tryRewards:false}}});
 const changeDisplay=next=>{setDisplay(next);try{localStorage.setItem(DISPLAY_KEY,JSON.stringify(next))}catch{/* private mode: keep for this visit */}};
 const [profileName,setProfileName]=useState('');
 const [learningProgress,setLearningProgress]=useState(null),[progressBusy,setProgressBusy]=useState(false),[profileReadyUid,setProfileReadyUid]=useState(null);
 const [ownedRewards,setOwnedRewards]=useState([]);
 useEffect(()=>{
  if(!authUser||profileReadyUid!==authUser.uid){setOwnedRewards([]);return}
  let active=true;
  loadOwnedRewards(authUser.uid).then(ids=>{if(active)setOwnedRewards(ids)}).catch(error=>logFirebaseError('Loading rewards failed',error));
  return()=>{active=false};
 },[authUser,profileReadyUid]);
 const pointsToSpend=spendableBalance(learningProgress?.totalPoints,learningProgress?.pointsSpent);
 const equipped=learningProgress?.equipped??{avatar:null,theme:null};
 // Prototype preview (Settings): a picture or colour style tried on this device only; the saved account choice is untouched.
 const previewOr=(key,saved)=>display.tryRewards&&display[key]!==undefined?display[key]:saved??null;
 const shown={avatar:previewOr('previewAvatar',equipped.avatar),theme:previewOr('previewTheme',equipped.theme)};
 const availableRewards=display.tryRewards?REWARDS.map(item=>item.id):ownedRewards;
 const handleRedeem=async rewardId=>{
  const result=await redeemReward(rewardId);
  setOwnedRewards(ids=>ids.includes(rewardId)?ids:[...ids,rewardId]);
  setLearningProgress(current=>current?{...current,pointsSpent:result.pointsSpent,equipped:!result.alreadyOwned&&['avatar','theme'].some(type=>rewardId.startsWith(type+'-'))?{...current.equipped,[rewardId.split('-')[0]]:rewardId}:current.equipped}:current);
  return result;
 };
 const handleEquip=async(type,rewardId)=>{
  await equipReward(type,rewardId);
  setLearningProgress(current=>current?{...current,equipped:{...current.equipped,[type]:rewardId}}:current);
 };
 // Switches a profile picture or colour style on: saved to the account, or only previewed on this device.
 const chooseLook=async(type,rewardId)=>{
  if(display.tryRewards){changeDisplay({...display,[type==='avatar'?'previewAvatar':'previewTheme']:rewardId});return}
  await handleEquip(type,rewardId);
 };
 const attemptIdRef=useRef(null);
 const feedbackRef=useRef(null),shownPageRef=useRef(null);
 const pageTitle={login:'Log in',register:'Create an account',home:'Dashboard',topics:'Learning topics',learning:selected?.title,scenario:selected?`${selected.title}: question ${questionIndex+1}`:'Activity',complete:'Activity result',progress:'My progress',badges:'My badges',settings:'Settings',rewards:'Rewards'}[page];
 useEffect(()=>{document.title=pageTitle?`${pageTitle} · ShieldUpBuddy`:'ShieldUpBuddy'},[pageTitle]);
 useEffect(()=>{
  const previous=shownPageRef.current;shownPageRef.current=`${page}:${questionIndex}`;
  if(previous===null||previous===shownPageRef.current)return;
  const heading=document.querySelector('#main-content h1');
  window.scrollTo(0,0);
  if(heading){heading.setAttribute('tabindex','-1');heading.focus({preventScroll:true})}
 },[page,questionIndex]);
 useEffect(()=>{if(submitted)feedbackRef.current?.focus()},[submitted]);
 const currentActivity=selected?.activities?.find(activity=>activity.id===selectedActivityId),questions=currentActivity?.questions??[],currentQuestion=questions[questionIndex];
 const completedActivityIds=learningProgress?.topicProgress?.find(item=>item.topicId===selected?.id)?.completedActivityIds??[];
 const activityCompleted=Boolean(currentActivity&&completedActivityIds.includes(currentActivity.id));
 const levelBest=currentActivity?learningProgress?.activityProgress?.find(item=>item.activityId===currentActivity.id):null;
 const levelTarget=currentActivity?(()=>{const total=questions.length||attemptSize(currentActivity),mark=passMark(total),best=levelBest?.attemptCount?levelBest.bestScore:null;
  if(best===null)return `Score ${mark} or more out of ${total} to pass this level and earn the 20-point bonus.`;
  if(best>=total)return `Your best: ${best} of ${total}. Full marks already. This is extra practice.`;
  return `Your best: ${best} of ${total}. Beat it to earn more points${activityCompleted?'.':` and score ${mark} or more to pass.`}`})():'';
 const questionIsReady=question=>Boolean(question&&typeof question.prompt==='string'&&question.prompt.trim()&&Array.isArray(question.options)&&question.options.length>=2&&question.options.every(option=>typeof option?.id==='string'&&typeof option?.text==='string'));
 const availablePoints=topics.reduce((total,topic)=>total+(topic.activities??[]).reduce((topicTotal,activity)=>topicTotal+attemptSize(activity)*POINTS_PER_CORRECT_ANSWER+(BONUS_ACTIVITY_TYPES.includes(activity.type)?PASS_BONUS:0),0),0);
 useEffect(()=>{
  let active=true,unsubscribe;
  setPersistence(auth,browserLocalPersistence).then(()=>{
   if(!active)return;
   unsubscribe=onAuthStateChanged(auth,async user=>{
    if(!active)return;
    if(user&&isLocalEmulator){
     try{await user.getIdToken(true)}
     catch(error){
      logFirebaseError('Refreshing local emulator sign-in failed',error);
      if(error?.code==='auth/invalid-refresh-token'||error?.code==='auth/user-token-expired'){
       try{await signOut(auth)}catch(signOutError){logFirebaseError('Clearing expired local emulator sign-in failed',signOutError)}
       if(active){setAuthUser(null);setPage('login');setAuthMessage('Your local sign-in expired after the emulator restarted. Sign in again; your saved learning progress is still in the emulator.');setAuthReady(true)}
       return;
      }
     }
    }
    if(active){setAuthUser(user);setPage(user?'home':'login');setAuthReady(true)}
   },error=>{logFirebaseError('Checking sign-in status failed',error);setAuthMessage('We could not check your sign-in status. Please refresh the page or try again.');setAuthReady(true)});
  }).catch(error=>{logFirebaseError('Connecting to sign-in failed',error);if(active){setAuthMessage('We could not connect to sign-in. Check your connection and try again.');setAuthReady(true)}});
  return()=>{active=false;unsubscribe?.()};
 },[]);
 useEffect(()=>{
  if(!authUser){setTopics([]);setLearningProgress(null);return}
  let active=true;setContentBusy(true);setContentMessage('');
  loadTopics().then(loaded=>{if(active)setTopics(loaded)}).catch(error=>{logFirebaseError('Loading learning topics failed',error);if(active)setContentMessage('We could not load learning topics. Please check your connection and try again.')}).finally(()=>{if(active)setContentBusy(false)});
  return()=>{active=false};
 },[authUser]);
 useEffect(()=>{
  if(!authUser){setProfileReadyUid(null);setLearningProgress(null);setProgressBusy(false);setProfileName('');return}
  let active=true;setProfileReadyUid(null);setProgressBusy(true);
  ensureUserProfile(authUser.uid,{displayName:authUser.displayName||authUser.email?.split('@')[0],textSize:size})
   .then(profile=>{if(active){if(TEXT_SIZES.includes(profile.textSize))setSize(profile.textSize);if(typeof profile.displayName==='string')setProfileName(profile.displayName);setProfileReadyUid(authUser.uid)}})
   .catch(error=>{logFirebaseError('Loading learner profile failed',error);if(active){setContentMessage('We could not load your learner profile. Check that the local Firebase emulators are running, then sign in again.');setProgressBusy(false)}});
  return()=>{active=false};
 },[authUser]);
 useEffect(()=>{
  if(!authUser||profileReadyUid!==authUser.uid||contentBusy)return;
  let active=true;setProgressBusy(true);
  loadLearningProgress(authUser.uid,topics)
   .then(data=>{if(active)setLearningProgress(data)})
   .catch(error=>{logFirebaseError('Loading saved learning progress failed',error);if(active)setContentMessage('We could not load your saved progress. Check that the local Firebase emulators are running, then retry.')})
   .finally(()=>{if(active)setProgressBusy(false)});
  return()=>{active=false};
 },[authUser,topics,profileReadyUid,contentBusy]);
 const changeTextSize=async nextSize=>{
  setSize(nextSize);
  if(!authUser)return;
  try{await saveReadingPreference(authUser.uid,nextSize);setContentMessage('')}
  catch(error){logFirebaseError('Saving reading preference failed',error);setContentMessage('Your text size changed for this visit, but we could not save the preference. Please try again.')}
 };
 const resetQuiz=()=>{attemptIdRef.current=null;setQuestionIndex(0);setAnswer(null);setSubmitted(false);setAnswerResults([]);setAnswerFeedback(null);setAttemptResult(null);setQuizMessage('')};
 const choose=topic=>{
  resetQuiz();setSelectedActivityId(null);setActivityError('');setSelected(topic);setPage('learning');setContentMessage('');
 };
 const chooseLevel=async (topic,difficulty)=>{
  const activity=levelActivity(topic,difficulty);
  if(!activity)return;
  resetQuiz();setSelectedActivityId(activity.id);setActivityError('');setSelected(topic);setActivityBusy(true);setPage('learning');
  try{
   // The server draws this attempt's questions from the level's bank (unseen ones first).
   const draw=await startActivityAttempt(activity.id);
   const loadedQuestions=await loadActivityQuestions(activity.id,draw.questionIds);
   attemptIdRef.current=draw.attemptId;
   if(!loadedQuestions.length||loadedQuestions.some(question=>!questionIsReady(question)))throw new Error('This activity has incomplete question content.');
   // Mix up the answer order for this attempt, so the letter of the right answer gives nothing away.
   const shownQuestions=loadedQuestions.map(question=>withShuffledOptions(question));
   setSelected(current=>current?.id===topic.id?{...current,activities:current.activities.map(item=>item.id===activity.id?{...item,questions:shownQuestions}:item)}:current);
   setPage('scenario');
  }catch(error){logFirebaseError('Loading an activity failed',error);setActivityError('We could not load these questions. Please choose the level again or try later.')}finally{setActivityBusy(false)}
 };
 const submitAnswer=async()=>{
  if(answer===null||submitted||answerBusy||!currentQuestion||!currentActivity)return;
  setAnswerBusy(true);setQuizMessage('');
  try{
   const feedback=await checkActivityAnswer({activityId:currentActivity.id,questionId:currentQuestion.id,selectedOptionId:answer});
   setAnswerFeedback(feedback);
   setAnswerResults(existing=>[...existing.filter(item=>item.questionId!==currentQuestion.id),{questionId:currentQuestion.id,selectedOptionId:answer}]);
   setSubmitted(true);
  }catch(error){logFirebaseError('Checking an activity answer failed',error);setQuizMessage(error?.message||'We could not check this answer. Please try again.')}finally{setAnswerBusy(false)}
 };
 const continueQuiz=async()=>{
  if(!submitted||submitBusy)return;
  if(questionIndex===questions.length-1){
   if(answerResults.length!==questions.length){setQuizMessage('Please check each answer before finishing.');return}
   setSubmitBusy(true);setQuizMessage('');
   try{
    attemptIdRef.current??=crypto.randomUUID();
    const result=await submitActivityAttempt({activityId:currentActivity.id,attemptId:attemptIdRef.current,answers:answerResults});
    setAttemptResult(result);setPage('complete');
    try{const refreshed=await loadLearningProgress(authUser.uid,topics);setLearningProgress(refreshed)}
    catch(error){logFirebaseError('Refreshing saved progress failed',error);setContentMessage('Your activity was saved, but the dashboard could not refresh your progress yet.')}
   }catch(error){logFirebaseError('Saving an activity attempt failed',error);setQuizMessage(error?.message||'We could not save this attempt. Your answers are still here; please try again.')}finally{setSubmitBusy(false)}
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
  try{await setPersistence(auth,browserLocalPersistence);await signInWithEmailAndPassword(auth,email,password)}catch(error){logFirebaseError('Signing in failed',error);setAuthMessage(friendlyAuthError(error))}finally{setAuthBusy(false)}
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
    try{const profile=await ensureUserProfile(credential.user.uid,{displayName,textSize:size});if(TEXT_SIZES.includes(profile.textSize))setSize(profile.textSize)}
    catch(error){logFirebaseError('Creating learner profile failed',error);setAuthMessage('Your account was created, but its learning profile could not be saved. Please check your connection and try again.')}
  }catch(error){logFirebaseError('Creating an account failed',error);setAuthMessage(friendlyAuthError(error))}finally{setAuthBusy(false)}
 };
 const handleLogout=async()=>{if(authBusy)return;setAuthBusy(true);setAuthMessage('');try{await signOut(auth)}catch(error){logFirebaseError('Signing out failed',error);setAuthMessage(friendlyAuthError(error))}finally{setAuthBusy(false)}};
 return <div className={'app size-'+size+((page==='login'||page==='register')?' auth-mode':'')+(authUser&&shown.theme?' '+shown.theme:'')+(display.contrast?' high-contrast':'')+(display.reduceMotion?' reduce-motion':'')}>
  <a className="skip-link" href="#main-content">Skip to main content</a><header className="topbar">{authUser&&page!=='login'&&page!=='register'
   ?<button type="button" className="brand brand-button" onClick={()=>{setPage('home');setAnswer(null)}} aria-current={page==='home'?'page':undefined}><span className="brand-icon" aria-hidden="true"><ShieldCheck/></span>ShieldUpBuddy<span className="sr-only"> – go to dashboard</span></button>
   :<div className="brand"><span className="brand-icon" aria-hidden="true"><ShieldCheck/></span>ShieldUpBuddy</div>}
  {authUser?<div className="topbar-actions">{learningProgress&&<button type="button" className={'points-pill'+(page==='rewards'?' active':'')} onClick={()=>{setPage('rewards');setAnswer(null)}} aria-label={`${pointsToSpend} points to spend. Open Rewards`}><Star aria-hidden="true"/><b>{pointsToSpend}</b><span className="points-label">points</span></button>}<button type="button" className={'settings-btn'+(page==='settings'?' active':'')} aria-current={page==='settings'?'page':undefined} onClick={()=>{setPage('settings');setAnswer(null)}}><Settings aria-hidden="true"/><span className="settings-label">Settings</span></button><button className="text-button" disabled={authBusy} onClick={handleLogout}>{authBusy?'Logging out…':'Log out'}</button></div>:<span className="prototype-label">Learning prototype</span>}</header>
  {(page==='login'||page==='register')&&<AuthScreen mode={page} message={authMessage} checking={!authReady} loading={!authReady||authBusy} showPassword={showPassword} setShowPassword={setShowPassword} setPage={openAuth} onLogin={handleLogin} onRegistration={handleRegistration}/>}
  {page!=='login'&&page!=='register'&&<nav className="primary-nav" aria-label="Main navigation">{[['home','Dashboard','Home',House],['topics','Learning topics','Topics',BookOpen],['progress','My progress','Progress',ChartNoAxesColumn],['badges','My badges','Badges',Award],['rewards','Rewards','Rewards',Gift]].map(([destination,label,short,Icon])=><button type="button" key={destination} className={page===destination||(destination==='topics'&&TOPIC_PAGES.includes(page))?'active':''} aria-current={page===destination||(destination==='topics'&&TOPIC_PAGES.includes(page))?'page':undefined} onClick={()=>{setPage(destination);setAnswer(null)}}><Icon className="nav-icon" aria-hidden="true"/><span className="nav-full">{label}</span><span className="nav-short">{short}</span></button>)}</nav>}
  <main className="container" id={page==='login'||page==='register'?undefined:'main-content'} tabIndex={-1}>
   {authUser&&authMessage&&<div className="auth-feedback error" role="alert">{authMessage}</div>}
   {authUser&&contentMessage&&<div className="auth-feedback error" role="alert">{contentMessage}</div>}
   {page!=='home'&&page!=='login'&&page!=='register'&&<div className="page-back-group"><button className="back" onClick={()=>{setPage('home');setAnswer(null)}}><ChevronLeft size={19}/> Back to dashboard</button>{TOPIC_PAGES.includes(page)&&<button className="back" onClick={()=>{setPage('topics');setAnswer(null)}}><ChevronLeft size={19}/> Back to learning topics</button>}</div>}
   {page==='home'&&<>
    <section className="welcome"><div><p className="eyebrow">YOUR ONLINE SAFETY COMPANION</p><h1 className="welcome-title">{shown.avatar&&<AvatarImage avatarId={shown.avatar} size={52} className="welcome-avatar"/>}{profileName?`Welcome, ${profileName}`:'Welcome to ShieldUpBuddy'}</h1><p className="lead">Learn to spot scams and protect yourself, one step at a time.</p></div><div className="hero-shield"><ShieldCheck size={76}/></div></section>
    <section className="journey"><p className="eyebrow light">YOUR LEARNING JOURNEY</p><h2>Stay scam smart</h2><p>Small steps can help you make safer decisions online.</p><div className="progress-label"><span>{learningProgress?.totalPoints??0} points earned</span><b>{learningProgress?.completedTopics??0} of {topics.length||7} topics</b></div><div className="progress"><i style={{width:`${Math.min(100,((learningProgress?.completedTopics??0)/(topics.length||7))*100)}%`}}/></div><button className="btn white" onClick={()=>setPage('topics')}>Start learning <ArrowRight/></button></section>
    <div className="section-title"><div><p className="eyebrow">YOUR LEARNING SPACE</p><h2>Choose where to begin</h2></div></div>
    <div className="quick-grid">{[['Learning topics',BookOpen,'topics','Browse all 7 safety topics'],['My progress',Trophy,'progress','View your saved learning progress'],['My badges',Award,'badges','View badges you have earned'],['Rewards',Gift,'rewards','Spend your points on fun extras']].map(([label,Icon,dest,description])=><button className="quick" key={label} onClick={()=>setPage(dest)}><span><Icon/></span><b>{label}</b><small>{description}</small><ArrowRight className="arr"/></button>)}</div>
    <div className="section-title"><div><p className="eyebrow">START HERE</p><h2>Explore learning topics</h2></div><button className="link" onClick={()=>setPage('topics')}>View all &rarr;</button></div>
    {contentBusy?<p className="note" role="status">Loading your learning topics…</p>:topics.length===0?<p className="note">Learning topics are not available yet. Please try again later.</p>:<div className="topic-grid">{topics.slice(0,3).map(t=><Topic key={t.id} t={t} choose={choose} progress={learningProgress?.topicProgress?.find(item=>item.topicId===t.id)}/>)}</div>}
   </>}
   {page==='topics'&&<><p className="eyebrow">LEARN AT YOUR OWN PACE</p><h1>Learning topics</h1><p className="lead">Choose a topic to explore. Take your time.</p><p className="topics-legend">Each ring shows your levels:<LevelRingLegend className="on-light"/></p>{contentBusy?<p className="note" role="status">Loading your learning topics…</p>:topics.length===0?<p className="note">Learning topics are not available yet. Please try again later.</p>:<div className="topic-grid topic-list">{topics.map(t=><Topic key={t.id} t={t} choose={choose} progress={learningProgress?.topicProgress?.find(item=>item.topicId===t.id)}/>)}</div>}</>}
   {page==='learning'&&selected&&<><p className="eyebrow">LEARN AT YOUR OWN PACE</p><h1>{selected.title}</h1><p className="lead">{selected.description}</p><section className="panel learning-section"><h2>Choose your difficulty</h2><p>Pick the level you want to practise. Your choice stays the same until you choose another level.</p><div className="difficulty-grid">{[['easy','Easy','Stage 1','Start with basic ideas and clear warning signs.'],['medium','Medium','Stage 2','Compare details and look for more than one warning sign.'],['hard','Hard','Stage 3','Think through a more involved situation and several details.']].map(([level,label,stage,description])=>{const activity=levelActivity(selected,level);return <article className="difficulty-card" key={level}><p className="eyebrow">{stage}</p><h3>{label}</h3><p>{description}</p>{(()=>{const total=activity?attemptSize(activity):0,scores=activity?learningProgress?.activityProgress?.find(item=>item.activityId===activity.id):null,tried=Boolean(scores?.attemptCount),passedLevel=Boolean(activity&&completedActivityIds.includes(activity.id));const status=!activity?'Questions coming soon':passedLevel?`Passed · best ${scores?.bestScore??0} of ${total}`:tried?`Not passed yet · best ${scores.bestScore} of ${total}`:`${total} questions · pass with ${passMark(total)} or more`;const action=activityBusy?'Loading questions…':passedLevel?`Practise ${label} again`:tried?`Try ${label} again`:`Start ${label}`;return <><p className={'difficulty-status'+(passedLevel?' is-passed':tried?' is-not-passed':'')}>{passedLevel&&<CheckCircle2 size={18} aria-hidden="true"/>}{status}</p><button className="btn primary" disabled={!activity||activityBusy} onClick={()=>chooseLevel(selected,level)}>{action} <ArrowRight/></button></>})()}</article>})}</div>{activityError&&<p className="note" role="alert">{activityError}</p>}</section><section className="panel learning-section"><h2>What you will learn</h2><ul>{(selected.learningObjectives??[]).map(objective=><li key={objective}>{objective}</li>)}</ul></section><section className="panel learning-section"><h2>Learning guide</h2>{(selected.educationalContent??[]).map(section=><div className="learning-content" key={section.heading}><h3>{section.heading}</h3><p>{section.text}</p></div>)}</section><section className="panel learning-section"><h2>Remember these key points</h2><ul>{(selected.keyTakeaways??[]).map(item=><li key={item}>{item}</li>)}</ul></section></>}
   {page==='scenario'&&(!currentQuestion||!questionIsReady(currentQuestion)||!currentActivity)&&<><p className="eyebrow">PRACTISE AT YOUR OWN PACE</p><h1>Activity is loading</h1><p className="note" role="status">{activityBusy?'Loading the activity and questions…':'We could not open this activity. Return to the topic and try again.'}</p><button className="btn outline" onClick={()=>{resetQuiz();setPage(selected?'learning':'topics')}}>{selected?'Back to learning guide':'Back to learning topics'} <ArrowRight/></button></>}
   {page==='scenario'&&currentQuestion&&questionIsReady(currentQuestion)&&currentActivity&&<>
    <p className="eyebrow">{(currentActivity.difficulty??'easy').toUpperCase()} &middot; {currentActivity.title.toUpperCase()} &middot; QUESTION {questionIndex+1} OF {questions.length}</p><h1>{selected.title}</h1>{questionIndex===0&&!submitted&&<p className="note level-target">{levelTarget}</p>}
    <div className="quiz-progress" role="progressbar" aria-label="Quiz progress" aria-valuemin="0" aria-valuemax={questions.length} aria-valuenow={questionIndex+1}><div className="quiz-progress-label"><b>Question {questionIndex+1} of {questions.length}</b><span>{Math.round(((questionIndex+1)/questions.length)*100)}% complete</span></div><div className="quiz-progress-track"><i style={{width:`${((questionIndex+1)/questions.length)*100}%`}}/></div></div>
    <section className="scenario"><small>SIMULATED SCENARIO &middot; FICTIONAL EXAMPLE</small><h2>Practice scenario</h2><p>{currentQuestion.scenario||currentActivity.scenario}</p><div className="note">This is a fictional learning example. Never share real passwords, one-time codes or financial information.</div></section>
    <h2 id="question-prompt">{currentQuestion.prompt}</h2><div className="answers" role="group" aria-labelledby="question-prompt">{currentQuestion.options.map((option,index)=><button type="button" className={'answer '+(answer===option.id?'selected':'')} key={option.id} aria-pressed={answer===option.id} disabled={submitted||answerBusy} onClick={()=>setAnswer(option.id)}><b>{String.fromCharCode(65+index)}</b>{option.text}</button>)}</div>
    {quizMessage&&<div className="auth-feedback error" role="alert">{quizMessage}</div>}
    {!submitted?<button className="btn primary" disabled={answer===null||answerBusy} onClick={submitAnswer}>{answerBusy?'Checking…':'Check my answer'} {!answerBusy&&<ArrowRight/>}</button>:<>
     <section className={'feedback '+(answerFeedback?.isCorrect?'correct':'incorrect')} role="status" tabIndex={-1} ref={feedbackRef}><span>{answerFeedback?.isCorrect?<CheckCircle2/>:<AlertCircle/>}</span><p className="eyebrow">{answerFeedback?.isCorrect?'WELL DONE':'GOOD TRY'}</p><h2>{answerFeedback?.isCorrect?'Correct answer':'Incorrect answer'}</h2><p>{answerFeedback?.isCorrect?'You chose a safer action.':"Let's learn from this answer."}</p></section>
     <section className="explanation"><h2>{answerFeedback?.isCorrect?'Why this is safer':'A safer action'}</h2><p>{answerFeedback?.explanation||currentQuestion.explanation}</p></section>
     <button className="btn primary" disabled={submitBusy} onClick={continueQuiz}>{submitBusy?'Saving your result…':questionIndex===questions.length-1?'See my result':'Continue'} {!submitBusy&&<ArrowRight/>}</button>
    </>}
   </>}
   {page==='complete'&&attemptResult&&<AttemptResult result={attemptResult} topicTitle={selected.title} levelName={currentActivity?LEVEL_NAMES[currentActivity.difficulty]:null} catalog={learningProgress?.badgeCatalog} onTryAgain={()=>chooseLevel(selected,currentActivity.difficulty)} onDone={()=>{resetQuiz();setPage('topics')}}/>}
   {page==='progress'&&<ProgressPage progress={learningProgress} busy={progressBusy} topics={topics} availablePoints={availablePoints} onStart={chooseLevel} onBrowseTopics={()=>setPage('topics')}/>}
   {page==='badges'&&<BadgesPage progress={learningProgress} busy={progressBusy} userId={authUser?.uid} onOpenTopic={topicId=>{const topic=topics.find(item=>item.id===topicId);if(topic)choose(topic)}} onBrowseTopics={()=>setPage('topics')}/>}
   {page==='rewards'&&<RewardsPage balance={pointsToSpend} totalPoints={learningProgress?.totalPoints??0} pointsSpent={learningProgress?.pointsSpent??0} owned={ownedRewards} shown={shown} busy={progressBusy&&!learningProgress} name={profileName} completedTopics={learningProgress?.completedTopics??0} onRedeem={handleRedeem} onChoose={chooseLook} preview={display.tryRewards}/>}
   {page==='settings'&&<SettingsPage size={size} onSize={changeTextSize} display={display} onDisplay={changeDisplay} name={profileName} email={authUser?.email} onSaveName={async name=>{const saved=await saveDisplayName(authUser.uid,name);setProfileName(saved)}} onLogout={handleLogout} logoutBusy={authBusy} shown={shown} available={availableRewards} onChoose={chooseLook} onOpenRewards={()=>setPage('rewards')}/>}
  </main><footer>ShieldUpBuddy &middot; AP1 demonstration prototype</footer>
 </div>
}

class AppErrorBoundary extends Component{
 constructor(props){super(props);this.state={hasError:false}}
 static getDerivedStateFromError(){return {hasError:true}}
 componentDidCatch(error){console.error('ShieldUpBuddy screen failed to render:',error)}
 render(){return this.state.hasError?<div className="app"><header className="topbar"><div className="brand">ShieldUpBuddy</div></header><main className="container"><h1>We could not open this screen</h1><p className="lead">Refresh the app and try opening the learning activity again.</p><button className="btn primary" onClick={()=>window.location.reload()}>Refresh app <ArrowRight/></button></main></div>:this.props.children}
}

export default function App(){return <AppErrorBoundary><AppContent/></AppErrorBoundary>}
function Topic({t,choose,progress}){
 const Icon=TOPIC_ICONS[t.id]||ShieldCheck;
 const available=t.activities.some(item=>item.status==='published');
 const levels=progress?.levels??[];
 const done=levels.filter(level=>level.completed).length,total=3;
 const complete=Boolean(progress?.complete);
 const status=complete?'Completed':!available?'Coming soon':done>0?`${done} of ${total} levels passed`:'Ready to start';
 const state=complete?'is-complete':!available?'is-soon':done>0?'is-started':'is-new';
 return <button className={`topic ${state}`} onClick={()=>choose(t)}>
  <span className="topic-icon" aria-hidden="true"><LevelRing levels={levels} className="on-light"/><span className="topic-emoji"><Icon size={24}/></span>{complete&&<span className="topic-tick"><CheckCircle2 size={16}/></span>}</span>
  <span className="topic-body"><b>{t.title}</b><small>{t.description}</small><em className="topic-status">{status}{available&&done>0&&!complete&&<span className="sr-only">: {levelStatusText(levels)}</span>}</em></span>
  <ArrowRight className="topic-arrow" aria-hidden="true"/>
 </button>;
}

function AuthScreen({mode,message,checking,loading,showPassword,setShowPassword,setPage,onLogin,onRegistration}){
 const registering=mode==='register';
 return <main className="auth-shell" id="main-content" tabIndex={-1}><section className="auth-card" aria-labelledby="auth-title">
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

