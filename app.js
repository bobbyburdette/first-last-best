'use strict';
const $=s=>document.querySelector(s), audio=$('#audio');
if(navigator.standalone||matchMedia('(display-mode: standalone)').matches)document.documentElement.classList.add('standalone');
let songs=[],selected=null,queue=[],playHistory=[],playing=null,playToken=0,shelfResuming=false;
const escapeHTML=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=d=>d?new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}):'Not verified';
const compactDate=d=>d?Number(d.slice(5,7))+'.'+Number(d.slice(8,10))+'.'+d.slice(2,4):'—';
const normalizeSearch=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
/* Real page addresses (tools/build_pages.py writes a crawlable page for each) */
const slug=n=>n.toLowerCase().replace(/&/g,' and ').replace(/['’.]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''),songPath=s=>`/song/${slug(s.name)}/`,showPath=d=>`/show/${d}/`,DAY_PATH='/this-day/';
const mdOf=d=>String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'),dayPath=md=>`/day/${md}/`,dayDate=md=>new Date(2024,Number(md.slice(0,2))-1,Number(md.slice(3))); // 2024 is a leap year, so Feb 29 works
const tracksFor=p=>p?.tracks?.length?p.tracks:p?.audio?[{url:p.audio,title:p.track||'',duration:p.duration}]:[];
const playable=p=>tracksFor(p).length>0;
const labels={first:'First documented',last:'Last documented',best:'HeadyVersion community favorite'};
const nowTypeLabel={first:'First documented',last:'Last documented',best:'The Best Version'};
/* A song without enough HeadyVersion votes gets its longest tape as the third card; it is never called Best elsewhere */
const isLongest=s=>s?.best?.sourceType==='longest';
/* The show a pick really happened at, for dates (this day, show pages, history marks): a documented first/last
   with no tape counts on its own date, not on the stand-in tape's */
const fanPick=(s,k)=>k==='best'&&isLongest(s)?null:(k!=='best'&&s[k]?.documented?{date:s[k].documented.date,venue:s[k].documented.venue.replace(/, (?=[^,]+, [^,]+$)/,' - ')}:s[k]);
function icon(name){return `<svg class="ui-icon" aria-hidden="true" focusable="false"><use href="#sketch-${name}"></use></svg>`}
const method=$('#method'),homescreen=$('#homescreen'),dialogs=[method,homescreen];let activeDialog=method,methodOpener=null,methodScroll=0,methodFallback=false;
function openMethod(opener,dlg=method){if(dialogs.some(d=>d.open))return;activeDialog=dlg;methodOpener=opener instanceof HTMLElement?opener:document.activeElement;methodScroll=window.scrollY;methodFallback=typeof dlg.showModal!=='function';if(methodFallback){dlg.setAttribute('open','');dlg.setAttribute('aria-modal','true');$('#method-backdrop').hidden=false;document.querySelectorAll('body > header, body > main, body > .player').forEach(el=>el.inert=true)}else dlg.showModal();document.body.style.top=`-${methodScroll}px`;document.body.classList.add('method-open');dlg.querySelector('.method-body').scrollTop=0;dlg.querySelector('h2').focus({preventScroll:true})}
function restoreMethod(){document.body.classList.remove('method-open');document.body.style.top='';$('#method-backdrop').hidden=true;document.querySelectorAll('body > header, body > main, body > .player').forEach(el=>el.inert=false);window.scrollTo(0,methodScroll);methodOpener?.focus({preventScroll:true})}
function closeMethod(){const dlg=activeDialog;if(!dlg.open)return;if(methodFallback){dlg.removeAttribute('open');dlg.removeAttribute('aria-modal');restoreMethod()}else {dlg.close();restoreMethod()}}
dialogs.forEach(dlg=>{dlg.addEventListener('cancel',e=>{e.preventDefault();closeMethod()});dlg.querySelector('.close').addEventListener('click',closeMethod)});
document.addEventListener('click',e=>{const trigger=e.target.closest('[data-open-method]');if(trigger){e.preventDefault();openMethod(trigger);return}const hs=e.target.closest('[data-open-homescreen]');if(hs){e.preventDefault();openMethod(hs,homescreen)}});
dialogs.forEach(dlg=>dlg.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();closeMethod()}if(e.key==='Tab'){const focusable=[...dlg.querySelectorAll('button,a[href],select,input,[tabindex="0"]')];const first=focusable[0],last=focusable.at(-1),title=dlg.querySelector('h2');if(e.shiftKey&&(document.activeElement===first||document.activeElement===title)){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}}));
/* when it really happened: the documented first or last show, even if the tape on the card is from another night */
const realDate=(s,k)=>(s[k]?.documented||s[k])?.date;
function filtered(){const q=$('#search').value.toLowerCase().replace(/[^a-z0-9]/g,'');return songs.filter(s=>[s.name,...(s.aliases||[])].some(n=>normalizeSearch(n).includes(q))).sort((a,b)=>{const mode=$('#sort').value;if(mode==='rank')return (a.rank??Infinity)-(b.rank??Infinity)||a.name.localeCompare(b.name);if(mode==='first')return (realDate(a,'first')||'9999').localeCompare(realDate(b,'first')||'9999')||a.name.localeCompare(b.name);return a.name.localeCompare(b.name)})}
function renderList(){const list=filtered();$('#rank-note').hidden=$('#sort').value!=='rank';const shows=showMatches();$('#count').textContent=shows?.length?`${list.length} ${list.length===1?'song':'songs'} · ${shows.length} ${shows.length===1?'show':'shows'}`:`${list.length} of ${songs.length} songs`;$('#songs').innerHTML=list.length||shows?.length?list.map(s=>`<button class="song-button ${s.kind==='sequence'?'sequence':''} ${selected===s?'active':''}" data-song="${escapeHTML(s.name)}" ${selected===s?'aria-current="true"':''}><span class="num">${$('#sort').value==='rank'?(s.rank?'#'+s.rank:'—'):String(list.indexOf(s)+1).padStart(2,'0')}</span><span class="song-name">${escapeHTML(s.kind==='sequence'?(s.short||s.name):s.name)}${s.kind==='sequence'?'<small class="sequence-tag">Live sequence</small>':''}${$('#sort').value==='first'?'<small class="live-count">'+(realDate(s,'first')?'Debut '+compactDate(realDate(s,'first')):'No verified date')+'</small>':''}</span>${selected===s?'<span class="arrow">'+icon('next')+'</span>':''}</button>`).join('')+showListHTML(shows):`<p class="empty">No match for “${escapeHTML($('#search').value.trim())}”. The site has ${songs.length} songs, including nearly every one the Dead played 10 or more times, and more can be added. <a class="request-link" href="${escapeHTML(requestHref($('#search').value.trim()))}">Request it</a></p>`;$('#songs').querySelectorAll('button').forEach(b=>b.onclick=()=>{if(b.dataset.show)showShow(b.dataset.show);else selectSong(b.dataset.song);if(matchMedia('(max-width:650px)').matches)$('#detail').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',block:'start'})})}
function tapeVariation(s,i){const seed=Array.from(s.name).reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,0);return {paper:(seed+i)%4,icon:i}}
let tapes={};
function tapeInfoHTML(p){const t=p?.identifier&&tapes[p.identifier];if(!t)return'';const bits=[t.kind,t.taper&&'Taped by '+t.taper,t.transfer&&'Transfer by '+t.transfer].filter(Boolean);const more=t.lineage||t.note;const url=p.recording||'https://archive.org/details/'+p.identifier;return `<div class="tape-info">${bits.length?`<p class="tape-line">${escapeHTML(bits.join(' · '))}</p>`:''}${more?`<details class="tape-notes"><summary>Tape notes</summary>${t.lineage?`<p><b>Lineage</b> ${escapeHTML(t.lineage)}</p>`:''}${t.note?`<p>“${escapeHTML(t.note)}”</p>`:''}<a href="${escapeHTML(url)}" target="_blank" rel="noopener">Full notes on archive.org ${icon('external')}</a></details>`:''}</div>`}
/* When the tape isn't the documented first (or last) show, that show has no tape: an asterisk on the cassette label
   and a margin note under it give the real date and its source */
function docNoteHTML(k,d){
 const label=d.kicker||(k==='first'?'First played':'Last played');
 const source=d.url?`<a href="${escapeHTML(d.url)}" target="_blank" rel="noopener">${escapeHTML(d.source||'Source')}</a>`:'';
 if(d.kicker){
  return `<p class="doc-note" role="note"><span class="doc-ast" aria-hidden="true">*</span><span>${escapeHTML(label)}: ${compactDate(d.date)}, ${escapeHTML(d.venue)}. ${escapeHTML(d.note||'No tape.')} ${source}</span></p>`;
 }
 const reason=d.note==='No tape survives.'?'No tape from that show':d.note||'No tape.';
 const venue=d.venue?`<span class="doc-note-venue"> · ${escapeHTML(d.venue)}</span>`:'';
 return `<p class="doc-note doc-note-documented" role="note">
  <span class="doc-note-summary"><strong>${label} <time datetime="${escapeHTML(d.date)}">${date(d.date)}</time></strong>${venue} · ${escapeHTML(reason)}</span>
  ${source}
 </p>`;
}
/* On phones the cards sit like tapes on a shelf (style.css, "Tape shelf"): tap the tape to play it, a bar shows its length
   next to the other two, and everything else is behind Details. On wider screens these extras are hidden */
const secs=d=>String(d||0).split(':').reduce((n,x)=>n*60+(Number(x)||0),0),tapeSecs=p=>tracksFor(p).reduce((n,t)=>n+secs(t.duration),0);
function shelfUnderHTML(s,k,p){const len=tapeSecs(p),max=Math.max(1,...['first','last','best'].map(x=>tapeSecs(s[x])));
 return `<div class="shelf-under"><span class="shelf-scale" aria-hidden="true">${len?`<span style="width:${(len/max*100).toFixed(1)}%"><i></i></span>`:''}</span><button type="button" class="shelf-more" aria-expanded="false" aria-controls="tape-${k}">Details</button></div>`}
/* A card's header: "The First" between two of its doodles (rose, skull, bolt), the song name below */
function bandHTML(label,k,song){const ico=`<span class="tb-ico tb-${k}" aria-hidden="true"></span>`;return `<div class="tape-band tb-${k}"><span class="tb-row">${ico}<b class="tape-band-title${label.length>12?' is-long':''}">${escapeHTML(label)}</b>${ico}</span><span class="tb-song"><span class="visually-hidden"> - </span>${escapeHTML(song)}</span></div>`}
function card(s,k,i){const variation=tapeVariation(s,i);const p=s[k];const hasAudio=playable(p);const location=p?.venue?.split(' - ')||[];const venue=p?.venueName||location[0]||'No verified selection';const city=p?.city||location.slice(1).join(' · ');let note=p?.documented&&k!=='best'?`${k==='first'?'Earliest':'Latest'} surviving tape of ${s.short||s.name}.`:k==='best'&&isLongest(s)?p.note:k==='best'?(p?.sourceType==='headyversion'?`${p.votes} HeadyVersion votes · Checked ${date(p.checkedAt)}. ${p.ties?.length?'Tied for the top vote with '+p.ties.map(t=>date(t.date)).join(', ')+'. Displaying the first entry listed.':(p.note||(s.kind==='sequence'?'Highest-voted complete sequence.':'Highest-voted entry in this song category.'))}`:'Best not yet verified.'):(p?.note||'Earliest concert listing in source; early histories may be incomplete.');if(k==='last'&&!p?.documented)note=p?.note||'Last concert listing with the original Grateful Dead.';if(s.kind==='sequence'&&k==='first')note=p?.note||'First documented complete sequence.';if(s.researchPending&&k!=='best')note='Performance details and recordings have not been verified yet.';if(p?.combined&&s.kind!=='sequence'&&/>\s*\S/.test(p.track))note+=' This track includes both songs: '+p.track.replace(/\s*-*>+\s*/g,' > ')+(/[?!.]$/.test(p.track)?'':'.');if(s.kind==='sequence'&&hasAudio)note+=` Plays the full sequence · ${p.tracks.length} recording ${p.tracks.length===1?'track':'tracks'}.`;if(p?.date&&!hasAudio)note+=' No complete matched tape found for this date.';
if(k==='best'&&p?.sequence)note+=' Votes here are for the individual-song category; the sequence has a separate ranking.';
const runnerEmptyHTML='<span class="runner runner-empty" aria-hidden="true"><span class="runner-spine runner-spine-scratched"></span><span class="runner-votes">Missing Tape</span></span>';
const paperColors=['#fffdf2','#e9f0da','#f7e0e0','#f8edc7'];
const runnersUpHTML=k==='best'&&p?.runnersUp?.length?`<div class="runners-up"><p class="runners-label">Next 2 favs</p><div class="runners-row">${p.runnersUp.map((r,ri)=>{const paper=paperColors[tapeVariation(s,3+ri).paper];return r.audio?`<button type="button" class="runner" data-play-runner="${ri}" aria-label="Play ${escapeHTML(r.venue)}, ${date(r.date)}, ${r.votes} votes"><span class="runner-spine"><span class="runner-spine-paper" style="background-color:${paper}"><span class="runner-spine-date">${compactDate(r.date)}</span></span></span><span class="runner-votes"><b>${r.votes}</b> votes</span></button>`:`<a class="runner" href="${escapeHTML(r.headyHref)}" target="_blank" rel="noopener" aria-label="Open ${escapeHTML(r.venue)} on HeadyVersion, ${date(r.date)}, ${r.votes} votes"><span class="runner-spine"><span class="runner-spine-paper" style="background-color:${paper}"><span class="runner-spine-date">${compactDate(r.date)}</span></span></span><span class="runner-votes"><b>${r.votes}</b> votes</span></a>`;}).join('')}${p.runnersUp.length<2?runnerEmptyHTML:''}</div></div>`:'';
const actions=`<div class="tape-actions"><button data-play="${k}" ${hasAudio?'':'disabled'} aria-label="${hasAudio?'Play':'Audio unavailable for'} ${labels[k]} ${escapeHTML(s.name)}">${hasAudio?icon('play')+(s.kind==='sequence'?' Play sequence':' Play Song'):!p?.date?'Not yet verified':s.researchPending&&k!=='best'?'Research pending':'No matched tape'}</button>${hasAudio&&p?.identifier?`<button data-play-show="${k}" aria-label="Play Full Show ${escapeHTML(venue)}, ${date(p.date)}">${icon('play')} Play Full Show</button>`:''}</div>`;
return `<article class="tape ${k} paper-${variation.paper}${hasAudio?'':' is-unavailable'}" data-k="${k}"><div class="shelf">${bandHTML(p?.label||['The First','The Last',isLongest(s)?'The Longest':'The Best'][i],k,s.short||s.name)}<div class="cassette-spine"${hasAudio?` data-play="${k}"`:''}><div class="spine-paper"><div class="spine-writing"><h3 class="venue" title="${escapeHTML(venue)}"><time datetime="${p?.date||''}" title="${date(p?.date)}">${p?.date?compactDate(p.date):'?.?.??'}</time><span aria-hidden="true"> - </span>${escapeHTML(venue)}${p?.documented&&k!=='best'?'<span class="doc-mark" aria-hidden="true">*</span>':''}</h3></div><span class="spine-icon icon-${variation.icon}" role="img" aria-label="Grateful Dead ${['rose','skull','lightning bolt'][variation.icon]} sketch"></span></div></div><span class="shelf-ico" aria-hidden="true">${hasAudio?icon('play'):''}</span><span class="shelf-time"${hasAudio?' aria-hidden="true"':''}>${hasAudio?'':'No tape'}</span>${hasAudio?`<button type="button" class="shelf-hit" data-shelf="${k}"></button>`:''}</div>${shelfUnderHTML(s,k,p)}${p?.documented&&k!=='best'?docNoteHTML(k,p.documented):''}${p?.unconfirmed&&k!=='best'?docNoteHTML(k,{...p.unconfirmed,kicker:k==='first'?'Listed earlier':'Listed later'}):''}<div class="tape-body" id="tape-${k}">${city?`<p class="city">${escapeHTML(city)}</p>`:''}${actions}<p class="tape-note">${escapeHTML(note)}</p>${tapeInfoHTML(p)}<div class="source-links">${k==='best'&&p?.sequence?`<a href="${escapeHTML(p.sequence.source)}" target="_blank" rel="noopener">Sequence ranking ${icon('external')}</a>`:''}${p?.date?`<a href="${showPath(p.date)}" data-show-link="${p.date}">Setlist</a>`:p?.source&&k!=='best'?`<a href="${escapeHTML(p.source)}" target="_blank" rel="noopener">${p.sourceLabel||'Setlist'} ${icon('external')}</a>`:''}${k==='best'&&!isLongest(s)&&p?.source?`<a class="vote-link" href="${escapeHTML(p.source)}" target="_blank" rel="noopener">Not your favorite? Vote at HeadyVersion ${icon('external')}</a>`:''}${p?.additionalSource?`<a href="${escapeHTML(p.additionalSource)}" target="_blank" rel="noopener">Date dispute ${icon('external')}</a>`:''}${p?.recording?`<a href="${escapeHTML(p.recording)}" target="_blank" rel="noopener">Recording ${icon('external')}</a>`:p?.archiveSearch?`<a href="${escapeHTML(p.archiveSearch)}" target="_blank" rel="noopener">Search tapes ${icon('external')}</a>`:''}</div>${runnersUpHTML}</div></article>`}
const requestHref=q=>{const to=['mountaineerbob','gmail.com'].join('@');const body=`Song I'd like added: ${q||''}\n\nWhy it belongs (optional):\n`;return 'mailto:'+to+'?subject='+encodeURIComponent('Song request for First Last Best'+(q?': '+q:''))+'&body='+encodeURIComponent(body)};
$('#request-song').href=requestHref('');$('#request-song-modal').href=requestHref('');
const reportHref=name=>{const to=['mountaineerbob','gmail.com'].join('@');const body=`Song: ${name}\nPage: https://firstlastbest.com/#${encodeURIComponent(name)}\n\nWhich card (The First, The Last, or The Best)?\n\nWhat's wrong, and what should it say?\n\nA link to a source, if you have one:\n`;return 'mailto:'+to+'?subject='+encodeURIComponent('Mistake on First Last Best: '+name)+'&body='+encodeURIComponent(body)};

let tracking=false;function track(path,title){if(!tracking)return;try{window.goatcounter?.count?.({path,title,event:true})}catch{}}
function creditsHTML(s){const c=s.credits;if(!c?.writers)return '';const m=(c.release||'').match(/^(.*), (\d{4})$/);
 return `<p class="song-credits">Written by ${escapeHTML(c.writers.replace(/\s*\/\s*/g,', '))}${m?` <span aria-hidden="true">/</span> First released on <i>${escapeHTML(m[1])}</i>, <span class="nw">${m[2]}`:'<span class="nw">'} <a href="${escapeHTML(c.source)}" target="_blank" rel="noopener" aria-label="Credits source: Grateful Dead Family Discography">${icon('external')}</a></span></p>`}
function selectSong(name,updateURL=true){const s=songs.find(s=>s.name===name);if(!s)return false;const dsb=$('#day-shows-box');if(dsb){dsb.hidden=true;dsb.innerHTML=''}document.body.classList.remove('is-day');selected=s;renderList();$('#detail').innerHTML=`<div class="song-top"><div><p class="song-kicker">THE GRATEFUL DEAD</p><h2 class="detail-title">${escapeHTML(s.name)}</h2><p class="song-meta">${realDate(s,'first')?.slice(0,4)||'?'}—${realDate(s,'last')?.slice(0,4)||'?'} <span aria-hidden="true">/</span> ${s.kind==='sequence'?'Complete live sequence':s.played?s.played+(s.played===1?' show':' shows'):s.teased?'Teased '+s.teased+' times':s.first?.label?.includes('Tease')?'Teased, never played in full':'Performance research pending'}</p><p class="song-links">${s.kind==='sequence'?`<a href="${escapeHTML(s.history)}" target="_blank" rel="noopener">Sequence ranking ${icon('external')}</a>`:`<button type="button" class="history-jump" id="history-jump" hidden>History${icon('next')}</button>`}${s.lyrics?`<a href="${escapeHTML(s.lyrics)}" target="_blank" rel="noopener" aria-label="Lyrics on dead.net">Lyrics${icon('external')}</a>`:''}</p>${creditsHTML(s)}</div></div><div class="cards">${['first','last','best'].map((k,i)=>s[k]||k!=='best'?card(s,k,i):'').join('')}</div><section class="plays" id="plays" aria-label="Every ${escapeHTML(s.name)}" hidden></section><p class="caveat">${s.kind==='sequence'?'First and last refer to the complete sequence in order, not the individual songs. “Best” uses HeadyVersion’s separate sequence ranking.':(!s.best?'First and last are documented dates, not always surviving tapes. This song was only ever teased, so it has no best or longest version.':isLongest(s)?'First and last are documented dates, not always surviving tapes. This song doesn’t have enough HeadyVersion votes yet to name a fan favorite, so the third tape is its longest version on tape.':'First and last are documented dates, not always surviving tapes. “Best” follows HeadyVersion’s individual-song votes. Linked sequence rankings are separate.')} Votes are a dated snapshot, not a universal verdict. <button type="button" id="explain" data-open-method aria-haspopup="dialog" aria-controls="method">How picks work ${icon('info')}</button></p><p class="caveat report-line">Something wrong? <a class="report-link" href="${escapeHTML(reportHref(s.name))}">Report a mistake</a></p>`;$('#detail').querySelectorAll('[data-play]').forEach(b=>b.onclick=()=>{queue=[];playHistory=[];play(s,b.dataset.play)});$('#detail').querySelectorAll('[data-play-show]').forEach(b=>b.onclick=()=>openShow(s[b.dataset.playShow].date,true,true));$('#detail').querySelectorAll('[data-show-link]').forEach(a=>a.onclick=e=>{if(e.metaKey||e.ctrlKey||e.shiftKey)return;e.preventDefault();openShow(a.dataset.showLink,true)});$('#detail').querySelectorAll('[data-play-runner]').forEach(b=>b.onclick=()=>{queue=[];playHistory=[];const ri=Number(b.dataset.playRunner);play(s,'best',0,null,null,s.best.runnersUp[ri])});wireShelf(s);fillPlays(s);if(updateURL)history.replaceState(null,'',songPath(s));track('song/'+s.name,s.name);return true}
async function play(s,k,part=0,tracksOverride=null,showMeta=null,perfOverride=null){
 const p=perfOverride||s[k],tracks=tracksOverride||tracksFor(p);if(!tracks[part])return;if(part===0&&!shelfResuming)track('play/'+s.name+'/'+k,s.name+' · '+k);
 const token=++playToken;$('.player').classList.remove('is-idle');audio.pause();playing={s,k,part,tracks,show:showMeta,perf:perfOverride};$('#resume')?.remove();
 if(showMeta){
  nowLink('Full show',p.date,showPath(p.date),()=>backToShow(p.date));$('#now-title').textContent=String(tracks[part].title).replace(/\s*-*>\s*$/,'');
  $('#now-date').textContent=`${showMeta.venue} · Track ${part+1}/${tracks.length}`;
 }else{
  nowLink(perfOverride?'Fan favorite':p.label||(k==='best'&&isLongest(s)?'The Longest':{first:'The First',last:'The Last',best:'The Best'}[k]),p.date,songPath(s),()=>backToSong(s,k));$('#now-title').textContent=s.name;
  const where=p.venueName||(p.venue||'').split(' - ')[0];
  $('#now-date').textContent=[where,tracks.length>1?`${part+1}/${tracks.length}: ${tracks[part].title}`:(p.duration||'').replace(/^0(\d:)/,'$1')].filter(Boolean).join(' · ');
 }
 $('#player-status').textContent='Loading tape…';
 retryState=0;audio.src=tracks[part].url;spotAt=0;saveSpot();
 syncTrackNav();setLockScreen(p,tracks[part],showMeta,s);
 try{await audio.play();if(token===playToken)$('#player-status').textContent=''}
 catch(e){if(token!==playToken)return;if(e.name!=='NotAllowedError'&&retryTape())return;$('#player-status').textContent=e.name==='NotAllowedError'?'Tap Play on the player to continue.':'Tape didn’t load. Hit play again: that usually does it.';if(e.name!=='NotAllowedError'){queue=[];playHistory=[]}}
}
function advanceTape(){
 if(playing&&playing.part+1<playing.tracks.length){play(playing.s,playing.k,playing.part+1,playing.tracks,playing.show,playing.perf);return}
 goNext();
}
function goNext(){
 if(!queue.length){clearSpot();{const st=$('#player-status');st.textContent='End of tape.';setTimeout(()=>{if(st.textContent==='End of tape.')st.textContent=''},5000)}syncTrackNav();return}
 if(playing)playHistory.push({s:playing.s,k:playing.k});
 const next=queue.shift();play(next.s,next.k);
}
function goPrev(){
 if(!playHistory.length)return;
 if(playing)queue.unshift({s:playing.s,k:playing.k});
 const prev=playHistory.pop();play(prev.s,prev.k);
}
function stepTrack(delta){
 if(!playing)return;
 const dest=playing.part+delta;
 if(dest>=0&&dest<playing.tracks.length){play(playing.s,playing.k,dest,playing.tracks,playing.show,playing.perf);return}
 if(delta>0)goNext();else goPrev();
}
function syncTrackNav(){
 const hasNext=!!playing&&(playing.part+1<playing.tracks.length||queue.length>0);
 const hasPrev=!!playing&&(playing.part>0||playHistory.length>0);
 const show=hasNext||hasPrev;
 $('#track-prev').hidden=$('#track-next').hidden=!show;
 if(show){$('#track-prev').disabled=!hasPrev;$('#track-next').disabled=!hasNext}
}
function showTracksFromMeta(meta,identifier){
 let files=(meta.files||[]).filter(f=>/\.mp3$/i.test(f.name||''));
 const plain=files.filter(f=>!/_vbr\.mp3$/i.test(f.name));
 if(plain.length)files=plain;
 files=files.map(f=>({...f,n:parseInt((f.track||'').match(/\d+/)?.[0]||'',10)}))
   .sort((a,b)=>(Number.isFinite(a.n)?a.n:1e6)-(Number.isFinite(b.n)?b.n:1e6)||a.name.localeCompare(b.name));
 return files.map(f=>({url:`https://archive.org/download/${identifier}/${encodeURIComponent(f.name)}`,title:f.title||f.name.replace(/\.mp3$/i,''),duration:f.length||null}));
}
async function playShow(s,k,startAt=0,known=null){
 const p=s[k];if(!p?.identifier)return;
 queue=[];playHistory=[];const token=++playToken;playing=null;
 $('.player').classList.remove('is-idle');audio.pause();audio.removeAttribute('src');audio.load();
 const loc=(p.venue||'').split(' - '),venue=p.venueName||loc[0]||'Unknown venue';
 nowLink('Full show',p.date,showPath(p.date),()=>backToShow(p.date));$('#now-title').textContent=venue;$('#now-date').textContent='Loading the whole show…';
 $('#player-status').textContent='Loading the whole show…';
 syncTrackNav();
 let tracks=null;
 try{
  tracks=known||await archiveTracks(p.identifier);
 }catch(e){tracks=null}
 if(token!==playToken)return;
 if(!tracks||!tracks.length){$('#player-status').textContent='Could not load the whole show. Try “Open recording”.';return}
 play(s,k,startAt,tracks,{venue});
}
/* A tape stuck buffering usually starts again with pause and play; say so after 12 seconds */
/* archive.org tapes often fail or stall once and then play fine, so the player quietly retries one time
   (reloading at the same spot) before asking the listener to hit play */
let retryState=0; // 0 not tried yet, 1 retrying, 2 already retried this track
function retryTape(){
 if(retryState===1)return true;if(retryState===2||!playing)return false;
 retryState=1;const tok=playToken,src=audio.src,at=audio.currentTime||0;$('#player-status').textContent='Reconnecting to the tape…';
 setTimeout(async()=>{if(tok!==playToken)return;
  if(at)audio.addEventListener('loadedmetadata',()=>{try{audio.currentTime=at}catch{}},{once:true});
  audio.src=src;
  try{await audio.play();if(tok===playToken)$('#player-status').textContent=''}
  catch{if(tok===playToken)$('#player-status').textContent='Tape didn’t load. Hit play again: that usually does it.'}
  finally{if(tok===playToken)retryState=2}},1500);
 return true}
let stallTimer=0;const clearStall=()=>clearTimeout(stallTimer);
audio.addEventListener('playing',()=>{clearStall();$('#player-status').textContent=''});
audio.addEventListener('waiting',()=>{$('#player-status').textContent='Buffering…';clearStall();stallTimer=setTimeout(()=>{if(!audio.paused&&audio.readyState<3&&!retryTape())$('#player-status').textContent='Still buffering. Hit pause, then play again: that usually does it.'},12000)});
audio.addEventListener('pause',clearStall);audio.addEventListener('emptied',clearStall);
audio.addEventListener('error',()=>{if(retryTape())return;$('#player-status').textContent='Tape didn’t load. Hit play again: that usually does it.';queue=[];playHistory=[]});
audio.addEventListener('ended',advanceTape);
$('#sort').addEventListener('change',()=>{renderList();$('#songs').scrollTop=0});
$('#search').addEventListener('input',renderList);
// Count what kind of search people run (song, full date, month-day, year, state or place), never what they typed.
let searchTimer=0,lastSearch='';$('#search').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{const q=$('#search').value.trim();if(q.length<2)return;const pq=parseShowQuery(q),kind=pq?Object.keys(pq)[0]:'song';if(kind===lastSearch)return;lastSearch=kind;track('search/'+kind,'Search: '+kind)},1500)});$('#search').addEventListener('keydown',e=>{if(e.key!=='Enter')return;const sh=showMatches();if(filtered().length)selectSong(filtered()[0].name);else if(sh?.length)showShow(sh[0].d);else return;setHeads();$('#detail .detail-title').setAttribute('tabindex','-1');$('#detail .detail-title').focus()});
/* The home page on phones opens on one well-known song a day, tapes first. Every song here needs three different, complete tapes */
const FEATURED=["Althea","Eyes Of The World","Sugaree","Jack Straw","Morning Dew","Shakedown Street","Bertha","Stella Blue","Bird Song","Deal","Scarlet Begonias","Wharf Rat","Friend Of The Devil","Estimated Prophet","Row Jimmy","Dark Star","Franklin's Tower","Loser","Ripple","Playin' In The Band","Brokedown Palace","He's Gone","Fire On The Mountain","Sugar Magnolia","Not Fade Away","Mississippi Half-Step","Ramble On Rose","Tennessee Jed","Touch Of Grey","Cassidy"];
const phoneHome=matchMedia('(max-width:650px)');let homeSong=null;
function homePick(){
 if(!phoneHome.matches)return songs[Math.floor(Math.random()*songs.length)].name;
 const list=FEATURED.filter(n=>songs.some(s=>s.name===n)),now=new Date();
 return homeSong||(homeSong=list[Math.floor(Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())/864e5)%list.length])}
function routeFromURL(initial){
 let p=location.pathname,h='';try{h=decodeURIComponent(location.hash.slice(1))}catch{}
 if(h){const s=songs.find(x=>x.name===h),np=h==='this-day'?DAY_PATH:h.startsWith('show-')?showPath(h.slice(5)):s?songPath(s):null;if(np){history.replaceState(null,'',np);p=np}}
 const m=p.match(/^\/(song|show|day)\/([^/]+)\/?$/),random=()=>songs[Math.floor(Math.random()*songs.length)].name;
 if(initial&&(p===DAY_PATH||m?.[1]==='show'||m?.[1]==='day')){selectSong(random(),false);selected=null}
 if(p===DAY_PATH)return showThisDay(new Date(),false);
 if(m?.[1]==='day'&&/^\d\d-\d\d$/.test(m[2]))return showThisDay(dayDate(m[2]),false);
 if(m?.[1]==='show')return openShow(m[2],false).then(ok=>{if(!ok)history.replaceState(null,'','/')});
 const s=m?.[1]==='song'&&songs.find(x=>slug(x.name)===m[2]);
 if(s)return selectSong(s.name,false);
 if(p!=='/')history.replaceState(null,'','/');
 selectSong((initial||phoneHome.matches?null:dayReturn||selected)?.name||homePick(),false);
}
window.addEventListener('popstate',()=>routeFromURL(false));
/* The logo goes home without reloading the page, so whatever is playing keeps playing */
document.querySelector('a.brand')?.addEventListener('click',e=>{if(e.metaKey||e.ctrlKey||e.shiftKey||e.button)return;e.preventDefault();const q=$('#search');if(q&&q.value){q.value='';renderList()}history.pushState(null,'','/');selectSong(homePick(),false);window.scrollTo(0,0)});window.addEventListener('hashchange',()=>routeFromURL(false));
Promise.all([fetch('/songs.json?v=69').then(r=>{if(!r.ok)throw Error('Collection unavailable');return r.json()}),fetch('/tapes.json?v=15').then(r=>r.ok?r.json():{}).catch(()=>({}))]).then(([data,t])=>{tapes=t||{};songs=data;routeFromURL(true);offerResume();tracking=true;if(document.modelContext?.registerTool){try{Promise.resolve(document.modelContext.registerTool({name:'select_grateful_dead_song',title:'Select a Grateful Dead song',description:'Search the collection and open one song’s first, last and HeadyVersion-favorite performances. Does not start audio.',inputSchema:{type:'object',properties:{name:{type:'string'}},required:['name'],additionalProperties:false},annotations:{readOnlyHint:false},execute(input){if(!input||typeof input.name!=='string')throw Error('A song name is required');const s=songs.find(s=>s.name.toLowerCase()===input.name.toLowerCase());if(!s)throw Error('Song not in this collection');$('#search').value='';selectSong(s.name);return {name:s.name,performances:['first','last','best'].map(k=>({type:k,date:s[k]?.date,playable:playable(s[k])}))}}})).catch(()=>{})}catch{}}}).catch(()=>{$('#detail').innerHTML='<h2>The tapes didn’t load.</h2><p>Please reload to try again.</p>';$('#songs').innerHTML='';$('#count').textContent='Collection unavailable'});

const toggle=$('#audio-toggle'),seek=$('#audio-seek'),mute=$('#audio-mute');
const clock=n=>Number.isFinite(n)?`${Math.floor(n/60)}:${String(Math.floor(n%60)).padStart(2,'0')}`:'0:00';
let scrubbing=false;
function syncAudio(){toggle.disabled=!audio.getAttribute('src');toggle.innerHTML=icon(audio.paused?'play':'pause');toggle.setAttribute('aria-label',audio.paused?'Play audio':'Pause audio');const duration=audio.duration;seek.disabled=!Number.isFinite(duration)||duration<=0;seek.max=seek.disabled?100:duration;if(!scrubbing)seek.value=audio.currentTime||0;seek.setAttribute('aria-valuetext',`${clock(audio.currentTime)} of ${clock(duration)}`);$('#audio-elapsed').textContent=clock(scrubbing?seek.value:audio.currentTime);$('#audio-duration').textContent=clock(duration);mute.innerHTML=icon(audio.muted?'mute':'volume');mute.setAttribute('aria-label',audio.muted?'Unmute audio':'Mute audio');document.querySelectorAll('.audio-controls input[type=range]').forEach(i=>i.style.setProperty('--p',(i.max-i.min?(i.value-i.min)/(i.max-i.min)*100:0)+'%'))}
toggle.addEventListener('click',async()=>{if(audio.paused){try{await audio.play()}catch{$('#player-status').textContent='Tape didn’t load. Hit play again: that usually does it.'}}else audio.pause()});
seek.addEventListener('pointerdown',()=>scrubbing=true);
seek.addEventListener('input',()=>{$('#audio-elapsed').textContent=clock(Number(seek.value));if(Number.isFinite(audio.duration))audio.currentTime=Number(seek.value)});
const endScrub=()=>{scrubbing=false;syncAudio()};
seek.addEventListener('pointerup',endScrub);
seek.addEventListener('pointercancel',endScrub);
seek.addEventListener('keyup',endScrub);
seek.addEventListener('blur',endScrub);
mute.addEventListener('click',()=>{audio.muted=!audio.muted;syncAudio()});
$('#track-prev').addEventListener('click',()=>stepTrack(-1));
$('#track-next').addEventListener('click',()=>stepTrack(1));
$('#audio-volume').addEventListener('input',e=>{audio.volume=Number(e.target.value);audio.muted=audio.volume===0;syncAudio()});

['loadedmetadata','durationchange','timeupdate','play','pause','ended','emptied','volumechange','loadstart'].forEach(name=>audio.addEventListener(name,syncAudio));
audio.controls=false;$('.audio-controls').hidden=false;syncAudio();
function reservePlayerSpace(){document.documentElement.style.setProperty('--player-space',`${Math.ceil($('.player').getBoundingClientRect().height)+32}px`)}
if(typeof ResizeObserver==='function')new ResizeObserver(reservePlayerSpace).observe($('.player'));
window.addEventListener('resize',reservePlayerSpace);reservePlayerSpace();

/* This day in Dead history */
const kindLabel={first:'The First',last:'The Last',best:'The Best'},DAY_CAP=5;
function dayEntries(now){
 const md=d=>String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
 const all=[];
 songs.forEach(s=>['first','last','best'].forEach((k,ki)=>{const p=fanPick(s,k);if(p?.date)all.push({s,k,ki,p,md:p.date.slice(5,10)})}));
 const on=d=>all.filter(e=>e.md===md(d)).map(e=>({...e,off:0}));
 const found=on(now);
 let next=null;
 for(let o=1;o<=366&&!next;o++){const d=new Date(now.getFullYear(),now.getMonth(),now.getDate()+o),f=on(d);if(f.length)next={date:d,off:o,found:f}}
 return {found,next};
}
function dayGroups(found){
 const g=new Map();
 found.forEach(e=>{
  const loc=(e.p.venue||'').split(' - '),key=e.p.date;
  if(!g.has(key))g.set(key,{date:e.p.date,off:e.off,venue:e.p.venueName||loc[0],city:e.p.city||loc.slice(1).join(' · '),items:[]});
  g.get(key).items.push(e);
 });
 return [...g.values()].map(x=>({...x,items:x.items.sort((a,b)=>a.ki-b.ki||a.s.name.localeCompare(b.s.name))}))
  .sort((a,b)=>Math.abs(a.off)-Math.abs(b.off)||a.off-b.off||a.date.localeCompare(b.date));
}
let dayYear=new Date().getFullYear(),dayIsToday=true,dayMd=null;
const yearsAgoLabel=d=>{const n=dayYear-Number(d.slice(0,4));return n>0?`${n} ${n===1?'year':'years'} ago${dayIsToday?' today':''}`:'Today'};
function nextUpHTML(next,empty){
 const when=next.date.toLocaleDateString('en-US',{month:'long',day:'numeric'});
 const head=next.off===1?`Tomorrow, ${when}`:`Next up: ${when}, in ${next.off} days`;
 const items=[...next.found].sort((a,b)=>a.ki-b.ki||a.s.name.localeCompare(b.s.name));
 const names=items.slice(0,4).map(e=>`${escapeHTML(e.s.short||e.s.name)} (${(e.p?.label||kindLabel[e.k]).replace('The ','')})`);
 const more=items.length-names.length;
 const list=names.length>1?names.slice(0,-1).join(', ')+(more>0?', ':' and ')+names[names.length-1]:names[0];
 return `<aside class="day-next${empty?' is-lead':''}"><h3>${escapeHTML(head)}</h3><p>${list}${more>0?` and ${more} more`:''}.</p></aside>`;
}
function dayTapeHTML(e,gi,i,cap=DAY_CAP){
 const ok=playable(e.p),paper=tapeVariation(e.s,e.ki).paper,label=e.label||(e.p?.label||kindLabel[e.k]);
 const venue=e.p.venueName||(e.p.venue||'').split(' - ')[0];
 return `<div class="day-row ${e.k} paper-${paper}${i>=cap?' day-extra':''}" ${i>=cap?'hidden':''}>${bandHTML(label,e.k,e.s.short||e.s.name)}<button type="button" class="day-spine" data-day-play="${gi}:${i}" ${ok?'':'disabled'} tabindex="-1" aria-hidden="true"><span class="cassette-spine"><span class="spine-paper"><span class="spine-writing"><span class="venue"><time datetime="${e.p.date}">${compactDate(e.p.date)}</time><span aria-hidden="true"> - </span>${escapeHTML(venue)}</span></span><span class="spine-icon icon-${e.ki}" aria-hidden="true"></span></span></span></button><div class="day-actions"><button type="button" class="day-play" data-day-play="${gi}:${i}" ${ok?'':'disabled'}>${ok?icon('play')+(e.s.kind==='sequence'?' Play sequence':' Play Song'):'No matched tape'}</button>${ok&&e.p.identifier?`<button type="button" class="day-play-show" data-day-play-show="${gi}:${i}">${icon('play')} Play Full Show</button>`:''}<button type="button" class="day-open" data-day-open="${gi}:${i}">Open song</button></div></div>`;
}
function ticketDate(iso){const dt=new Date(iso+'T12:00:00Z'),[y,m,d]=iso.split('-'),o=k=>dt.toLocaleDateString('en-US',{[k]:'short',timeZone:'UTC'}).toUpperCase();return {code:'GD'+y.slice(2)+m+d,line:`${o('weekday')} ${o('month')} ${Number(d)} ${y}`,short:`${Number(m)}/${Number(d)}/${y.slice(2)}`}}
function stripHTML(g){
 const t={first:0,last:0,best:0};g.items.forEach(e=>t[e.k]++);const td=ticketDate(g.date),n=dayYear-Number(g.date.slice(0,4));
 return `<button type="button" class="tk-strip" data-show-open="${g.date}" aria-label="Open the ${escapeHTML(date(g.date))} show at ${escapeHTML(g.venue)}"><span class="tk-strip-stub" aria-hidden="true"><span>${td.code}</span><span class="doodle d-${['first','last','best'].indexOf(g.items[0].k)}"></span></span><span class="tk-strip-body"><span class="tk-strip-venue">${escapeHTML(g.venue)}</span><span class="tk-strip-city">${escapeHTML(g.city)}</span><span class="tk-strip-date">${td.line}</span></span><span class="tk-strip-side"><span class="tk-strip-ago"><b>${n}</b> YRS AGO</span><span class="ticket-tally">${TALLY.filter(([k])=>t[k]).map(([k,l])=>`<span class="tally ${k}"><b>${t[k]}</b>${l}</span>`).join('')}</span></span><span class="tk-strip-go" aria-hidden="true">${icon('next')}</span></button>`;
}
function dayGroupHTML(g,gi){
 const nPlay=g.items.filter(e=>playable(e.p)).length,extra=g.items.length-DAY_CAP;
 return `<section class="day-group">${stripHTML(g)}${nPlay>1?`<div class="day-group-head"><button type="button" class="day-play-all" data-day-all="${gi}">${icon('play')} Play all ${nPlay}</button></div>`:''}${g.items.map((e,i)=>dayTapeHTML(e,gi,i)).join('')}${extra>0?`<button type="button" class="day-more" data-day-more="${gi}" aria-expanded="false">Show ${extra} more</button>`:''}</section>`;
}
let showsData=null;
async function loadShows(){if(showsData)return showsData;try{const r=await fetch('/shows.json?v=20');if(!r.ok)throw Error('shows unavailable');showsData=await r.json()}catch{return []}return showsData}
function pipsOn(d){const t={first:0,last:0,best:0};songs.forEach(s=>['first','last','best'].forEach(k=>{if(fanPick(s,k)?.date===d)t[k]++}));const ks=Object.keys(t).filter(k=>t[k]);return ks.length?`<span class="show-pips" aria-label="${ks.map(k=>t[k]+' '+k).join(', ')}">${ks.map(k=>`<i class="pip ${k}">${t[k]}</i>`).join('')}</span>`:''}
function dayShowsHTML(list){
 const cap=list.length<=8?list.length:6,extra=list.length-cap;
 const yrs=list.length>1?`${list[0].d.slice(0,4)} to ${list[list.length-1].d.slice(0,4)}`:list[0].d.slice(0,4);
 return `<h3 class="day-section-title">Shows on this day</h3><p class="day-shows-sub">${list.length} ${list.length===1?'show':'shows'} in the Dead’s touring history, ${yrs}.</p><ul class="day-show-list">${list.map((e,i)=>`<li class="day-show${i>=cap?' day-show-extra':''}" ${i>=cap?'hidden':''}><button type="button" class="day-show-info" data-show-open="${e.d}"><span class="day-show-year">${e.d.slice(0,4)}${pipsOn(e.d)}</span><span class="day-show-venue">${escapeHTML(e.v)}</span><span class="day-show-city">${escapeHTML([e.c,yearsAgoLabel(e.d)].filter(Boolean).join(' · '))}</span></button>${e.id?`<button type="button" class="day-show-play" data-show-play="${i}">${icon('play')} Play Full Show</button>`:'<span class="day-show-play no-tape">No tape</span>'}</li>`).join('')}</ul>${extra>0?`<button type="button" class="day-more" data-shows-more aria-expanded="false">Show ${extra} more</button>`:''}<p class="caveat">Every public show <a href="https://jerrybase.com/" target="_blank" rel="noopener">JerryBase</a> lists for this date. Tapes stream from the Internet Archive.</p>`;
}
/* Songs played on this date in any year (/day/MM-DD/played.json from tools/build_pages.py); tap one to open its song page */
async function fillDayPlayed(md){
 let list=null;try{const r=await fetch(`/day/${md}/played.json`);if(r.ok)list=await r.json()}catch{}
 const d=$('#detail'),cav=d?.querySelector(':scope>.caveat');if(!list?.length||!cav||!document.body.classList.contains('is-day')||dayMd!==md||d.querySelector("#day-played"))return;
 const SHOW=18,chip=([n,ys],i)=>`<button type="button" class="dp-chip" data-song="${escapeHTML(n)}"${i>=SHOW?' hidden':''} title="${escapeHTML(ys.join(', '))}"><span>${escapeHTML(n)}</span><b>${ys.length>1?'×'+ys.length:ys[0]}</b></button>`;
 cav.insertAdjacentHTML('beforebegin',`<section class="day-played" id="day-played"><h3 class="day-section-title">Songs played on this day</h3><p class="day-shows-sub">Every song with a page here that they played on this date, most often first.</p><div class="dp-chips">${list.map(chip).join('')}</div>${list.length>SHOW?`<button type="button" class="dp-more" id="dp-more">Show all ${list.length}</button>`:''}</section>`);
 const m=$('#dp-more');if(m)m.onclick=()=>{d.querySelectorAll('.dp-chip[hidden]').forEach(c=>c.hidden=false);m.remove()};
 d.querySelectorAll('.dp-chip').forEach(b=>b.onclick=()=>{const n=b.dataset.song;history.pushState(null,'',songPath({name:n}));selectSong(n,false);window.scrollTo(0,0)});
}
async function fillDayShows(el,md){
 const all=await loadShows(),list=all.filter(e=>e.d.slice(5)===md&&!e.x);
 if(!el.isConnected||!list.length)return;
 el.innerHTML=dayShowsHTML(list);el.closest('.day-shows-box')?.removeAttribute('hidden');
 el.querySelectorAll('[data-show-play]').forEach(b=>b.onclick=()=>openShow(list[Number(b.dataset.showPlay)].d,true,true));
 el.querySelectorAll('[data-show-open]').forEach(b=>b.onclick=()=>openShow(b.dataset.showOpen,true));
 const more=el.querySelector('[data-shows-more]');
 if(more)more.onclick=()=>{const open=more.getAttribute('aria-expanded')==='true';el.querySelectorAll('.day-show-extra').forEach(r=>r.hidden=open);more.setAttribute('aria-expanded',String(!open));more.textContent=open?`Show ${el.querySelectorAll('.day-show-extra').length} more`:'Show fewer'};
}
let dayPushed=false,dayReturn=null;
const backLabel=()=>escapeHTML(dayReturn?`← Back to ${dayReturn.short||dayReturn.name}`:'← All songs');
function backToSongs(){selectSong((dayReturn||songs[Math.floor(Math.random()*songs.length)]).name);if(!dayReturn)$('aside').scrollIntoView({block:'start'})}
function leaveThisDay(){
 if(dayPushed){dayPushed=false;history.back();return}
 backToSongs();
}
function showThisDay(now=new Date(),push=true){
 if(!songs.length)return;
 const md=mdOf(now),today=mdOf(new Date()),path=md===today?DAY_PATH:dayPath(md);track(md===today?'this-day':'day/'+md,md===today?'This day':'Day '+md);
 if(push==='replace')history.replaceState(null,'',path);else if(push&&location.pathname!==path){history.pushState(null,'',path);dayPushed=true}
 if(selected)dayReturn=selected;
 dayYear=new Date().getFullYear();dayIsToday=md===today;dayMd=md;const {found,next}=dayEntries(now),groups=dayGroups(found);
 const pretty=now.toLocaleDateString('en-US',{month:'long',day:'numeric'});
 const meta=found.length?'Songs first played, last played, or picked as fan favorite on this date, in any year.':`No First, Last, or Best versions fall on ${pretty}.${next?.off===1?' Check back tomorrow.':''}`;
 selected=null;renderList();
 const d=$('#detail');
 const step=k=>{const x=new Date(now);x.setDate(x.getDate()+k);return x},label=x=>x.toLocaleDateString('en-US',{month:'short',day:'numeric'});
 d.innerHTML=`<div class="song-top"><div><p class="song-kicker">${dayIsToday?'TODAY IN DEAD HISTORY':'DEAD HISTORY'}</p><h2 class="detail-title">${escapeHTML(pretty)}</h2>${found.length?'':`<p class="song-meta">${meta}</p>`}</div><button type="button" class="day-back" id="day-back">${backLabel()}</button></div>
 <nav class="day-nav" aria-label="Pick a day"><button type="button" class="day-step" data-day-step="-1" aria-label="Previous day, ${escapeHTML(label(step(-1)))}">${icon('next')}<span>${escapeHTML(label(step(-1)))}</span></button>${dayIsToday?'':'<button type="button" class="day-today" id="day-today">Today</button>'}<label class="day-pick">${icon('search')}<span>Pick a day</span><input type="date" id="day-pick" value="2024-${md}" aria-label="Pick a day"></label><button type="button" class="day-step next" data-day-step="1" aria-label="Next day, ${escapeHTML(label(step(1)))}"><span>${escapeHTML(label(step(1)))}</span>${icon('next')}</button></nav>${found.length?`<section class="day-flb"><h3 class="day-section-title">First, Last &amp; Best</h3><p class="day-shows-sub">${meta}</p>${groups.map(dayGroupHTML).join('')}</section>`:''}${next&&(!found.length||next.off===1)?nextUpHTML(next,!found.length):''}<p class="caveat">Matches use month and day only, from any year. “First” and “Last” are documented dates; “Best” is the HeadyVersion community favorite.</p>`;
 $('#day-back').onclick=leaveThisDay;document.body.classList.add('is-day');
 d.querySelectorAll('[data-day-step]').forEach(b=>b.onclick=()=>showThisDay(step(Number(b.dataset.dayStep)),'replace'));
 $('#day-pick').onclick=e=>{try{e.target.showPicker()}catch{}}; // desktop browsers only open the calendar from its tiny icon otherwise
 $('#day-pick').onchange=e=>{const v=e.target.value;if(/^\d{4}-\d\d-\d\d$/.test(v))showThisDay(dayDate(v.slice(5)),'replace')};
 const td=$('#day-today');if(td)td.onclick=()=>showThisDay(new Date(),'replace');
 if(matchMedia('(min-width:651px)').matches){$('#day-shows-box').innerHTML='';d.querySelector(':scope>.caveat').insertAdjacentHTML('beforebegin','<section class="day-shows day-shows-inline" id="day-shows"></section>')}else $('#day-shows-box').innerHTML='<section class="day-shows" id="day-shows"></section>';
 fillDayShows($('#day-shows'),md);fillDayPlayed(md);
 const entry=v=>{const [gi,i]=v.split(':').map(Number);return groups[gi].items[i]};
 d.querySelectorAll('[data-day-play]').forEach(b=>b.onclick=()=>{const e=entry(b.dataset.dayPlay);queue=[];playHistory=[];play(e.s,e.k)});
 d.querySelectorAll('[data-day-play-show]').forEach(b=>b.onclick=()=>openShow(entry(b.dataset.dayPlayShow).p.date,true,true));
 d.querySelectorAll('[data-day-open]').forEach(b=>b.onclick=()=>{const n=entry(b.dataset.dayOpen).s.name;history.pushState(null,'',songPath({name:n}));selectSong(n,false)});
 d.querySelectorAll('[data-show-open]').forEach(b=>b.onclick=()=>openShow(b.dataset.showOpen,true));
 d.querySelectorAll('[data-day-all]').forEach(b=>b.onclick=()=>{queue=groups[Number(b.dataset.dayAll)].items.filter(e=>playable(e.p)).map(e=>({s:e.s,k:e.k}));playHistory=[];const item=queue.shift();if(item)play(item.s,item.k)});
 d.querySelectorAll('[data-day-more]').forEach(b=>b.onclick=()=>{const sec=b.closest('.day-group'),open=b.getAttribute('aria-expanded')==='true';sec.querySelectorAll('.day-extra').forEach(r=>r.hidden=open);b.setAttribute('aria-expanded',String(!open));b.textContent=open?`Show ${sec.querySelectorAll('.day-extra').length} more`:'Show fewer'});
 if(push)d.scrollIntoView({behavior:'smooth',block:'start'});
}
$('#this-day').addEventListener('click',()=>showThisDay());
/* Find a show: dates and places typed into the song search */
const STATES={AL:'alabama',AK:'alaska',AZ:'arizona',AR:'arkansas',CA:'california',CO:'colorado',CT:'connecticut',DE:'delaware',DC:'washington dc',FL:'florida',GA:'georgia',HI:'hawaii',ID:'idaho',IL:'illinois',IN:'indiana',IA:'iowa',KS:'kansas',KY:'kentucky',LA:'louisiana',ME:'maine',MD:'maryland',MA:'massachusetts',MI:'michigan',MN:'minnesota',MS:'mississippi',MO:'missouri',MT:'montana',NE:'nebraska',NV:'nevada',NH:'new hampshire',NJ:'new jersey',NM:'new mexico',NY:'new york',NC:'north carolina',ND:'north dakota',OH:'ohio',OK:'oklahoma',OR:'oregon',PA:'pennsylvania',RI:'rhode island',SC:'south carolina',SD:'south dakota',TN:'tennessee',TX:'texas',UT:'utah',VT:'vermont',VA:'virginia',WA:'washington',WV:'west virginia',WI:'wisconsin',WY:'wyoming'};
const STATE_CODE=Object.fromEntries(Object.entries(STATES).map(([k,v])=>[v.replace(/ /g,''),k]));
const pad2=n=>String(n).padStart(2,'0');
let showIndex=null;
function stateOf(c){const t=(c||'').split(',').pop().trim(),u=t.toUpperCase().replace(/\./g,'');return STATES[u]?u:STATE_CODE[normalizeSearch(t)]||(/\bCA$/.test(t)?'CA':'')}
const VENUE_ALIAS=[[/johnfkennedy/g,'jfk'],[/oaklandalamedacounty|alamedacounty/g,'oakland'],[/henryjkaiser(conventioncenter|auditorium)/g,'kaiser'],[/^(the)/,''],[/(earlyshow|lateshow)$/,'']];
function venueKey(v,c){const city=normalizeSearch((c||'').split(',')[0]);let k=normalizeSearch((v||'').split(/ - |,|\(/)[0].replace(/theatre/gi,'theater'));VENUE_ALIAS.forEach(([re,to])=>k=k.replace(re,to));if(city&&k!==city&&k.startsWith(city))k=k.slice(city.length);return city+'|'+k}
function buildShowIndex(list){
 const byDate=new Map(list.map(e=>[e.d,{...e,picks:[]}]));
 const add=(p,item)=>{if(!p?.date)return;if(!byDate.has(p.date)){const loc=(p.venue||'').split(' - ');byDate.set(p.date,{d:p.date,v:p.venueName||loc[0],c:p.city||loc.slice(1).join(', '),id:p.identifier,picks:[]})}byDate.get(p.date).picks.push(item)};
 songs.forEach(s=>['first','last','best'].forEach((k,ki)=>add(fanPick(s,k),{s,k,ki,p:s[k],off:0})));
 return [...byDate.values()].map(e=>{const st=stateOf(e.c);return {...e,st,vk:venueKey(e.v,e.c),hay:normalizeSearch([e.v,e.c,STATES[st]||''].join(' '))}}).sort((a,b)=>a.d.localeCompare(b.d));
}
const tally=e=>{const t={first:0,last:0,best:0};e.picks.forEach(x=>t[x.k]++);return t};
const TALLY=[['first','First'],['last','Last'],['best','Best']];
function parseShowQuery(raw){
 const q=raw.trim().toLowerCase();let m;
 const yr=y=>y.length===4?y:(Number(y)<50?'20':'19')+y;
 if(m=q.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))return {date:`${m[1]}-${pad2(m[2])}-${pad2(m[3])}`};
 if(m=q.match(/^(\d{1,2})[\/.\-](\d{1,2})(?:[\/.\-](\d{2}|\d{4}))?$/))return m[3]?{date:`${yr(m[3])}-${pad2(m[1])}-${pad2(m[2])}`}:{md:`${pad2(m[1])}-${pad2(m[2])}`};
 if(m=q.match(/^([a-z]{3,})\.?,?\s+'?(\d{4}|[6-9]\d)$/)){const mo=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(m[1].slice(0,3))+1;if(mo&&(m[2].length===4||Number(m[2])>31))return {ym:`${yr(m[2])}-${pad2(mo)}`}}
 if(m=q.match(/^([a-z]{3,})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?(?:\s+'?(\d{2}|\d{4}))?$/)){const mo=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(m[1].slice(0,3))+1;if(mo)return m[3]?{date:`${yr(m[3])}-${pad2(mo)}-${pad2(m[2])}`}:{md:`${pad2(mo)}-${pad2(m[2])}`}}
 if(m=q.match(/^(?:19|')(6[5-9]|[789]\d)$/))return {year:'19'+m[1]};
 if(/^[a-z][a-z .'-]*(,\s*[a-z .]+)?$/.test(q)){const n=normalizeSearch(q);if(q.length===2)return STATES[q.toUpperCase()]?{state:q.toUpperCase()}:null;if(STATE_CODE[n])return {state:STATE_CODE[n]};if(n.length>=3)return {place:n}}
 return null;
}
function showMatches(){
 const pq=parseShowQuery($('#search').value);
 if(!pq)return null;
 if(!showIndex){if(!showsData)loadShows().then(()=>{if(showsData&&!showIndex){showIndex=buildShowIndex(showsData);renderList()}});else showIndex=buildShowIndex(showsData);if(!showIndex)return [];}
 return showIndex.filter(e=>pq.date?e.d===pq.date:pq.md?e.d.slice(5)===pq.md:pq.year?e.d.startsWith(pq.year):pq.ym?e.d.startsWith(pq.ym):pq.state?e.st===pq.state:e.hay.includes(pq.place));
}
function showListHTML(list){
 if(!list?.length)return '';
 return `<p class="list-section">Shows</p>${list.map(e=>{const t=tally(e);return `<button class="song-button show-button" data-show="${e.d}"><span class="num">${compactDate(e.d)}</span><span class="song-name">${escapeHTML(e.v)}<small class="live-count">${escapeHTML(e.c)}</small></span>${e.picks.length?`<span class="show-pips" aria-label="${e.picks.length} First, Last, Best or fan favorite">${TALLY.filter(([k])=>t[k]).map(([k])=>`<i class="pip ${k}">${t[k]}</i>`).join('')}</span>`:''}</button>`}).join('')}`;
}
function ticketHTML(e,n,t,has){
 const dt=new Date(e.d+'T12:00:00Z');
 const dow=dt.toLocaleDateString('en-US',{weekday:'short',timeZone:'UTC'}).toUpperCase(),mon=dt.toLocaleDateString('en-US',{month:'short',timeZone:'UTC'}).toUpperCase();
 const [y,m,d]=e.d.split('-'),code='GD'+y.slice(2)+m+d,v=escapeHTML(e.v),c=escapeHTML(e.c);
 const tl=has?`<div class="ticket-tally">${TALLY.filter(([k])=>t[k]).map(([k,l])=>`<span class="tally ${k}"><b>${t[k]}</b>${l}</span>`).join('')}</div>`:`<p class="ticket-none">No First, Last or Best. Still a great night.</p>`;
 return `<div class="tk tk-a tk-d"><div class="tk-a-stub" aria-hidden="true"><span>${code}</span><span class="tk-d-art"><span class="doodle d-0"></span><span class="doodle d-1"></span><span class="doodle d-2"></span></span><span>${Number(m)}/${Number(d)}/${y.slice(2)}</span></div><div class="tk-a-body"><span class="tk-d-mark doodle d-1" aria-hidden="true"></span><div class="tk-a-top"><span>${code}</span><span class="tk-kicker">WERE YOU THERE?</span><span>ADMIT ONE</span></div><p class="tk-a-band">THE GRATEFUL DEAD</p><p class="tk-a-venue">${v}</p><p class="tk-a-city">${c}</p><h2 class="detail-title">${dow} ${mon} ${Number(d)} ${y}</h2><div class="tk-a-boxes"><span><small>SEC</small>GA</span><span><small>ROW</small>GEN</span><span><small>SEAT</small>ADM</span><span class="tk-d-foil"><small>YEARS AGO</small>${n}</span></div>${tl}</div></div>`;
}
function showShow(d,push=true,autoplay=false){
 const e=showIndex?.find(x=>x.d===d);if(!e)return false;track('show/'+d,'Show '+d);
 if(push&&location.pathname!==showPath(d)){history.pushState(null,'',showPath(d));dayPushed=true}
 if(selected)dayReturn=selected;selected=null;renderList();
 const dsb=$('#day-shows-box');if(dsb){dsb.hidden=true;dsb.innerHTML=''}document.body.classList.remove('is-day');
 const n=new Date().getFullYear()-Number(d.slice(0,4)),[y,m,dd]=d.split('-').map(Number),t=tally(e);
 const items=[...e.picks].sort((a,b)=>a.ki-b.ki||a.s.name.localeCompare(b.s.name));
 const sameVenue=showIndex.filter(x=>x.vk===e.vk&&x.d!==d);
 const md=new Date(y,m-1,dd).toLocaleDateString('en-US',{month:'short',day:'numeric'});
 const nPlay=items.filter(x=>playable(x.p)).length;
 $('#detail').innerHTML=`<div class="show-page"><button type="button" class="show-back${dayReturn?'':' is-plain'}" id="day-back">${backLabel()}</button>${ticketHTML(e,n,t,items.length)}
 <div class="show-actions">${e.id?`<button type="button" class="show-btn primary" id="show-play-full">${icon('play')} Full show</button>`:''}${nPlay>1?`<button type="button" class="show-btn" data-day-all="0">${icon('play')} Play all ${nPlay}</button>`:''}<button type="button" class="show-btn" id="show-this-day">${escapeHTML(md)} in Dead history ${icon('next')}</button></div>
 <section class="setlist" id="setlist" aria-label="Setlist"><p class="sl-loading">Loading the setlist…</p></section>
 ${items.length?`<div class="show-tapes">${items.map((x,i)=>dayTapeHTML(x,0,i,Infinity)).join('')}</div>`:''}
 ${sameVenue.length?`<section class="show-venue"><h3>Also at ${escapeHTML(e.v)}</h3><div class="show-chips">${sameVenue.map(x=>`<button type="button" class="show-chip${x.picks.length?' has-picks':''}" data-show="${x.d}">${compactDate(x.d)}${x.picks.length?`<i>${x.picks.length}</i>`:''}</button>`).join('')}</div></section>`:''}</div>`;
 const d0=$('#detail');
 $('#day-back').onclick=()=>{dayPushed=false;backToSongs()};
 $('#show-this-day').onclick=()=>showThisDay(new Date(new Date().getFullYear(),m-1,dd));
 const full=$('#show-play-full');if(full)full.onclick=()=>{queue=[];playHistory=[];playShow({name:e.v,show:{date:d,venueName:e.v,venue:e.c?`${e.v} - ${e.c}`:e.v,identifier:e.id,recording:`https://archive.org/details/${e.id}`}},'show')};
 d0.querySelectorAll('[data-day-play]').forEach(b=>b.onclick=()=>{queue=[];playHistory=[];const x=items[Number(b.dataset.dayPlay.split(':')[1])];play(x.s,x.k)});
 d0.querySelectorAll('[data-day-open]').forEach(b=>b.onclick=()=>{const nm=items[Number(b.dataset.dayOpen.split(':')[1])].s.name;history.pushState(null,'',songPath({name:nm}));selectSong(nm,false)});
 d0.querySelectorAll('[data-day-all]').forEach(b=>b.onclick=()=>{const list=items.filter(x=>playable(x.p)).map(x=>({s:x.s,k:x.k}));queue=list;playHistory=[];const it=queue.shift();if(it)play(it.s,it.k)});
 d0.querySelectorAll('.show-chip').forEach(b=>b.onclick=()=>showShow(b.dataset.show));
 fillSetlist(e).then(()=>{ // "Play Full Show" elsewhere lands here and starts the show; a song name starts that song
  if(!autoplay)return;
  const row=typeof autoplay==='string'?[...document.querySelectorAll('#setlist .sl-row')].find(r=>songForTitle(r.querySelector('.sl-name')?.firstChild?.textContent||'')?.name===autoplay):null;
  (row?.querySelector('button.sl-play')||$('#show-play-full'))?.click();
 });
 if(push)d0.scrollIntoView({behavior:'smooth',block:'start'});
 return true;
}
/* Every <song>: a year timeline and every show by year, from the song's plays.json */
async function fillPlays(s){
 const el=$('#plays');if(!el||s.kind==='sequence')return;
 let data=null;try{const r=await fetch(songPath(s)+'plays.json');if(r.ok)data=await r.json()}catch{}
 if(!el.isConnected||selected!==s||!data?.plays?.length)return;
 const tease=data.plays.every(p=>p[4]==='t'),plays=tease?data.plays.map(p=>p.slice(0,4)):data.plays.filter(p=>p.length<5),unconf=data.plays.filter(p=>p[4]==='u').map(p=>p[0]),jams=data.plays.filter(p=>p[4]==='j').map(p=>p[0]);if(!plays.length)return;const byYear=new Map();plays.forEach(p=>{const y=p[0].slice(0,4);if(!byYear.has(y))byYear.set(y,[]);byYear.get(y).push(p)});
 const long=plays.reduce((a,p)=>(p[2]||0)>(a?.[2]||0)?p:a,null),mmss=x=>`${Math.floor(x/60)}:${String(x%60).padStart(2,'0')}`,BUST=100;
 const years=[];for(let y=1965;y<=1995;y++)years.push(String(y));
 const max=Math.max(...[...byYear.values()].map(v=>v.length)),peak=[...byYear].sort((a,b)=>b[1].length-a[1].length)[0];
 let gap=[0,'',''];for(let i=1;i<plays.length;i++){const g=(new Date(plays[i][0])-new Date(plays[i-1][0]))/864e5;if(g>gap[0])gap=[g,plays[i-1][0],plays[i][0]]}
 const mark={};['first','last','best'].forEach(k=>{const d=fanPick(s,k)?.date;if(d)mark[d]=[...(mark[d]||[]),k]});
 const markYear={};Object.entries(mark).forEach(([d,ks])=>ks.forEach(k=>markYear[k]=d.slice(0,4)));
 const span=g=>g>=730?`${Math.round(g/365)} years`:g>=60?`${Math.round(g/30)} months`:`${Math.round(g)} days`;
 const fy=plays[0][0].slice(0,4),ly=plays[plays.length-1][0].slice(0,4),sub=`${plays.length} ${tease?(plays.length===1?'tease':'teases'):plays.length===1?'show':'shows'}, ${fy===ly?fy:fy+' to '+ly}`;
 const facts=[`Peak: <b>${peak[0]}</b> (${peak[1].length})`,
  gap[0]>=180?`Longest break: <b>${span(gap[0])}</b>, ${compactDate(gap[1])} to ${compactDate(gap[2])}`:'',
  long?.[2]?`Longest tape track: <button type="button" class="plays-long" data-d="${long[0]}"><b>${mmss(long[2])}</b>, ${compactDate(long[0])}</button>`:'',
  data.next?.[0]?`Most often followed by <b>${escapeHTML(data.next[0][0])}</b> (${data.next[0][1]})`:''].filter(Boolean);
 el.innerHTML=`<h3 class="plays-title">${tease?'Every time they teased it':'Every '+escapeHTML(s.name)}</h3><p class="plays-sub">${sub}</p>${tease?'<p class="plays-facts"><span>Never played as a full song. Teases don’t count as plays.</span></p>':''}<p class="plays-facts">${facts.map(f=>`<span>${f}</span>`).join('')}</p>
 <div class="plays-chart" role="list">${years.map(y=>{const n=byYear.get(y)?.length||0,ks=Object.keys(markYear).filter(k=>markYear[k]===y);
  return `<button type="button" class="pc-bar${n?'':' is-empty'}" data-year="${y}" role="listitem" ${n?'':'disabled'} aria-label="${y}: ${n} ${n===1?'show':'shows'}" style="--h:${n?Math.max(6,n/max*100):0}%">${ks.map(k=>`<i class="pc-mark ${k}"></i>`).join('')}<span class="pc-col"></span>${y.endsWith('5')||y.endsWith('0')?`<span class="pc-year">'${y.slice(2)}</span>`:''}</button>`}).join('')}</div>
 <div class="plays-years">${[...byYear].map(([y,ds])=>`<details class="py" data-year="${y}"><summary><span class="py-year">${y}</span><span class="py-n">${ds.length} ${ds.length===1?'show':'shows'}</span>${Object.keys(markYear).filter(k=>markYear[k]===y).map(k=>`<span class="tally ${k}">${k}</span>`).join('')}</summary><div class="py-chips">${ds.map(([d,t,,g])=>`<button type="button" class="py-chip${t?'':' no-tape'}${mark[d]?' is-'+mark[d][0]:''}${g>=BUST?' is-bust':''}" data-d="${d}" aria-label="${escapeHTML(date(d))}${g>=BUST?`, bustout after ${g} shows`:''}${t?'':', no tape of this song'}"${g>=BUST?` title="Bustout: first time in ${g} shows"`:''}>${compactDate(d)}${g>=BUST?'<span class="py-bust">BUSTOUT</span>':''}</button>`).join('')}</div></details>`).join('')}</div>
 <p class="caveat">Counted from the setlists on this site, with JerryBase as the deciding source. Studio sessions, side bands and canceled dates aren’t counted.${s.history?` Compare <a href="${escapeHTML(s.history)}" target="_blank" rel="noopener">The SetList Program</a>.`:''} ${unconf.length?`Unconfirmed, not counted: ${unconf.map(compactDate).join(', ')} (only The SetList Program lists ${unconf.length===1?'it':'them'}, and no tape has ${unconf.length===1?'it':'them'}). `:''}${jams.length?`Also played as a jam inside other songs ${jams.length} ${jams.length===1?'time':'times'}, not counted: ${jams.map(compactDate).join(', ')}. `:''}Tap a date to hear that night's version. Dimmed dates have no tape of the song. A bustout is the first time in 100+ shows. Track times include any tuning or crowd on the tape.</p>`;
 el.hidden=false;
 const hj=$('#history-jump');if(hj){hj.hidden=false;hj.onclick=()=>el.scrollIntoView({behavior:'smooth',block:'start'})}
 el.querySelectorAll('.pc-bar[data-year]').forEach(b=>b.onclick=()=>{const det=el.querySelector(`details[data-year="${b.dataset.year}"]`);if(!det)return;det.open=true;det.scrollIntoView({behavior:'smooth',block:'nearest'})});
 el.querySelectorAll('.py-chip,.plays-long').forEach(b=>b.onclick=()=>openShow(b.dataset.d,true,s.name));
}

/* Playable setlist: sets from The SetList Program matched to the show's tape (tools/fetch_setlists.py),
   written like the one taped to the stage */
const tapeCache=new Map(),setlistData=new Map();
function archiveTracks(id){if(!tapeCache.has(id))tapeCache.set(id,fetch(`https://archive.org/metadata/${encodeURIComponent(id)}`).then(r=>{if(!r.ok)throw Error('bad status');return r.json()}).then(m=>showTracksFromMeta(m,id)).catch(()=>{tapeCache.delete(id);return null}));return tapeCache.get(id)}
/* Tape switcher: every tape of a show (show/<date>/tapes.json, ranked by listener ratings), and the one a listener
   picked, remembered per show on this device. The setlist follows the chosen tape. */
const altData=new Map();
function loadAlt(d){if(!altData.has(d))altData.set(d,fetch(`/show/${d}/tapes.json`).then(r=>r.ok?r.json():null).catch(()=>null));return altData.get(d)}
const tapePref={get(d){try{return localStorage.getItem('flb-tape-'+d)}catch{return null}},set(d,id){try{id?localStorage.setItem('flb-tape-'+d,id):localStorage.removeItem('flb-tape-'+d)}catch{}}};
function rematch(sl,tracks){
 const keys=tracks.map(t=>titleKey(String(t[1]).replace(/\s*-*>\s*$/,'')));const used=new Set();let pos=0;
 const sets=sl.sets.map(([set,list])=>[set,list.map(([name,,seg])=>{const k=titleKey(name);let hit=-1;
  for(let j=pos;j<Math.min(pos+8,keys.length);j++){const t=keys[j];if(!used.has(j)&&(t===k||(k.length>3&&t.length>3&&(t.includes(k)||k.includes(t)))||(k.length>=8&&t.slice(0,8)===k.slice(0,8)))){hit=j;break}}
  if(hit>=0){used.add(hit);pos=hit+1}return [name,hit,seg]})]);
 const flat=sets.flatMap(([,l])=>l);flat.forEach((r,i)=>{if(r[1]<0&&i>0&&i<flat.length-1){const x=flat[i-1][1],y=flat[i+1][1];if(x>=0&&y===x+2&&!used.has(x+1)){r[1]=x+1;used.add(x+1)}}});
 return sets;
}
const TAPE_TYPE={sbd:'Soundboard',mtx:'Matrix',aud:'Audience',unk:'Unlabeled'};
function tapeStars(t){return t[3]?`★ ${Number(t[2]).toFixed(1)} <span>(${t[3]})</span>`:'<span>No ratings yet</span>'}
function tapePickerHTML(alt,id,open,extra=0){
 const cur=alt.find(t=>t[0]===id)||alt[0],mine=id!==alt[0][0],n=alt.reduce((s,t)=>s+t[5],0);
 return `<div class="tp"><div class="tp-now"><span><b>${TAPE_TYPE[cur[1]]}</b> · ${tapeStars(cur)}<br><span class="tp-meta">${mine?'Your pick':`Our pick of ${n} tapes`}</span>${cur[7]?`<br><span class="tp-warn">Listeners say: ${escapeHTML(cur[7])}</span>`:''}</span><button type="button" class="tp-btn" aria-expanded="${open}">${open?'Close':'Change tape'}</button></div>`
 +(open?`<ol class="tp-list">${alt.map((t,i)=>`<li><button type="button" class="tp-row${t[0]===id?' is-on':''}" data-tape="${escapeHTML(t[0])}" aria-pressed="${t[0]===id}"><span class="tp-radio" aria-hidden="true"></span><span class="tp-main"><b>${TAPE_TYPE[t[1]]}</b>${i===0?'<i class="tp-pick">Our pick</i>':''}${t[6]?'<em>Partial</em>':''}<small>${escapeHTML(t[4]||t[0])}${t[5]>1?` · ${t[5]} versions`:''}${i===0&&extra?` · gaps filled from ${extra} other ${extra===1?'tape':'tapes'}`:''}</small>${t[7]?`<span class="tp-warn">Listeners say: ${escapeHTML(t[7])}</span>`:''}</span><span class="tp-stars">${tapeStars(t)}</span></button></li>`).join('')}</ol><p class="tp-foot">Ranked by archive.org listener ratings, how many people rated each tape, and what their reviews say about the sound; soundboards get the nod when it’s close. Your choice plays for this show on this device; the setlist follows the tape you pick.</p>`:'')+'</div>';
}
function loadSetlist(d){if(!setlistData.has(d))setlistData.set(d,fetch(`/show/${d}/setlist.json`).then(r=>r.ok?r.json():null).catch(()=>null));return setlistData.get(d)}
const titleKey=t=>t.toLowerCase().replace(/\bsaint\b/g,'st').replace(/\bthe\b|\band\b/g,'').replace(/[^a-z0-9]/g,'').replace(/ing/g,'in').replace(/s$/,'');
let songKeys=null;
function songForTitle(t){if(!songKeys){songKeys=new Map();songs.filter(s=>s.kind!=='sequence').forEach(s=>[s.name,...(s.aliases||[])].forEach(n=>songKeys.set(titleKey(n),s)))}return songKeys.get(titleKey(t))}
function setlistHTML(sl,e,pos,picker=''){
 const marks=new Map();e.picks.forEach(x=>(x.s.kind==='sequence'?x.s.components:[x.s.name]).forEach(n=>{const k=titleKey(n);marks.set(k,[...(marks.get(k)||[]),x.k])}));
 let n=0;
 const tapeOf=i=>sl.tracks[i]?.[3]||0,setTape=list=>{const c=(sl.tapes||[0]).map(()=>0);list.forEach(r=>{if(r[1]>=0)c[tapeOf(r[1])]++});return c.indexOf(Math.max(...c))};
 const tapeNote=sl.tapes&&new Set(sl.sets.map(([,l])=>setTape(l))).size>1;
 const rows=sl.sets.map(([set,list])=>{const main=setTape(list);return (set?`<li class="sl-set">${escapeHTML(set)}${tapeNote?`<span class="sl-tape">${escapeHTML(sl.kinds[setTape(list)])}</span>`:''}</li>`:'')+list.map(([name,i,seg])=>{
  const song=songForTitle(name),ks=[...new Set(marks.get(titleKey(name))||[])],ok=i>=0&&sl.id,time=ok?(sl.tracks[i]?.[2]||'').replace(/^0(\d:)/,'$1'):'',src=ok&&sl.tapes&&tapeOf(i)!==main?sl.kinds[tapeOf(i)].split(' · ')[0]:'';n++;i=ok?pos(i):-1;
  const inner=`<span class="sl-num">${n}</span><span class="sl-name">${escapeHTML(name)}${seg?'<span class="sl-seg" aria-label="segues into"> &gt;</span>':''}</span>${ks.map(k=>`<span class="tally ${k}">${k}</span>`).join('')}${src?`<span class="sl-src">${escapeHTML(src)}</span>`:''}<span class="sl-time">${escapeHTML(time)}</span>`;
  return `<li class="sl-row${ks.length?' has-mark':''}${ok||!sl.id?'':' is-missing'}" data-i="${i}">${ok?`<button type="button" class="sl-play" data-sl="${i}" aria-label="Play ${escapeHTML(name)} from this show">${inner}</button>`:`<span class="sl-play" title="Not on this tape">${inner}</span>`}${song?`<a class="sl-song" href="${songPath(song)}" data-sl-song="${escapeHTML(song.name)}" aria-label="${escapeHTML(song.name)}: first, last and best">${icon('next')}</a>`:'<span class="sl-song" aria-hidden="true"></span>'}</li>`}).join('')}).join('');
 const tapeName=k=>{const [kind,who]=sl.kinds[k].split(' · ');return (who?who+' ':'')+kind.toLowerCase()};
 const credit=[sl.source==='jerrybase'?`Setlist: <a href="${escapeHTML(sl.jerrybase?.[0]||'https://jerrybase.com/')}" target="_blank" rel="noopener">JerryBase</a>`:sl.full?'Setlist: <a href="https://www.setlists.net/" target="_blank" rel="noopener">The SetList Program</a>':sl.id?'Setlist: from the tape’s track list':'',sl.id&&(sl.tapes?'Tapes: '+sl.tapes.map((id,k)=>`<a href="https://archive.org/details/${encodeURIComponent(id)}" target="_blank" rel="noopener">${escapeHTML(tapeName(k))}</a>`).join(', '):`Tape: <a href="https://archive.org/details/${encodeURIComponent(sl.id)}" target="_blank" rel="noopener">Internet Archive</a>`)].filter(Boolean).join('<br>');
 return `<div class="sl-paper"><h3 class="sl-title">Setlist</h3>${picker}${e.x?`<p class="sl-hint sl-not-concert">Not counted as a Grateful Dead concert. ${escapeHTML(e.x)}</p>`:e.xs?`<p class="sl-hint sl-not-concert">This setlist isn’t counted. ${escapeHTML(e.xs)}</p>`:''}${sl.id?'<p class="sl-hint">Tap a song to play it from this tape.</p>':'<p class="sl-hint">No tape of this show is on the Internet Archive, so there’s nothing to play. The setlist is still worth a look.</p>'}<ol class="sl-list">${rows}</ol>${credit?`<p class="sl-credit">${credit}</p>`:''}</div>`;
}
async function fillSetlist(e,openPicker=false){
 const el=$('#setlist');if(!el)return;
 const base=await loadSetlist(e.d),alt=base?.id?await loadAlt(e.d):null;if(!el.isConnected)return;
 if(!base?.sets?.length){el.remove();return}
 let sl=base;const pref=alt&&tapePref.get(e.d);
 if(pref&&pref!==base.id&&alt.some(t=>t[0]===pref)){const got=await archiveTracks(pref);if(!el.isConnected)return;
  if(got?.length){const tracks=got.map(t=>[decodeURIComponent(t.url.split('/').pop()),t.title,t.duration||'']);sl={...base,id:pref,tracks,sets:rematch(base,tracks)}}}
 const url=([f,,,k])=>`https://archive.org/download/${encodeURIComponent(sl.tapes?sl.tapes[k||0]:sl.id)}/${encodeURIComponent(f)}`;
 let tracks=[],pos=i=>i;
 if(sl.id&&sl.tapes){ // two tapes: play the songs in setlist order, each from the tape that has it
  const order=[...new Set(sl.sets.flatMap(([,l])=>l.map(r=>r[1]).filter(i=>i>=0)))],at=new Map(order.map((i,k)=>[i,k]));
  tracks=order.map(i=>({url:url(sl.tracks[i]),title:sl.tracks[i][1],duration:sl.tracks[i][2]||null}));pos=i=>at.get(i);
 }else if(sl.id)tracks=sl.tracks.map(t=>({url:url(t),title:t[1],duration:t[2]||null}));
 el.innerHTML=setlistHTML(sl,e,pos,alt?tapePickerHTML(alt,sl.id,openPicker,sl===base&&base.tapes?base.tapes.length-1:0):'');el._tracks=tracks;
 const tb=el.querySelector('.tp-btn');if(tb)tb.onclick=()=>fillSetlist(e,!openPicker);
 el.querySelectorAll('[data-tape]').forEach(b=>b.onclick=()=>{const id=b.dataset.tape;tapePref.set(e.d,id===alt[0][0]?null:id);b.querySelector('small').textContent='Loading this tape…';fillSetlist(e,false).then(()=>el.querySelector('.tp')?.scrollIntoView({block:'nearest'}))});
 const p={date:e.d,venueName:e.v,venue:e.c?`${e.v} - ${e.c}`:e.v,identifier:sl.id,recording:`https://archive.org/details/${sl.id}`};
 el.querySelectorAll('[data-sl]').forEach(b=>b.onclick=()=>{queue=[];playHistory=[];playShow({name:e.v,show:p},'show',Number(b.dataset.sl),tracks)});
 const full=$('#show-play-full');if(full&&sl.id)full.onclick=()=>{queue=[];playHistory=[];playShow({name:e.v,show:p},'show',0,tracks)};
 el.querySelectorAll('[data-sl-song]').forEach(a=>a.onclick=ev=>{ev.preventDefault();history.pushState(null,'',a.getAttribute('href'));selectSong(a.dataset.slSong,false)});
 markSetlist();
}
function markSetlist(){const el=$('#setlist');if(!el?._tracks)return;const now=playing?.tracks?.[playing.part]?.url;el.querySelectorAll('.sl-row').forEach(r=>r.classList.toggle('is-playing',!!now&&el._tracks[Number(r.dataset.i)]?.url===now))}
/* The player's "Back to show" / "Back to song": reopen what's playing and bring the playing song into view */
/* The player's label ("FULL SHOW · 7.16.76 ›", "THE FIRST · 8.4.79 ›") links back to the show or song that's playing */
function nowLink(kind,d,href,go){const a=$('#now-type');a.textContent=`${kind} · ${compactDate(d)}`.toUpperCase();a.href=href;a.onclick=e=>{if(e.metaKey||e.ctrlKey||e.shiftKey)return;e.preventDefault();go()};a.setAttribute('aria-label',`Go to ${kind.toLowerCase()==='full show'?'the show':'the song'}: ${a.textContent}`)}
function scrollToPlaying(){let n=0;const t=setInterval(()=>{const r=document.querySelector('#setlist .sl-row.is-playing');if(r||++n>40){clearInterval(t);(r||$('#setlist')||$('#detail'))?.scrollIntoView({behavior:'smooth',block:'center'})}},100)}
function backToShow(d){Promise.resolve(openShow(d,true)).then(scrollToPlaying)}
function backToSong(s,k){history.pushState(null,'',songPath(s));selectSong(s.name,false);setTimeout(()=>(document.querySelector(`.tape.${k}`)||$('#detail'))?.scrollIntoView({behavior:'smooth',block:'center'}),150)}
['play','loadstart','emptied'].forEach(n=>audio.addEventListener(n,markSetlist));
async function openShow(d,push,autoplay=false){if(!showIndex){await loadShows();if(!showsData)return false;showIndex=buildShowIndex(showsData)}return showShow(d,push,autoplay)}
$('#search').addEventListener('focus',()=>{loadShows()},{once:true});

/* Now-playing tile shows the doodle for the tape kind (first/last/best) */
function syncArt(){const art=$('.now-art');if(playing?.k)art.dataset.kind=playing.k;art.classList.toggle('is-playing',Boolean(playing)&&!audio.paused&&!audio.ended)}
['play','playing','pause','ended','emptied','loadstart'].forEach(n=>audio.addEventListener(n,syncArt));
/* The tape shelf: each of a song's tapes keeps its place, so you can flip between them. Places last until the page is closed */
const shelfPos=new Map(),shelfKey=(s,k)=>s.name+'|'+k,shelfIs=(s,k)=>!!playing&&playing.s===s&&playing.k===k&&!playing.show&&!playing.perf;
let shelfSeek=0; // the playToken still waiting to jump to its saved place
const shelfSwitch=document.createElement('div');shelfSwitch.className='shelf-switch';shelfSwitch.setAttribute('role','group');shelfSwitch.setAttribute('aria-label','Switch version');$('.player').prepend(shelfSwitch);
const shelfLabel=(s,k)=>k==='best'&&isLongest(s)?'Longest':{first:'First',last:'Last',best:'Best'}[k];
function shelfPlay(s,k){
 if(shelfIs(s,k)&&!audio.ended&&!audio.error){toggle.click();return}
 const tr=tracksFor(s[k]);let at=shelfPos.get(shelfKey(s,k))||0,part=0;if(at>tapeSecs(s[k])-3)at=0;
 while(part+1<tr.length&&at>=secs(tr[part].duration)){at-=secs(tr[part].duration);part++}
 queue=[];playHistory=[];shelfResuming=at>1||part>0;play(s,k,part);shelfResuming=false;
 if(at>1){const tok=shelfSeek=playToken;audio.addEventListener('loadedmetadata',()=>{if(tok!==playToken)return;try{audio.currentTime=at}catch{}shelfSeek=0},{once:true})}
 syncShelf();
}
function wireShelf(s){
 $('#detail').querySelectorAll('[data-shelf]').forEach(b=>b.onclick=()=>shelfPlay(s,b.dataset.shelf));
 $('#detail').querySelectorAll('.shelf-more').forEach(b=>b.onclick=()=>{const open=b.closest('.tape').classList.toggle('is-open');b.setAttribute('aria-expanded',open);b.textContent=open?'Close':'Details'});
 syncShelf();
}
function syncShelf(){
 const cards=[...document.querySelectorAll('.cards .tape')],s=cards.length?selected:null,mine=!!s&&['first','last','best'].some(k=>shelfIs(s,k));
 if(s)cards.forEach(c=>{const k=c.dataset.k,p=s[k],hit=c.querySelector('.shelf-hit');if(!hit)return;
  const len=tapeSecs(p),at=Math.min(shelfPos.get(shelfKey(s,k))||0,len||Infinity),on=shelfIs(s,k)&&!audio.paused&&!audio.ended&&!audio.error,loading=on&&(audio.readyState<3||shelfSeek===playToken);
  const text=loading?'Loading':at>0?clock(at)+' / '+clock(len):len?clock(len):'',time=c.querySelector('.shelf-time');if(time.textContent!==text)time.textContent=text;
  if(hit.dataset.on!==String(on)){hit.dataset.on=on;c.querySelector('.shelf-ico').innerHTML=icon(on?'pause':'play');hit.setAttribute('aria-label',`${on?'Pause':'Play'} ${c.querySelector('.tape-band-title').textContent}, ${date(p.date)}, ${c.querySelector('.venue').title}${len?', '+clock(len):''}`)}
  c.classList.toggle('is-started',at>0||loading);const bar=c.querySelector('.shelf-scale i');if(bar)bar.style.width=(len?Math.min(100,at/len*100):0)+'%'});
 $('.player').classList.toggle('has-shelf',mine);
 /* Before anything plays, wider screens show the switch in the empty player (style.css) */
 const ready=!!s&&!playing&&$('.player').classList.contains('is-idle')&&['first','last','best'].some(k=>playable(s[k]));$('.player').classList.toggle('shelf-ready',ready);
 const state=mine?s.name+playing.k:ready?s.name:'';if(shelfSwitch.dataset.state===state)return;shelfSwitch.dataset.state=state;
 const had=shelfSwitch.contains(document.activeElement);
 shelfSwitch.innerHTML=mine||ready?(ready?`<span class="shelf-lead">Hear <b>${escapeHTML(s.short||s.name)}</b></span>`:'')+['first','last','best'].filter(k=>playable(s[k])).map(k=>`<button type="button" class="${k}" data-k="${k}" aria-pressed="${shelfIs(s,k)}">${shelfLabel(s,k)} <small>’${s[k].date.slice(2,4)}</small></button>`).join(''):'';
 shelfSwitch.querySelectorAll('button').forEach(b=>b.onclick=()=>{if(!shelfIs(s,b.dataset.k)||audio.paused)shelfPlay(s,b.dataset.k)});
 if(had)shelfSwitch.querySelector('[aria-pressed=true]')?.focus();
}
audio.addEventListener('timeupdate',()=>{if(!playing||playing.show||playing.perf||shelfSeek===playToken||!audio.currentTime)return;
 shelfPos.set(shelfKey(playing.s,playing.k),playing.tracks.slice(0,playing.part).reduce((n,t)=>n+secs(t.duration),0)+audio.currentTime)});
['timeupdate','play','playing','waiting','pause','ended','emptied','loadstart','canplay','error'].forEach(n=>audio.addEventListener(n,syncShelf));
new MutationObserver(syncShelf).observe($('#detail'),{childList:true}); // moving to a show or day page

/* Remember what's playing and where. iOS sometimes reloads the home-screen app (after the lock-screen player sends
   you to the wrong app, for one), and Safari won't let a reloaded page start music by itself, so offer a Resume button */
const SPOT='flb-spot';let spotAt=0;
function saveSpot(){if(!playing)return;const {s,k,part,tracks,show,perf}=playing;
 try{localStorage.setItem(SPOT,JSON.stringify({s:k==='show'?s:{name:s.name},k,part,tracks,show,perf,t:Math.floor(audio.currentTime||0),at:Date.now()}))}catch{}}
function clearSpot(){try{localStorage.removeItem(SPOT)}catch{}}
audio.addEventListener('timeupdate',()=>{if(Math.abs(audio.currentTime-spotAt)>=5){spotAt=audio.currentTime;saveSpot()}});
audio.addEventListener('pause',saveSpot);addEventListener('pagehide',saveSpot);
document.addEventListener('visibilitychange',()=>{if(document.hidden)saveSpot()});
function offerResume(){
 let st=null;try{st=JSON.parse(localStorage.getItem(SPOT)||'null')}catch{}
 if(!st||playing||!st.at||Date.now()-st.at>7*864e5||!st.tracks?.[st.part])return;
 const s=st.k==='show'?st.s:songs.find(x=>x.name===st.s?.name);if(!s)return;
 const p=st.perf||s[st.k]||{},title=st.show?String(st.tracks[st.part].title).replace(/\s*-*>\s*$/,''):s.name;
 $('#now-title').textContent=`Pick up where you left off: ${title}${p.date?', '+ticketDate(p.date).short:''}`;
 const b=document.createElement('button');b.type='button';b.id='resume';b.className='resume-btn';
 b.innerHTML=icon('play')+(st.t>0?`Resume at ${clock(st.t)}`:'Resume');
 b.onclick=()=>{queue=[];playHistory=[];
  if(st.t>0)audio.addEventListener('loadedmetadata',()=>{try{audio.currentTime=st.t}catch{}},{once:true});
  play(s,st.k,st.part,st.tracks,st.show,st.perf)};
 $('.idle-links')?.prepend(b);
}
/* Lock screen and Control Center: say what's playing and wire up the skip buttons, so iOS knows whose audio this is */
function setLockScreen(p,t,show,s){
 if(!('mediaSession' in navigator)||!t)return;
 const title=show?String(t.title).replace(/\s*-*>\s*$/,''):s.name,where=show?show.venue:(p.venueName||(p.venue||'').split(' - ')[0]);
 try{navigator.mediaSession.metadata=new MediaMetadata({title,artist:'Grateful Dead',album:[p.date&&ticketDate(p.date).short,where].filter(Boolean).join(' · '),
  artwork:[{src:'/icon-192.png',sizes:'192x192',type:'image/png'},{src:'/apple-touch-icon.png',sizes:'180x180',type:'image/png'}]})}catch{}
}
/* Only the skip buttons are ours: play, pause and the scrub bar stay with iOS's own audio handling, which keeps working
   after the phone suspends the page (our handlers didn't wake it back up) */
if('mediaSession' in navigator){const on=(a,f)=>{try{navigator.mediaSession.setActionHandler(a,f)}catch{}};
 on('previoustrack',()=>stepTrack(-1));on('nexttrack',()=>stepTrack(1));
}
/* Reload a resumed home-screen app when a newer build is live */
(()=>{const ver=d=>[d.match?.(/app\.js\?v=\d+/)?.[0],d.match?.(/style\.css\?v=\d+/)?.[0]].join('|');const cur=ver(document.documentElement.innerHTML);let last=0;
async function check(){if(Date.now()-last<60000)return;last=Date.now();try{const r=await fetch('./?update-check='+Date.now(),{cache:'no-store'});if(!r.ok)return;const lm=r.headers.get('last-modified')||'',liveAt=Date.parse(lm),loadedAt=Date.parse(document.lastModified),live=ver(await r.text());const newer=(live!=='|'&&live!==cur)||(liveAt&&loadedAt&&liveAt-loadedAt>1000);if(!newer||!(audio.paused||audio.ended))return;const key=live+lm;try{if(sessionStorage.getItem('flb-update')===key)return;sessionStorage.setItem('flb-update',key)}catch{return}location.reload()}catch{}}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')check()});addEventListener('pageshow',e=>{if(e.persisted)check()});setTimeout(check,3000)})();

/* One main headline per page: the site's line on the homepage; the song, show or day on its own page */
function setHeads(){const home=location.pathname==='/',swap=(el,tag)=>{if(!el||el.localName===tag)return;const n=document.createElement(tag);for(const at of el.attributes)n.setAttribute(at.name,at.value);n.append(...el.childNodes);el.replaceWith(n)};
 swap($('.site-line'),home?'h1':'p');swap($('#detail .detail-title'),home?'h2':'h1')}
new MutationObserver(setHeads).observe($('#detail'),{childList:true});
/* The featured song's heading on the home page (phones; style.css, "Home page on phones") */
function homeHead(){const d=$('#detail'),s=selected;if(location.pathname!=='/'||!s||d.querySelector('.feat')||!d.querySelector('.cards'))return;
 const h=document.createElement('div');h.className='feat';
 h.innerHTML=`<h2${s.name.length>14?' class="is-long"':''}><a href="${songPath(s)}"><small>GRATEFUL DEAD</small> <span>${escapeHTML(s.name)}</span></a></h2><button type="button">Another song</button>`;
 h.querySelector('a').onclick=e=>{if(e.metaKey||e.ctrlKey||e.shiftKey)return;e.preventDefault();history.pushState(null,'',songPath(s));selectSong(s.name,false);window.scrollTo(0,0)};
 h.querySelector('button').onclick=()=>{homeSong=FEATURED[(FEATURED.indexOf(s.name)+1)%FEATURED.length];selectSong(homeSong,false);$('#detail .feat button')?.focus({preventScroll:true})};
 d.prepend(h)}
new MutationObserver(homeHead).observe($('#detail'),{childList:true});
{const b=document.createElement('button');b.type='button';b.className='home-day';b.innerHTML='This day in Dead history'+icon('next');b.onclick=()=>$('#this-day').click();$('.search-wrap').after(b);
 /* The search box sits under the tapes, so bring it and its results to the top once someone types */
 $('#search').addEventListener('input',()=>{const on=!!$('#search').value.trim(),was=document.body.classList.contains('home-search');document.body.classList.toggle('home-search',on);
  if(on&&!was&&location.pathname==='/'&&phoneHome.matches)$('aside').scrollIntoView({block:'start'})})}
/* Song and show pages on phones open on the song or show; the list is one tap away */
{const b=$('#list-toggle'); const open=v=>{document.body.classList.toggle('list-open',v);b.setAttribute('aria-expanded',String(v));b.textContent=v?'Close':'All songs'};open(false);b.setAttribute('aria-controls','songs');
 const sync=()=>{document.body.classList.toggle('is-page',/^\/(song|show)\//.test(location.pathname));document.body.classList.toggle('is-home',location.pathname==='/');setHeads();open(false);$('#search').placeholder=document.body.classList.contains('is-page')&&matchMedia('(max-width:650px)').matches?'Song, date or city':'Song, date, city or state…'};
 b.onclick=()=>open(!document.body.classList.contains('list-open'));
 $('#search').addEventListener('input',()=>{if($('#search').value)open(true)});
 for(const k of['pushState','replaceState']){const f=history[k].bind(history);history[k]=(...a)=>{f(...a);sync()}}
 addEventListener('popstate',sync);sync()}
