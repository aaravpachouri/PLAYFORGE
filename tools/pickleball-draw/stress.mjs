import { generateOptions, validateDraw, DrawError, backToBackFloor } from './draw.mjs';
const names=['John','Mark','Paul','Ravi','Harsh','Rashmi','Asha','Dev','Kiran','Mei'];
let seedN=1000, ok=0, refused=0, bad=[], worst=0, optTotal=0, pattern=0, total=0, bestB2B={}, floorBeaten=0;
const rnd=()=>{seedN=(seedN*1103515245+12345)>>>0;return seedN/2**32};
for(let r=0;r<150;r++){
  const n=[4,5,5,5,6,6,7,8][Math.floor(rnd()*8)];
  const players=names.slice(0,n).map((name)=>({name,level:1+Math.floor(rnd()*10)}));
  const rules=[];
  const k=Math.floor(rnd()*3);
  for(let i=0;i<k;i++){
    const t=Math.floor(rnd()*4);
    const a=Math.floor(rnd()*n);let b=Math.floor(rnd()*n);if(a===b)b=(a+1)%n;
    if(t===0)rules.push({type:'never-pair',a,b});
    else if(t===1)rules.push({type:'never-oppose',a,b});
    else if(t===2)rules.push({type:'max-consecutive',n:2+Math.floor(rnd()*4)});
    else if(n>=6){const ids=[...Array(n).keys()].sort(()=>rnd()-.5).slice(0,4);rules.push({type:'only-pair-against',a:ids[0],b:ids[1],c:ids[2],d:ids[3]});}
  }
  const matches=1+Math.floor(rnd()*12);
  const t=Date.now();
  try{
    const o=generateOptions(players,{matches,rules,seed:r+1});
    for(const x of o){const p=validateDraw(x.draw,rules);if(p.length)bad.push({r,p});
      const c=x.draw.counts;if(Math.max(...c)-Math.min(...c)>1)bad.push({r,c});
      if(x.stats.backToBack<backToBackFloor(x.draw))floorBeaten++;}
    ok++;optTotal+=o.length;
  }catch(e){ if(e instanceof DrawError)refused++; else bad.push({r,err:String(e)}); }
  worst=Math.max(worst,Date.now()-t);
}
// dedicated 5-player 12-match runs: the best draw must be Anne's paper
// pattern as far as the arithmetic allows - back-to-backs at the floor (33),
// early long runs at their practical minimum, everyone's first break early.
for(let r=0;r<100;r++){
  const players=names.slice(0,5).map((name,i)=>({name,level:[9,9,8,8,4][ (i+r)%5 ]}));
  const o=generateOptions(players,{matches:12,seed:r+500});
  for(const x of o){if(validateDraw(x.draw,[]).length)bad.push({r,v:1});const c=[...x.draw.counts].sort((a,b)=>a-b);if(c.join()!=='9,9,10,10,10')bad.push({r,c});
    if(x.stats.backToBack<backToBackFloor(x.draw))floorBeaten++;}
  const b=o[0];
  bestB2B[b.stats.backToBack]=(bestB2B[b.stats.backToBack]||0)+1;
  if(b.stats.backToBack===backToBackFloor(b.draw)&&b.stats.earlyRunPenalty<=4&&b.stats.firstBreakBy<=6)pattern++;
  total++;
}
console.log(JSON.stringify({runs:150+100,ok:ok+100,refusedWithReason:refused,invalidOrCrash:bad.length,floorBeaten,worstMs:worst,avgOptions:(optTotal/ok).toFixed(1),fiveP12_bestBackToBack:bestB2B,fiveP12_annePattern:`${pattern}/${total}`}));
if(bad.length||floorBeaten){console.log(JSON.stringify(bad.slice(0,5)));process.exit(1)}
