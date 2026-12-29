
(function(){
"use strict";
var $=function(s,c){return (c||document).querySelector(s)};
var $$=function(s,c){return Array.prototype.slice.call((c||document).querySelectorAll(s))};
/* theme */
var btn=$('#themeBtn');
function paintTheme(){var d=document.documentElement.dataset.theme==='dark';if(btn)btn.textContent=d?'☀️':'🌙';}
paintTheme();
if(btn)btn.addEventListener('click',function(){
  var next=document.documentElement.dataset.theme==='dark'?'light':'dark';
  document.documentElement.dataset.theme=next;
  try{localStorage.setItem('omt_theme',next)}catch(e){}
  paintTheme();});
/* mobile menu */
var burger=$('#burger'),menu=$('#menu');
if(burger&&menu)burger.addEventListener('click',function(){
  var open=menu.classList.toggle('open');burger.setAttribute('aria-expanded',open);});
$$('.drop>button').forEach(function(b){b.addEventListener('click',function(){
  if(window.innerWidth<=1020)b.parentElement.classList.toggle('open');});});
var y=$('#year');if(y)y.textContent=new Date().getFullYear();
/* program chips on level pages */
$$('.prog-chip').forEach(function(chip){chip.addEventListener('click',function(){
  $$('.prog-chip').forEach(function(c){c.classList.remove('on')});chip.classList.add('on');
  var m=$('#progMsg');if(m)m.textContent='✓ Selected: '+chip.dataset.prog+' — subjects and quizzes for this program are shown below.';
  try{localStorage.setItem('omt_program',chip.dataset.prog)}catch(e){}});});
/* difficulty filter (level pages) */
$$('[data-filter-target]').forEach(function(bar){
  var grid=document.getElementById(bar.dataset.filterTarget);if(!grid)return;
  $$('[data-diff]',bar).forEach(function(chip){chip.addEventListener('click',function(){
    $$('[data-diff]',bar).forEach(function(c){c.classList.remove('on')});chip.classList.add('on');
    $$('.quiz-card',grid).forEach(function(card){
      card.classList.toggle('hidden',chip.dataset.diff!=='All'&&card.dataset.diff!==chip.dataset.diff);});});});});
/* subjects page */
var subjGrid=$('#subjGrid');
if(subjGrid){
  var sLevel='all',sText='';
  function paintSubjects(){var n=0;
    $$('.subj-card',subjGrid).forEach(function(card){
      var show=(sLevel==='all'||card.dataset.level===sLevel)&&card.dataset.name.indexOf(sText)>-1;
      card.classList.toggle('hidden',!show);if(show)n++;});
    $('#subjCount').textContent=n+' subject'+(n===1?'':'s')+' found';
    $('#subjEmpty').classList.toggle('hidden',n>0);}
  $$('#subjFilters .chip').forEach(function(chip){chip.addEventListener('click',function(){
    $$('#subjFilters .chip').forEach(function(c){c.classList.remove('on')});chip.classList.add('on');
    sLevel=chip.dataset.level;paintSubjects();});});
  var ss=$('#subjSearch');if(ss)ss.addEventListener('input',function(){sText=ss.value.trim().toLowerCase();paintSubjects();});
  paintSubjects();}
/* search page */
var results=$('#results');
if(results&&window.OMT_CATALOGUE){
  var fLevel=$('#fLevel');(window.OMT_LEVELS||[]).forEach(function(n){
    var o=document.createElement('option');o.textContent=n;fLevel.appendChild(o);});
  var params=new URLSearchParams(location.search),q0=params.get('q')||'';
  var qInput=$('#q');qInput.value=q0;
  function esc(s){return String(s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
  function run(){
    var q=qInput.value.trim().toLowerCase(),lv=fLevel.value,ty=$('#fType').value,df=$('#fDiff').value;
    var hits=window.OMT_CATALOGUE.filter(function(it){
      if(lv!=='all'&&it.level!==lv)return false;
      if(ty!=='all'&&it.type!==ty)return false;
      if(df!=='all'&&it.diff!==df)return false;
      if(!q)return true;
      return (it.title+' '+it.sub+' '+it.level+' '+it.type).toLowerCase().indexOf(q)>-1;});
    var shown=hits.slice(0,60);
    results.innerHTML=shown.map(function(it){
      var badge=it.diff?'<span class="badge b-'+it.diff.toLowerCase()+'">'+esc(it.diff)+'</span>':'';
      return '<article class="card hover quiz-card"><div class="quiz-meta"><span class="badge b-soon">'+esc(it.type)+'</span>'+badge+'</div>'
        +'<div class="subj-ic">'+esc(it.icon)+'</div><h3>'+esc(it.title)+'</h3><p>'+esc(it.sub)+'</p>'
        +'<div class="foot"><span class="badge b-soon">'+esc(it.level)+'</span><a class="more" href="'+esc(it.href)+'">Open →</a></div></article>';}).join('');
    $('#resCount').textContent=hits.length+' result'+(hits.length===1?'':'s')+' found'+(hits.length>60?' (showing first 60)':'');
    $('#resEmpty').classList.toggle('hidden',hits.length>0);}
  $('#searchForm').addEventListener('submit',function(ev){ev.preventDefault();run();});
  qInput.addEventListener('input',run);
  [fLevel,$('#fType'),$('#fDiff')].forEach(function(el){el.addEventListener('change',run);});
  run();}
/* practice page */
var pGrid=$('#practiceGrid');
if(pGrid){var pDiff='All';
  function paintPractice(){var n=0,lv=$('#pLevel').value;
    $$('.quiz-card',pGrid).forEach(function(card){
      var show=(lv==='all'||card.dataset.level===lv)&&(pDiff==='All'||card.dataset.diff===pDiff);
      card.classList.toggle('hidden',!show);if(show)n++;});
    $('#pCount').textContent=n+' practice test'+(n===1?'':'s')+' found';
    $('#pEmpty').classList.toggle('hidden',n>0);}
  $$('[data-pdiff]').forEach(function(chip){chip.addEventListener('click',function(){
    $$('[data-pdiff]').forEach(function(c){c.classList.remove('on')});chip.classList.add('on');
    pDiff=chip.dataset.pdiff;paintPractice();});});
  $('#pLevel').addEventListener('change',paintPractice);paintPractice();}
/* daily date */
var td=$('#todayDate');
if(td)td.textContent=new Date().toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long',year:'numeric'});
/* quiz intro page */
var qt=$('#quizTitle');
if(qt){var p=new URLSearchParams(location.search);
  var title=p.get('title')||'Quiz',level=p.get('level')||'All levels',diff=p.get('difficulty')||'Medium';
  qt.textContent=title;$('#crumbTitle').textContent=title;
  $('#quizSub').textContent=level+' · '+diff+' difficulty';
  $('#metaLevel').textContent=level;$('#metaDiff').textContent=diff;
  document.title=title+' — Online MCQ Test';}
/* password show/hide */
$$('.toggle-pass').forEach(function(b){b.addEventListener('click',function(){
  var input=b.parentElement.querySelector('input');
  input.type=input.type==='password'?'text':'password';});});
function showMsg(id,text,ok){var m=document.getElementById(id);if(!m)return;
  m.textContent=text;m.className='msg '+(ok?'ok':'err');}
function validEmail(v){return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)}
/* register fallback (js/auth.js normally intercepts first) */
var reg=$('#registerForm');
if(reg)reg.addEventListener('submit',function(ev){ev.preventDefault();
  var name=$('#rgName').value.trim(),email=$('#rgEmail').value.trim(),
      level=$('#rgLevel').value,pass=$('#rgPass').value;
  if(name.length<2)return showMsg('regMsg','Please enter your full name.',false);
  if(!validEmail(email))return showMsg('regMsg','Please enter a valid email address.',false);
  if(!level)return showMsg('regMsg','Please select your education level.',false);
  if(pass.length<8)return showMsg('regMsg','Password must be at least 8 characters.',false);
  showMsg('regMsg','Student accounts are not connected yet — backend setup is pending. No account was created.',false);});
/* login fallback (js/auth.js normally intercepts first) */
var login=$('#loginForm');
if(login)login.addEventListener('submit',function(ev){ev.preventDefault();
  var email=$('#liEmail').value.trim(),pass=$('#liPass').value;
  if(!validEmail(email))return showMsg('loginMsg','Please enter a valid email address.',false);
  if(!pass)return showMsg('loginMsg','Please enter your password.',false);
  showMsg('loginMsg','Student accounts are not connected yet — backend setup is pending.',false);});
/* contact (message sending not connected yet) */
var contact=$('#contactForm');
if(contact)contact.addEventListener('submit',function(ev){ev.preventDefault();
  if($('#ctName').value.trim().length<2)return showMsg('contactMsg','Please enter your name.',false);
  if(!validEmail($('#ctEmail').value.trim()))return showMsg('contactMsg','Please enter a valid email address.',false);
  if($('#ctText').value.trim().length<5)return showMsg('contactMsg','Please write your message.',false);
  showMsg('contactMsg','Thank you for writing. Message sending is not connected yet, so your message was not delivered.',false);
  contact.reset();});
/* dashboard greeting + level */
var hello=$('#dashHello');
if(hello){var student=null;
  try{student=JSON.parse(localStorage.getItem('omt_student')||'null')}catch(e){}
  var sel=$('#dashLevel');
  if(student&&student.name){hello.textContent='Assalam-o-Alaikum, '+student.name+' 👋';
    $('#dashSub').textContent='Your Online MCQ Test learning progress at a glance.';}
  if(student&&student.level&&sel)sel.value=student.level;
  if(sel)sel.addEventListener('change',function(){
    var label=sel.options[sel.selectedIndex].text;
    $('#dashLevelMsg').textContent=sel.value?('✓ Dashboard level set to: '+label):'';
    try{var s=student||{};s.level=sel.value;localStorage.setItem('omt_student',JSON.stringify(s))}catch(e){}});}
})();

/* AnimatedContent: scroll-in rise + fade, stagger, once (vanilla, no GSAP) */
(function(){
"use strict";
var singles=Array.prototype.slice.call(document.querySelectorAll('[data-ac]'));
var staggerKids=[];
Array.prototype.forEach.call(document.querySelectorAll('[data-ac-stagger]'),function(box){
  Array.prototype.forEach.call(box.children,function(kid,i){
    kid.style.setProperty('--ac-delay',(Math.min(i,8)*80)+'ms');
    staggerKids.push(kid);});});
var mountKids=[];
Array.prototype.forEach.call(document.querySelectorAll('[data-ac-mount]'),function(box){
  Array.prototype.forEach.call(box.children,function(kid,i){
    kid.style.setProperty('--ac-delay',(Math.min(i,8)*80)+'ms');
    mountKids.push(kid);});});
var all=singles.concat(staggerKids);
function show(el){el.classList.add('ac-in');
  el.addEventListener('transitionend',function h(ev){
    if(ev.propertyName!=='opacity')return;
    el.removeEventListener('transitionend',h);el.classList.add('ac-done');});}
var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
if(reduce||!('IntersectionObserver' in window)){
  all.concat(mountKids).forEach(function(el){el.classList.add('ac-in','ac-done')});
  return;}
/* hero / page-hero: animate on load (mount trigger) */
requestAnimationFrame(function(){requestAnimationFrame(function(){
  mountKids.forEach(show);});});
/* everything else: animate when scrolled into view, once */
var io=new IntersectionObserver(function(entries){
  entries.forEach(function(en){
    if(en.isIntersecting){show(en.target);io.unobserve(en.target);}});
},{threshold:0.1,rootMargin:'0px 0px -6% 0px'});
all.forEach(function(el){io.observe(el)});
})();
