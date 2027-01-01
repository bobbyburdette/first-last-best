/* The weekly "best version" vote. Three tapes of one song, two at a time: A against B, then the winner against C.
   Dates stay hidden until the vote is in, unless the listener asks. Songs come from ballot.json (tools/build_ballot.py). */
const API=''; // the vote counter's address (tools/vote-api). Empty: picks stay on this device and the page says so
const HEAR=15;      // seconds of each tape to hear before picking blind
const ENOUGH=10;    // votes before totals are shown
const $=q=>document.querySelector(q),main=$('#vote');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clock=n=>Number.isFinite(n)?`${Math.floor(n/60)}:${String(Math.floor(n%60)).padStart(2,'0')}`:'0:00';
const nice=d=>new Date(d+'T12:00:00').toLocaleDateString('en-US',{year:'numeric',month:'short',day:'numeric'});
const svg=d=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const PLAY=svg('<path d="M6 4l14 8-14 8z"/>'),PAUSE=svg('<path d="M8 4v16M16 4v16"/>');
const store={get(k){try{return JSON.parse(localStorage.getItem('flb-vote-'+k))}catch{return null}},set(k,v){try{localStorage.setItem('flb-vote-'+k,JSON.stringify(v))}catch{}}};
const uuid=()=>{const b=crypto.getRandomValues(new Uint8Array(16));b[6]=b[6]&15|64;b[8]=b[8]&63|128;const h=[...b].map(x=>x.toString(16).padStart(2,'0')).join('');return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-')};
const LETTERS='ABC';
let song,key,order,round,left,shown=false,players=[],live=null;

const bare=()=>song.name.replace(/^The /,''); // "The best Music Never Stopped"
const tape=i=>song.tapes[order[i]];
function shuffled(){const a=[0,1,2];for(let i=2;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}

/* Each tape has its own player, so flipping between them picks up where each left off */
function makePlayers(){
 players.forEach(p=>{p.a.pause();p.a.removeAttribute('src');p.a.load()});live=null;
 players=order.map((_,i)=>{const a=new Audio();a.preload='none';a.src=tape(i).audio;const p={a,heard:0,last:0,tried:false,msg:''};
  a.addEventListener('timeupdate',()=>{const d=a.currentTime-p.last;if(d>0&&d<1.5)p.heard+=d;p.last=a.currentTime;sync()});
  for(const n of['play','pause','loadedmetadata','ended','seeked'])a.addEventListener(n,sync);
  a.addEventListener('waiting',()=>{p.msg='Loading the tape. Archive.org can take a few seconds.';sync()});
  a.addEventListener('playing',()=>{p.msg='';p.tried=false;sync()});
  a.addEventListener('error',()=>{if(!a.getAttribute('src'))return;const at=p.last;
   if(!p.tried){p.tried=true;p.msg='Reconnecting to the tape…';sync();setTimeout(()=>{if(players[i]!==p)return;a.load();if(at)a.addEventListener('loadedmetadata',()=>{a.currentTime=at},{once:true});if(live===i)a.play().catch(()=>{})},1500)}
   else{p.msg='That tape didn’t load. Hit play to try again.';p.tried=false;p.dead=true;sync()}});
  return p})}
function toggle(i){const p=players[i],a=p.a;
 if(!a.paused){a.pause();return}
 players.forEach((o,j)=>{if(j!==i)o.a.pause()});live=i;
 if(p.dead){p.dead=false;a.load()}
 if(a.readyState<3)p.msg='Loading the tape. Archive.org can take a few seconds.';
 a.play().catch(e=>{if(e.name==='NotAllowedError'){p.msg='Hit play again to start.';sync()}});
 if('mediaSession'in navigator)navigator.mediaSession.metadata=new MediaMetadata({title:`${song.name}: Tape ${LETTERS[i]}`,artist:shown?`${nice(tape(i).date)}, ${tape(i).venue}`:'First Last Best vote',artwork:[{src:'/icon-512.png',sizes:'512x512',type:'image/png'}]});
 sync()}
const pair=()=>round===1?[0,1]:[left,2];
const ready=()=>shown||pair().every(i=>players[i].heard>=HEAR);

function sync(){if(!main.querySelector('.tape'))return;
 for(const i of pair()){const el=main.querySelector(`[data-tape="${i}"]`),p=players[i],on=!p.a.paused&&!p.a.ended,len=Number.isFinite(p.a.duration)?p.a.duration:tape(i).secs;
  const b=el.querySelector('.tape-play');if(b.dataset.on!==String(on)){b.dataset.on=on;b.firstElementChild.outerHTML=on?PAUSE:PLAY;b.setAttribute('aria-label',`${on?'Pause':'Play'} Tape ${LETTERS[i]}`)}
  b.querySelector('span').textContent=`${clock(p.a.currentTime)} / ${clock(len)}`;
  const s=el.querySelector('input');s.max=Math.floor(len);if(!s.matches(':active'))s.value=p.a.currentTime;s.disabled=!p.a.readyState;s.setAttribute('aria-valuetext',`${clock(p.a.currentTime)} of ${clock(len)}`);
  const pick=el.querySelector('.pick'),todo=pair().filter(j=>players[j].heard<HEAR);pick.disabled=!ready();
  const text=ready()?`Tape ${LETTERS[i]} is better`:todo.includes(i)?(p.heard?`Keep listening: ${Math.ceil(HEAR-p.heard)}s`:todo.length===2?'Listen first':`Now hear Tape ${LETTERS[i]}`):`Now hear Tape ${LETTERS[todo[0]]}`;
  if(pick.textContent!==text)pick.textContent=text}
 const m=live===null?'':players[live].msg,s=main.querySelector('.status');if(s.textContent!==m)s.textContent=m}

function showRound(focus){
 const cards=pair().map((i,n)=>{const t=tape(i);return `<section class="tape ${n?'b':''}" data-tape="${i}" aria-label="Tape ${LETTERS[i]}"><button type="button" class="tape-play" aria-label="Play Tape ${LETTERS[i]}">${PLAY}<b>Tape ${LETTERS[i]}</b><span></span></button>
<div class="spine"><i${shown&&t.venue.length>22?' class="long"':''}>${shown?esc(`${nice(t.date)} - ${t.venue}`):`${esc(song.name)} - ???`}</i></div>
<input type="range" min="0" value="0" step="1" aria-label="Position in Tape ${LETTERS[i]}"><button type="button" class="pick"></button></section>`}).join('');
 main.innerHTML=`<p class="top"><span>This week’s vote</span><span>Round ${round} of 2</span></p><h1 tabindex="-1">The best ${esc(bare())}?</h1>
<p class="note">${round===1?(shown?'Play both, then pick the better one.':'No dates. Play both and pick the better one.'):`Tape ${LETTERS[left]} won. One more challenger.`}</p>
<div class="pair">${cards}</div><p class="status" role="status"></p><div class="links"><button type="button" class="link" id="dates">${shown?'Hide the dates':'I know my tapes. Show the dates'}</button></div>`;
 for(const i of pair()){const el=main.querySelector(`[data-tape="${i}"]`);el.querySelector('.tape-play').onclick=()=>toggle(i);el.querySelector('.pick').onclick=()=>choose(i);
  const s=el.querySelector('input');s.onchange=()=>{players[i].a.currentTime=Number(s.value);players[i].last=Number(s.value)}}
 $('#dates').onclick=()=>{shown=!shown;showRound()};
 sync();if(focus){main.querySelector('h1').focus({preventScroll:true});scrollTo(0,0)}}

function choose(i){if(!ready())return;
 if(round===1){round=2;left=i;players[i===0?1:0].a.pause();showRound(true);return}
 players.forEach(p=>p.a.pause());const pick=tape(i).date;store.set(key,{pick,sent:false});finish(pick,true)}

const ask=(path,opt={})=>fetch(API+path,{...opt,signal:AbortSignal.timeout(12000)}).then(async r=>({ok:r.ok,status:r.status,body:await r.json().catch(()=>null)}),()=>({ok:false,status:0}));
async function send(pick){let voter=store.get('id');if(!voter)store.set('id',voter=uuid());
 return ask('/vote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({band:song.band,song:song.id,pick,voter})})}
async function finish(pick,focus){
 let res=null,note='';const mine=store.get(key);
 const draw=()=>{const total=res?.total||0,show=total>=ENOUGH,tapes=[...song.tapes];if(show)tapes.sort((a,b)=>res.picks[b.date]-res.picks[a.date]);else tapes.sort((a,b)=>(b.date===pick)-(a.date===pick));
  main.innerHTML=`<p class="top"><span>This week’s vote</span><span>${show?`${total} votes`:'You picked'}</span></p><h1 tabindex="-1">${esc(nice(pick))}</h1><p class="note">is your best ${esc(bare())}. Here’s what you were hearing:</p>
${tapes.map(t=>{const pct=show?Math.round(res.picks[t.date]/total*100):0,l=order?LETTERS[order.indexOf(song.tapes.indexOf(t))]:'';return `<a class="row ${t.date===pick?'mine':''}" href="/show/${t.date}/">${show?`<span class="bar" style="width:${pct}%"></span>`:''}<b><span>${nice(t.date)}</span>${show?`<span>${pct}%</span>`:l?`<span>Tape ${l}</span>`:''}</b><small>${esc(t.venue)}</small>${t.date===pick?'<em>Your pick</em>':''}</a>`}).join('')}
<p class="box" role="status">${note}</p><div class="links"><button type="button" class="link" id="again">Vote again</button><a class="link" href="${esc(song.page)}">Every ${esc(song.name)}</a></div>`;
  $('#again').onclick=()=>{start(true)};$('#retry')?.addEventListener('click',()=>finish(pick,true))};
 if(!API){note='This is a test version. Your pick is saved on this device, but it isn’t being counted yet.';draw()}
 else{note=mine?.sent?'Getting the totals…':'Counting your vote…';draw();
  const now=key,r=mine?.sent?await ask(`/results?band=${song.band}&song=${song.id}`):await send(pick);
  if(now!==key||store.get(key)?.pick!==pick||main.querySelector('.tape'))return;
  if(r.ok){res=r.body;store.set(key,{pick,sent:true});note=res.total>=ENOUGH?'Your vote is in. A new song goes up Monday.':`Your vote is in. Totals show up once ${ENOUGH} people have voted. A new song goes up Monday.`}
  else if(r.status===429)note='There have been a lot of votes from your connection today, so this one wasn’t counted. Try again tomorrow.';
  else note=mine?.sent?'Your vote is in, but the totals didn’t load.':'Your vote didn’t go through. <button type="button" class="link" id="retry">Try again</button>';
  draw()}
 if(focus){main.querySelector('h1').focus({preventScroll:true});scrollTo(0,0)}}

function start(focus){order=shuffled();round=1;left=null;shown=false;makePlayers();showRound(focus)}
fetch('/vote/ballot.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw 0;return r.json()}).then(b=>{
 const want=new URLSearchParams(location.search).get('song'),week=Math.max(0,Math.floor((Date.now()-Date.parse(b.start))/6048e5));
 song=b.songs.find(s=>s.id===want)||b.songs[week%b.songs.length];key=song.band+'-'+song.id;
 document.title=`Vote: the best ${bare()} · First Last Best`;
 const mine=store.get(key);if(mine&&song.tapes.some(t=>t.date===mine.pick))finish(mine.pick);else start()
}).catch(()=>{main.innerHTML='<p class="note">This week’s vote didn’t load. Refresh the page to try again.</p>'});
