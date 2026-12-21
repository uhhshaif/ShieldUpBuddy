import {LEVELS,LEVEL_NAMES} from './data/progressSummary.js';

// Three-part ring shown around a topic icon: Easy (green), Medium (yellow), Hard (red), clockwise from the top.
// A part is bright once that level is passed and faint until then. Purely visual: callers give the same
// information as text (levelStatusText) so colour is never the only cue.

const isPassed=(levels,difficulty)=>(levels??[]).some(level=>level.difficulty===difficulty&&level.completed);

export function levelStatusText(levels){
 return LEVELS.map(difficulty=>`${LEVEL_NAMES[difficulty]} ${isPassed(levels,difficulty)?'passed':'not passed'}`).join(', ');
}

export function LevelRing({levels,className=''}){
 const R=27,C=2*Math.PI*R,GAP=5,part=C/3;
 return <svg className={`level-ring ${className}`} viewBox="0 0 64 64" aria-hidden="true" focusable="false">{LEVELS.map((difficulty,index)=>
  <circle key={difficulty} cx="32" cy="32" r={R} className={`level-ring-part is-${difficulty}${isPassed(levels,difficulty)?' is-passed':''}`}
   strokeDasharray={`${part-GAP} ${C-part+GAP}`} strokeDashoffset={-(index*part+GAP/2)}/>
 )}</svg>;
}

export function LevelRingLegend({className=''}){
 return <span className={`ring-legend ${className}`} aria-hidden="true">{LEVELS.map(difficulty=><span key={difficulty} className={`ring-legend-item is-${difficulty}`}><span className="ring-legend-dot"/>{LEVEL_NAMES[difficulty]}</span>)}</span>;
}
