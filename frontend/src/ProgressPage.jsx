import {BADGE_STYLES} from './BadgeArt.jsx';
import {LEVEL_NAMES,passMark} from './data/progressSummary.js';
import {LevelRing,LevelRingLegend,levelStatusText} from './LevelRing.jsx';
import {TOPIC_ICONS} from './topicIcons.js';
import {Award,RotateCcw,ArrowRight,BookOpen,CheckCircle2,Circle,Clock,Star,Target,Trophy} from 'lucide-react';

const shortNames={phone:'Phone calls',phishing:'Phishing',shopping:'Shopping',relationship:'Romance',investment:'Investment',family:'Family',passwords:'Passwords'};

// One icon per topic (1–7) that lights up as the topic is completed; the ring shows which levels are passed.
function TopicMilestones({topicProgress}){
 return <ol className="topic-milestones" aria-label="Topics completed">{topicProgress.map(item=>{
  const Icon=TOPIC_ICONS[item.topicId]??BookOpen;
  const style=BADGE_STYLES[`topic-${item.topicId}`];
  const done=item.levels.filter(level=>level.completed).length;
  const state=item.complete?'is-complete':done>0?'is-started':'is-new';
  const name=shortNames[item.topicId]??item.title;
  const levelStatus=levelStatusText(item.levels);
  const status=item.complete?'completed':done>0?levelStatus:'not started';
  return <li key={item.topicId} className={`milestone ${state}`} style={{'--topic-from':style?.from,'--topic-to':style?.to}}>
   <span className="milestone-icon" aria-hidden="true">
    <LevelRing levels={item.levels} className="milestone-ring"/>
    <span className="milestone-disc"><Icon size={22}/></span>
    {item.complete&&<span className="milestone-tick"><CheckCircle2 size={18}/></span>}
   </span>
   <span className="milestone-name">{name}<span className="sr-only">: {status}</span></span>
  </li>;
 })}</ol>;
}

function journeyMessage(done,total){
 if(!total)return 'Your learning levels will appear here soon.';
 if(done===0)return 'Every journey starts with one step. Pick any topic to begin.';
 if(done>=total)return 'Amazing! You have passed every level. Keep practising to stay sharp.';
 if(done/total>=.5)return 'More than halfway there. You are building strong safety habits.';
 return 'Good start! Each level you finish helps you spot scams faster.';
}

function LevelTile({level,onStart}){
 const name=LEVEL_NAMES[level.difficulty]??level.difficulty;
 const perfect=level.completed&&level.totalQuestions>0&&level.bestScore===level.totalQuestions;
 const tried=!level.completed&&level.attemptCount>0;
 const state=!level.available?'is-soon':level.completed?'is-done':tried?'is-tried':'is-new';
 const action=level.completed?'Practise again':tried?'Try again':'Start';
 return <div className={`level-tile ${state}`}>
  <div className="level-tile-head">
   <span className="level-tile-icon" aria-hidden="true">{!level.available?<Clock size={18}/>:level.completed?<CheckCircle2 size={18}/>:tried?<RotateCcw size={18}/>:<Circle size={18}/>}</span>
   <b>{name}</b>
   {perfect&&<span className="level-perfect" title="Perfect score"><Star size={15} aria-hidden="true"/><span className="sr-only">Perfect score</span></span>}
  </div>
  {!level.available?<p>Coming soon</p>:level.completed?<>
   <p className="level-state is-passed">Passed</p>
   <p className="level-score">Best score <strong>{level.bestScore} / {level.totalQuestions}</strong></p>
   <small>{level.attemptCount} {level.attemptCount===1?'attempt':'attempts'}</small>
  </>:tried?<>
   <p className="level-state is-tried">Not passed yet</p>
   <p className="level-score">Best score <strong>{level.bestScore} / {level.totalQuestions}</strong></p>
   <small>Pass with {passMark(level.totalQuestions)} or more</small>
  </>:<><p>Not started yet</p><small>Pass with {passMark(level.totalQuestions)} or more</small></>}
  {level.available&&<button type="button" className={level.completed?'level-button secondary':'level-button'} onClick={onStart} aria-label={`${action}: ${name} level`}>{action}</button>}
 </div>;
}

export default function ProgressPage({progress,busy,topics,availablePoints,onStart,onBrowseTopics}){
 if(busy)return <div className="progress-page"><p className="eyebrow">YOUR LEARNING JOURNEY</p><h1>My progress</h1><p className="note" role="status">Loading your saved progress…</p></div>;
 const topicTotal=topics.length||7;
 const levelsDone=progress?.levelsCompleted??0,levelsTotal=progress?.levelsAvailable??0;
 const journeyPercent=levelsTotal?Math.min(100,Math.round(levelsDone/levelsTotal*100)):0;
 const correct=progress?.totalCorrect??0,answered=progress?.totalQuestions??0;
 const accuracy=answered?Math.round(correct/answered*100):null;
 const next=progress?.nextLevel;
 const topicById=new Map(topics.map(topic=>[topic.id,topic]));
 const start=(topicId,difficulty)=>{const topic=topicById.get(topicId);if(topic)onStart(topic,difficulty)};

 return <div className="progress-page">
  <p className="eyebrow">YOUR LEARNING JOURNEY</p><h1>My progress</h1>

  <section className="journey-card" aria-label="Overall progress">
   <div className="journey-card-text">
    <p className="journey-card-count"><strong>{progress?.completedTopics??0}</strong>/{topicTotal} topics completed</p>
    <p>{journeyMessage(levelsDone,levelsTotal)}</p>
   </div>
   <div className="journey-track" role="progressbar" aria-label="Levels passed" aria-valuemin="0" aria-valuemax={levelsTotal||1} aria-valuenow={levelsDone}><i style={{width:`${journeyPercent}%`}}/></div>
   <span className="journey-percent">{journeyPercent}%</span>
   <p className="journey-levels-caption">{levelsDone} of {levelsTotal} levels passed</p>
   {(progress?.topicProgress?.length??0)>0&&<div className="journey-milestones"><p className="journey-milestones-label">Each ring shows your levels:<LevelRingLegend/></p><TopicMilestones topicProgress={progress.topicProgress}/></div>}
  </section>

  <section className="progress-summary" aria-label="Learning summary">
   <article className="progress-stat points-stat"><span className="progress-stat-icon"><Trophy size={20}/></span><div><b>{progress?.totalPoints??0}<small> / {availablePoints}</small></b><span>Points earned</span></div></article>
   <article className="progress-stat"><span className="progress-stat-icon"><Award size={20}/></span><div><b>{progress?.badges?.length??0}<small> / {progress?.badgeCatalog?.length||8}</small></b><span>Badges earned</span></div></article>
   <article className="progress-stat"><span className="progress-stat-icon"><Target size={20}/></span><div><b>{levelsDone}<small> / {levelsTotal}</small></b><span>Levels passed</span></div></article>
   <article className="progress-stat"><span className="progress-stat-icon"><CheckCircle2 size={20}/></span><div><b>{accuracy===null?'–':`${accuracy}%`}</b><span>{answered?`${correct} of ${answered} answers correct`:'Correct answers'}</span></div></article>
  </section>

  {next?<section className="next-step" aria-label="Suggested next step">
   <span className="next-step-icon" aria-hidden="true">{(()=>{const Icon=TOPIC_ICONS[next.topicId]??BookOpen;return <Icon size={24}/>})()}</span>
   <div className="next-step-text">
    <p className="eyebrow">{next.inProgress?'CARRY ON WHERE YOU LEFT OFF':'SUGGESTED NEXT STEP'}</p>
    <h2>{next.topicTitle} · {LEVEL_NAMES[next.difficulty]}</h2>
    <p>5 short questions. Take your time.</p>
   </div>
   <button type="button" className="btn primary next-step-button" onClick={()=>start(next.topicId,next.difficulty)}>Start <ArrowRight size={18}/></button>
  </section>:levelsTotal>0&&<section className="next-step is-finished" aria-label="All levels passed">
   <span className="next-step-icon" aria-hidden="true"><Trophy size={24}/></span>
   <div className="next-step-text"><h2>You passed every level!</h2><p>Try any level again to improve your best score.</p></div>
   <button type="button" className="btn primary next-step-button" onClick={onBrowseTopics}>Browse topics <ArrowRight size={18}/></button>
  </section>}

  <section className="progress-section">
   <div className="progress-section-heading"><div><p className="eyebrow">ONE STEP AT A TIME</p><h2>Your topics</h2></div><span>{progress?.completedTopics??0} of {topicTotal} complete</span></div>
   <div className="progress-topic-list">{(progress?.topicProgress??[]).map(item=>{
    const Icon=TOPIC_ICONS[item.topicId]??BookOpen;
    const available=item.levels.filter(level=>level.available).length,done=item.levels.filter(level=>level.completed).length;
    const status=item.complete?'Completed':done>0?'In progress':'Not started';
    return <article className={'progress-topic'+(item.complete?' is-complete':'')} key={item.topicId}>
     <div className="progress-topic-top">
      <span className="progress-topic-icon"><Icon size={20}/></span>
      <div className="progress-topic-title"><h3>{item.title}</h3><span>{status}</span></div>
      <b className="progress-topic-count">{done} / {available} levels</b>
     </div>
     <div className="level-grid">{item.levels.map(level=><LevelTile key={level.difficulty} level={level} onStart={()=>start(item.topicId,level.difficulty)}/>)}</div>
     {item.complete&&<p className="topic-complete-note"><CheckCircle2 size={16}/> Well done! You passed every level in this topic.</p>}
    </article>;
   })}</div>
  </section>

  {answered===0&&<p className="note">Complete a level to see your scores here.</p>}
 </div>;
}
