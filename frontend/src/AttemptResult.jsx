import {AlertCircle,ArrowRight,CheckCircle2,RotateCcw} from 'lucide-react';
import {BadgeCelebration} from './BadgesPage.jsx';
import {PASS_BONUS,POINTS_PER_CORRECT_ANSWER,describeAttempt} from './data/progressSummary.js';

// Results screen after a level: pass or not, a clear points breakdown and the "beat your best" target.
export default function AttemptResult({result,topicTitle,levelName,catalog,onTryAgain,onDone}){
 const view=describeAttempt(result);
 const answerPoints=typeof result.answerPoints==='number'?result.answerPoints:null;
 const passBonus=typeof result.passBonus==='number'?result.passBonus:null;
 return <>
  <section className={`completion ${view.passed?'is-passed':'is-not-passed'}`}>
   <span className="completion-icon" aria-hidden="true">{view.passed?<CheckCircle2 size={34}/>:<AlertCircle size={34}/>}</span>
   <p className="eyebrow">{topicTitle.toUpperCase()}{levelName?` · ${levelName.toUpperCase()}`:''}</p>
   <h1>{view.headline}</h1>
   <div className="completion-score">{result.score}<small> / {result.totalQuestions}</small></div>
   <p className={`pass-chip ${view.passed?'is-passed':'is-not-passed'}`}>{view.passed?'Passed':`Pass mark: ${view.passMark} of ${result.totalQuestions}`}</p>
   <p>{view.message}</p>
  </section>
  <section className="panel points-breakdown" aria-labelledby="points-heading">
   <h2 id="points-heading">Points from this attempt</h2>
   {answerPoints!==null&&passBonus!==null?<dl>
    <div><dt>New correct answers</dt><dd>+{answerPoints}</dd></div>
    <div><dt>Level passed bonus</dt><dd>{passBonus>0?`+${passBonus}`:result.firstCompletion===false&&view.passed?'Already earned':'+0'}</dd></div>
    <div className="points-total"><dt>Total this attempt</dt><dd>+{result.pointsAwarded}</dd></div>
   </dl>:<p className="points-total-line">Points earned: +{result.pointsAwarded}</p>}
   <p className="points-balance">Your total points: <b>{result.totalPoints}</b></p>
   {view.bestNote&&<p className="best-note">{view.bestNote}</p>}
   <p className="points-rules">You earn {POINTS_PER_CORRECT_ANSWER} points for each answer above your best score, plus {PASS_BONUS} points the first time you pass a level.</p>
  </section>
  {result.newBadgeIds?.length>0&&<BadgeCelebration badgeIds={result.newBadgeIds} catalog={catalog}/>}
  <div className="result-actions">
   {!view.passed&&<button type="button" className="btn primary" onClick={onTryAgain}><RotateCcw size={20} aria-hidden="true"/> Try again</button>}
   <button type="button" className={view.passed?'btn primary':'btn outline'} onClick={onDone}>Return to Learning Topics <ArrowRight/></button>
   {view.passed&&result.score<result.totalQuestions&&<button type="button" className="btn outline" onClick={onTryAgain}>Practise again to beat {result.score} of {result.totalQuestions} <ArrowRight/></button>}
  </div>
 </>;
}
