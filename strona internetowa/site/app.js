// pelny ruch: gdy system go nie ogranicza albo adres ma ?ruch
var RUCH=document.documentElement.classList.contains('ruch')||!matchMedia('(prefers-reduced-motion:reduce)').matches;

// intro jest w intro.js (tylko Start); INTRO = ile ms czekaja animacje strony
var INTRO=INTRO||0;

// naglowek Funkcji po slowie (czytnik ekranu dostaje caly tekst), reszta tresci sekcji wjezdza lagodnie
if(RUCH&&window.IntersectionObserver){
document.querySelectorAll('.sek h2').forEach(function(h){h.classList.add('rusz','nagl')});
document.querySelectorAll('.fun h1').forEach(function(h){var t=h.textContent.trim().split(/\s+/);h.setAttribute('aria-label',t.join(' '));h.textContent='';h.classList.add('rusz','slowa');
t.forEach(function(x,i){var s=document.createElement('span');s.textContent=x;s.setAttribute('aria-hidden','true');s.style.setProperty('--w',i);if(i)h.append(' ');h.append(s)})});
document.querySelectorAll('.sek .lead,.fun .lead,.pasek-cta,.pyt details,.final .btn').forEach(function(e){e.classList.add('rusz','wjazd')});
document.querySelectorAll('.pyt details').forEach(function(e,i){e.style.setProperty('--i',i)})}

// liczby licza od zera, zegar przewija godzine; run = start wszystkich liczb w danym bloku
function licz(e,czas,zwloka,rysuj){var t0,k=e._k=(e._k||0)+1;rysuj(0);requestAnimationFrame(function f(t){if(e._k!=k)return;t0=t0||t+zwloka;var p=Math.min(1,Math.max(0,(t-t0)/czas));rysuj(p);if(p<1)requestAnimationFrame(f)})}
function liczby(r){if(!RUCH)return;
r.querySelectorAll('.paski b,.ludzie b,.plytki b,.kpi b').forEach(function(e){var v=e.dataset.v=e.dataset.v||e.textContent;if(!/^\d+$/.test(v))return;
var i=+getComputedStyle(e).getPropertyValue('--i')||0,l=e.closest('.ludzie');
licz(e,l?v*50:900,l?250+i*120:250+i*100,function(p){e.textContent=l?Math.ceil(v*p):Math.round(v*(1-Math.pow(1-p,4)))})});
r.querySelectorAll('.godz').forEach(function(e){var v=e.dataset.v=e.dataset.v||e.textContent,d=v.split(':'),k=d[0]*60+ +d[1],o=parseFloat(getComputedStyle(e).getPropertyValue('--go'))*2;
licz(e,1400,100,function(p){var m=Math.round(o+(k-o)*(1-Math.pow(1-p,4)));e.textContent=('0'+Math.floor(m/60)).slice(-2)+':'+('0'+m%60).slice(-2)})})}

(function(){var n=document.querySelector('#nav'),b=document.querySelector('.burger');if(b)b.onclick=function(){var o=n.style.display=='flex';n.style.display=o?'':'flex';b.setAttribute('aria-expanded',!o)}})();

// lista funkcji w menu: mysz, klawiatura i dotyk (strzalka); Esc i wybor zamykaja; na telefonie wybor zamyka menu
(function(){var r=document.querySelector('.rozw'),m=document.querySelector('.burger'),b=r&&r.querySelector('.strz'),c;if(!r)return;
function set(o){clearTimeout(c);r.classList.toggle('otw',o);b.setAttribute('aria-expanded',o)}
r.addEventListener('pointerenter',function(e){if(e.pointerType=='mouse')set(true)});
r.addEventListener('pointerleave',function(e){if(e.pointerType=='mouse')c=setTimeout(function(){set(false)},150)});
r.addEventListener('focusin',function(e){if(e.target==r.firstElementChild&&e.target.matches(':focus-visible')&&!r.contains(e.relatedTarget))set(true)});
r.addEventListener('focusout',function(e){if(e.relatedTarget&&!r.contains(e.relatedTarget))set(false)});
b.onclick=function(){set(!r.classList.contains('otw'))};
document.addEventListener('pointerdown',function(e){if(!r.contains(e.target))set(false)});
document.addEventListener('keydown',function(e){if(e.key=='Escape'&&r.classList.contains('otw')){var w=r.contains(document.activeElement);set(false);if(w)b.focus()}});
r.querySelector('ul').addEventListener('click',function(e){if(!e.target.closest('a'))return;set(false);if(m.offsetWidth&&m.getAttribute('aria-expanded')=='true')m.click()})})();

// kurierzy startuja dopiero, gdy widac panel (na telefonie jest pod ekranem)
(function(){var w=document.querySelector('.mock-wrap'),k=document.querySelector('.kur');
if(!w||!k||!window.IntersectionObserver||k.getBoundingClientRect().top<innerHeight*.85)return;
w.classList.add('czeka');
new IntersectionObserver(function(e,o){if(e[0].isIntersecting){o.disconnect();w.style.setProperty('--t0','1.2s');w.classList.remove('czeka')}},{threshold:.5}).observe(k)})();

// karty ruszaja, gdy wjada na ekran
(function(){if(!window.IntersectionObserver)return;
var o=new IntersectionObserver(function(l){l.forEach(function(e){if(e.isIntersecting){o.unobserve(e.target);e.target.classList.remove('przed');liczby(e.target)}})},{threshold:.25});
document.querySelectorAll('.karta,.rusz').forEach(function(k){k.classList.add('przed');o.observe(k)})})();

// zakladki: klik albo strzalki; ukryty panel po pokazaniu sam odtwarza animacje od nowa
document.querySelectorAll('[role=tablist]').forEach(function(l,n){var b=[].slice.call(l.children),p=b.map(function(x,i){for(var e=l;i-->=0;)e=e.nextElementSibling;return e});
function pokaz(k,f){var s=[].indexOf.call(p,p.filter(function(x){return !x.hidden})[0]);if(f!=null&&s!=k)p[s].classList.add('byl');b.forEach(function(x,i){var o=i==k;x.setAttribute('aria-selected',o);x.tabIndex=o?0:-1;p[i].hidden=!o});if(g)ustaw();if(f)b[k].focus();if(f!=null&&!p[k].classList.contains('byl'))[p[k]].concat([].slice.call(p[k].querySelectorAll('.karta'))).forEach(function(x){if(x.matches('.karta,.rusz')&&!x.classList.contains('przed'))liczby(x)})}
var g;function ustaw(){var x=l.querySelector('[aria-selected=true]');g.style.width=x.offsetWidth+'px';g.style.height=x.offsetHeight+'px';g.style.transform='translate('+x.offsetLeft+'px,'+x.offsetTop+'px)'}
b.forEach(function(x,i){x.id='z'+n+i;p[i].id='p'+n+i;x.setAttribute('aria-controls',p[i].id);p[i].setAttribute('aria-labelledby',x.id);
x.onclick=function(){pokaz(i,0)};x.onkeydown=function(e){var d=e.key=='ArrowRight'?1:e.key=='ArrowLeft'?-1:0;if(d){e.preventDefault();pokaz((i+d+b.length)%b.length,1)}}});pokaz(0);
if(window.ResizeObserver){g=document.createElement('i');g.className='suwak';g.setAttribute('aria-hidden','true');l.append(g);l.classList.add('ma-suwak');new ResizeObserver(ustaw).observe(l)}});

// droga zamowienia: wybor sklepu zmienia nitki, kuriera i odtwarza etapy; sklepy zmieniaja sie same przez jeden obieg albo do pierwszego klikniecia
(function(){var t=document.querySelector('.tok');if(!t)return;var b=t.querySelectorAll('.str button'),k=t.querySelectorAll('.cel li'),n=t.querySelectorAll('.nitki'),z=t.querySelector('.zlec'),a=0,c;
function wybierz(i){a=i;b.forEach(function(y,m){y.setAttribute('aria-pressed',m==i);k[m].classList.toggle('on',m==i);n.forEach(function(s){s.children[m].classList.toggle('on',m==i)})});
n.forEach(function(s){var o=s.querySelector('.puls');if(o)o.remove();if(RUCH){o=s.children[i].cloneNode();o.setAttribute('class','puls');s.append(o)}});
t.querySelector('[data-skad]').textContent=b[i].firstElementChild.alt;t.querySelector('[data-dokad]').textContent=k[i].firstElementChild.alt;
z.style.display='none';z.offsetWidth;z.style.display=''}
b.forEach(function(x,i){x.onclick=function(){clearInterval(c);c=-1;z.setAttribute('aria-live','polite');wybierz(i)}});
if(RUCH&&window.IntersectionObserver){wybierz(0);new IntersectionObserver(function(e){if(c==-1)return;clearInterval(c);if(e[0].isIntersecting)c=setInterval(function(){if(t.matches(':hover,:focus-within'))return;wybierz((a+1)%b.length);if(!a){clearInterval(c);c=-1}},6500)},{threshold:.4}).observe(t)}})();

// panel w hero zyje: liczby startuja od zera, potem zamowienia przechodza dalej (6 krokow i stop)
(function(){var k=document.querySelector('.kpis');if(!k||!RUCH||!window.IntersectionObserver)return;var b=k.querySelectorAll('b'),p=document.querySelectorAll('.prog i'),s=[24,11,38],n=0;
new IntersectionObserver(function(e,o){if(!e[0].isIntersecting)return;o.disconnect();setTimeout(function(){liczby(k)},700+INTRO);
setTimeout(function(){var c=setInterval(function(){if(document.hidden||k.parentNode.matches(':hover'))return;var z=n++%3,d=(z+1)%3;
if(z<2){s[z]--;s[d]++}else s[0]++;
(z<2?[z,d]:[0]).forEach(function(i){b[i].textContent=s[i];p[i].style.flexGrow=s[i];b[i].classList.remove('skok');b[i].offsetWidth;b[i].classList.add('skok')});if(n>5)clearInterval(c)},2600)},4500+INTRO)},{threshold:.5}).observe(k)})();

// swiatlo za kursorem i przechyl panelu
if(RUCH&&matchMedia('(hover:hover)').matches){
document.querySelectorAll('.karta,.pora,.zlec,.dzis,.teraz-v').forEach(function(e){e.classList.add('lampa');e.addEventListener('pointermove',function(v){var r=e.getBoundingClientRect();e.style.setProperty('--mx',v.clientX-r.left+'px');e.style.setProperty('--my',v.clientY-r.top+'px')})});
(function(){var h=document.querySelector('.hero'),w=document.querySelector('.mock-wrap');if(!w)return;var x=0,y=0,cx=0,cy=0,g=0;
function krok(){cx+=(x-cx)*.07;cy+=(y-cy)*.07;var s=Math.abs(x-cx)+Math.abs(y-cy)<.002;if(s){cx=x;cy=y}w.style.setProperty('--px',cx.toFixed(4));w.style.setProperty('--py',cy.toFixed(4));g=s?0:requestAnimationFrame(krok)}
function cel(a,b){x=a;y=b;if(!g)g=requestAnimationFrame(krok)}
h.addEventListener('pointermove',function(e){cel(e.clientX/innerWidth*2-1,Math.min(1,e.clientY/innerHeight*2-1))});h.addEventListener('pointerleave',function(){cel(0,0)})})()}

// wybor jezyka zamyka sie po kliknieciu obok i klawiszem Esc
(function(){var j=document.querySelector('.jez');if(!j)return;document.addEventListener('click',function(e){if(!j.contains(e.target))j.open=false});
j.onkeydown=function(e){if(e.key=='Escape'&&j.open){j.open=false;j.firstElementChild.focus()}}})();

// pas z logami: kopie listy daja petle bez przerwy; przy wylaczonych animacjach zostaje zwykla lista
(function(){if(!RUCH)return;
document.querySelectorAll('.tor').forEach(function(t){var u=t.firstElementChild;t.classList.add('jedzie');
var w=u.offsetWidth,n=Math.ceil(Math.max(innerWidth,2560)/w);t.style.setProperty('--s',w/38+'s');
while(n--){var k=u.cloneNode(true);k.setAttribute('aria-hidden','true');t.appendChild(k)}})})();

// podglad ?ruch zostaje przy przechodzeniu miedzy podstronami
if(document.documentElement.classList.contains('ruch'))document.querySelectorAll('a[href*=".html"]').forEach(function(a){var p=a.href.split('#');a.href=p[0]+'?ruch'+(p[1]?'#'+p[1]:'')});
