// intro: rysowana postac wychodzi z tunelu, szkicuje palcem flage, flaga rozblyska i nabiera kolorow; klik, klawisz albo przewiniecie pomija
// uklad postaci: 1 jednostka = ok. 1 cm, (0,0) miedzy stopami, y w dol; srodek flagi i punkt zbiegu tunelu na wysokosci FY
var INTRO=0;
(function(){var h=document.documentElement;if(!h.classList.contains('intro'))return;
var o=document.createElement('div'),cv=document.createElement('canvas'),c=cv.getContext('2d');if(!c||!o.animate){h.classList.remove('intro');return}
INTRO=5600;o.id='intro';o.setAttribute('aria-hidden','true');o.append(cv);document.body.append(o);
var FY=-116,F=130/220,PI=Math.PI,W,H,D,S,X,Y,A=document.createElement('canvas'),a=A.getContext('2d'),B=document.createElement('canvas'),b=B.getContext('2d'),fl=document.createElement('canvas'),dym=document.createElement('canvas');
function rozmiar(){W=innerWidth;H=innerHeight;D=Math.min(devicePixelRatio||1,1.5);[cv,A,B].forEach(function(e){e.width=W*D;e.height=H*D});S=Math.min(H/146,W*.92/130);X=W/2;Y=H/2+S*3}
rozmiar();addEventListener('resize',rozmiar);
function kl(v){return v<0?0:v>1?1:v}function od(t,p,k){return kl((t-p)/(k-p))}function io(p){return p<.5?4*p*p*p:1-Math.pow(2-2*p,3)/2}function wy(p){return 1-Math.pow(1-p,3)}function mi(x,y,p){return x+(y-x)*p}
function los(i){var v=Math.sin(i*127.1+11.7)*43758.5453;return v-Math.floor(v)}
function ks(g,kolor,grub,d){g.strokeStyle=kolor;g.lineWidth=grub;g.stroke(new Path2D(d))}function wp(g,kolor,d){g.fillStyle=kolor;g.fill(new Path2D(d))}

// miekka plama swiatla albo cienia; m(): tlo odcinka z walcowym swiatlocieniem
function pl(g,x,y,rx,ry,k,al,ob){g.save();g.translate(x,y);g.rotate(ob||0);g.scale(rx,ry);var r=g.createRadialGradient(0,0,0,0,0,1);r.addColorStop(0,'rgba('+k+','+al+')');r.addColorStop(.5,'rgba('+k+','+al*.45+')');r.addColorStop(1,'rgba('+k+',0)');g.fillStyle=r;g.fillRect(-1,-1,2,2);g.restore()}
function walec(g,x0,y0,x1,y1,r,kol){var k=Math.atan2(y1-y0,x1-x0)+PI/2,q=g.createLinearGradient(x0+r*Math.cos(k),y0+r*Math.sin(k),x0-r*Math.cos(k),y0-r*Math.sin(k));kol.forEach(function(v,i){q.addColorStop(i/(kol.length-1),v)});return q}
function obraz(w,h,sk,x,y,f){var e=document.createElement('canvas');e.width=w*sk;e.height=h*sk;var g=e.getContext('2d');g.scale(sk,sk);g.translate(-x,-y);f(g);return function(c){c.drawImage(e,x,y,w,h)}}

// obrazki pomocnicze: flaga w kolorach i klab dymu
(function(){fl.width=880;fl.height=640;var g=fl.getContext('2d');g.scale(4,4);g.translate(110,80);g.fillStyle='#eef3fb';g.fillRect(-110,-80,220,160);g.fillStyle='#0038b8';g.fillRect(-110,-65,220,25);g.fillRect(-110,40,220,25);
g.strokeStyle='#0038b8';g.lineWidth=5.5;[-1,1].forEach(function(s){g.beginPath();troj(s).slice(0,3).forEach(function(p){g.lineTo(p[0],p[1])});g.closePath();g.stroke()});
dym.width=dym.height=256;g=dym.getContext('2d');var r=g.createRadialGradient(128,128,0,128,128,128);r.addColorStop(0,'rgba(120,160,215,.30)');r.addColorStop(.5,'rgba(90,130,190,.11)');r.addColorStop(1,'rgba(80,120,180,0)');g.fillStyle=r;g.fillRect(0,0,256,256)})();
function troj(s){return[-90,30,150,270].map(function(k){k*=PI/180;return[37*Math.cos(k),s*37*Math.sin(k)]})}

// droga palca: [start, koniec, punkty we wspolrzednych flagi 220 x 160]
var R=[[2300,2680,[[-104,-52.5],[104,-52.5]]],[2820,3200,[[104,52.5],[-104,52.5]]],[3360,3860,troj(1)],[3960,4460,troj(-1)]],BL=4480;
function pkt(q,p){var n=q.length-1,i=Math.min(n-1,Math.floor(p*n)),k=p*n-i;return[mi(q[i][0],q[i+1][0],k),mi(q[i][1],q[i+1][1],k)]}
function palec(t){for(var i=0;i<R.length;i++){var r=R[i];if(t<r[0]){if(!i)return r[2][0];var z=R[i-1],k=io(od(t,z[1],r[0])),e=z[2][z[2].length-1];return[mi(e[0],r[2][0][0],k),mi(e[1],r[2][0][1],k)]}if(t<=r[1])return pkt(r[2],io(od(t,r[0],r[1])))}var l=R[3][2];return l[3]}

// konczyna z dwoch odcinkow; lokiec wygina sie w strone z
function staw(x0,y0,x1,y1,l1,l2,z){var dx=x1-x0,dy=y1-y0,d=Math.min(Math.hypot(dx,dy),l1+l2-.1),u=Math.atan2(dy,dx),k=Math.acos(kl((l1*l1+d*d-l2*l2)/(2*l1*d)+1e-9)),g=u+z*k;return[x0+l1*Math.cos(g),y0+l1*Math.sin(g)]}
function odc(g,x0,y0,r0,x1,y1,r1){var k=Math.atan2(y1-y0,x1-x0);g.beginPath();g.arc(x0,y0,r0,k+PI/2,k-PI/2);g.arc(x1,y1,r1,k-PI/2,k+PI/2);g.closePath();g.fill()}

function reka(g,sx,sy,hx,hy,z,kier,wskaz){var e=staw(sx,sy,hx,hy,31,28,z),k=Math.atan2(hy-e[1],hx-e[0]),k0=Math.atan2(e[1]-sy,e[0]-sx),T=['#0d1426','#1d2949','#2b3a63','#1c2746','#0c1222'],q,i;
g.fillStyle=walec(g,sx,sy,e[0],e[1],8,T);odc(g,sx,sy,7.9,e[0],e[1],6.5);g.fillStyle=walec(g,e[0],e[1],hx,hy,6.5,T);odc(g,e[0],e[1],6.5,hx,hy,4.9);
// faldy przy lokciu i na rekawie
g.save();g.translate(e[0],e[1]);g.rotate(k);[[2,-1,5,1.6,.5],[7,1.5,4.6,1.2,.35],[14,-1,4.2,1.3,.25],[21,1,3.8,1.1,.22]].forEach(function(v){pl(g,v[0],v[1],v[3],v[2],'4,7,16',v[4],.45*z);pl(g,v[0]+2,v[1],v[3],v[2]*.8,'96,122,178',v[4]*.38,.45*z)});g.rotate(k0-k);[[-4,0,5,1.4,.4],[-10,1,5,1.5,.25],[-19,0,6,2,.22]].forEach(function(v){pl(g,v[0],v[1],v[3],v[2],'4,7,16',v[4],-.4*z);pl(g,v[0]+2.2,v[1],v[3],v[2]*.8,'96,122,178',v[4]*.35,-.4*z)});g.restore();
g.save();g.translate(hx,hy);g.rotate(k);q=g.createLinearGradient(0,-4.2,0,4.2);q.addColorStop(0,'#aab6c9');q.addColorStop(.45,'#f6f8fc');q.addColorStop(1,'#9aa7bd');g.fillStyle=q;g.beginPath();g.moveTo(-.8,-4.3);g.quadraticCurveTo(.6,0,-.8,4.3);g.lineTo(1.9,4);g.quadraticCurveTo(3.1,0,1.9,-4);g.fill();pl(g,-.4,0,1.2,4.6,'4,7,16',.55);g.rotate(kier-k);g.lineCap=g.lineJoin='round';
function pa(d,gr){ks(g,'#a86f53',gr,d);ks(g,'#d6a081',gr*.78,d);ks(g,'rgba(250,212,184,.55)',gr*.28,d)}
q=g.createLinearGradient(0,-4.5,0,5);q.addColorStop(0,'#e3b394');q.addColorStop(.5,'#d09a7a');q.addColorStop(1,'#a2694e');
if(wskaz){wp(g,q,'M1.500-3.200C4-4.600 7.500-4.300 9.600-3C11-1.500 10.800 3 9 4.700C6.500 5.600 3.500 4.600 1.500 3.200Z');
pa('M8.600 4.200Q11 4.800 9.200 5.200',2);pa('M8.800 2.500Q12 2.900 9.900 4',2.200);pa('M8.800.500Q12.600.900 10.400 2.400',2.300);
pa('M7.800-2.200L11.600-1.800L15.400 0',2.500);wp(g,'rgba(255,232,218,.8)','M14.600-.900Q16-.600 16.100.100L14.700-.100Z');pa('M3.600-2.900Q6.500-3.900 9.200-.700',2.200);pl(g,5,1.500,4,3,'110,60,42',.3)}
else{wp(g,q,'M1.400-3.200C4-4.500 7-4.300 8.800-3.600L9 3.300C6 4.300 3.500 3.900 1.400 3.200Z');pa('M8.300 2.700Q12 2.900 13.600 2.100',1.900);pa('M8.300 1Q13 1.300 15 .700',2.100);pa('M8.300-.900Q13.500-.800 15.600-.900',2.200);pa('M8.300-2.700Q12.500-3 14.700-2.300',2.100);pa('M3.200-3.300Q7-5.600 10.200-4.200',2.100);pl(g,5,0,4,3.500,'255,220,196',.22)}
g.restore()}

function glowa(g,mruk){var q;g.lineCap='round';g.lineJoin='round';
g.fillStyle='#c58d6e';[-1,1].forEach(function(s){g.beginPath();g.ellipse(s*48,0,8,15,s*.12,0,7);g.fill()});
ks(g,'rgba(120,66,44,.6)',2,'M-50-7q-4 7 1 14M50-7q4 7-1 14');
q=g.createLinearGradient(-50,0,50,0);q.addColorStop(0,'#bb8366');q.addColorStop(.22,'#dfae8e');q.addColorStop(.6,'#ebbf9f');q.addColorStop(1,'#b98164');
wp(g,q,'M-46-20C-50 8-51 28-47 43C-40 61-19 68 0 68C19 68 40 61 47 43C51 28 50 8 46-20C46-62 25-76 0-76C-25-76-46-62-46-20Z');
// cienie: skronie, policzki, podbrodek
g.save();g.clip(new Path2D('M-46-20C-50 8-51 28-47 43C-40 61-19 68 0 68C19 68 40 61 47 43C51 28 50 8 46-20C46-62 25-76 0-76C-25-76-46-62-46-20Z'));
var C='96,48,32',J='255,226,200';[[0,-66,50,20,C,.5],[0,70,44,15,C,.55],[0,-38,32,17,J,.42],[0,57,14,9,J,.35],[0,45.500,14,5,C,.42],[0,27.500,13,5,C,.42],[0,6,4.500,20,J,.55],[0,14,7,6,J,.4],[0,-19,8,9,C,.22]].forEach(function(v){pl(g,v[0],v[1],v[2],v[3],v[4],v[5])});
[-1,1].forEach(function(s){[[48,0,14,60,C,s<0?.75:.5,0],[38,40,17,26,C,.5,.35],[29,15,14,9,J,.45,-.2],[22,-6,18,11,C,.5,0],[8,4,5,17,C,.34,.1],[25,10,12,5,C,.28,.1],[20,30,7,15,C,.34,-.5],[31,47,8,12,C,.25,-.3],[26,-24,14,5,J,.3,.1],[14,20,5,4,C,.2,0]].forEach(function(v){pl(g,s*v[0],v[1],v[2],v[3],v[4],v[5],s*v[6])});pl(g,s*52,10,9,60,'90,170,255',.55)});
pl(g,-26,24,13,10,'200,84,66',.13);pl(g,26,24,13,10,'200,84,66',.13);
// drobna struktura skory
for(var i=0;i<1500;i++){g.fillStyle=los(i+900)<.5?'rgba(110,58,40,.10)':'rgba(255,232,212,.10)';g.beginPath();g.arc(los(i)*100-50,los(i+3000)*146-76,.35+.5*los(i+500),0,7);g.fill()}
g.restore();
ks(g,'rgba(135,78,54,.30)',1.1,'M-24-34Q0-40 24-34M-21-27Q0-32 21-27');ks(g,'rgba(135,78,54,.38)',1.2,'M-4-18l-1 8M4-18l1 8');
// oczy
[-1,1].forEach(function(s){g.save();g.scale(s,1);wp(g,'rgba(120,66,48,.18)','M8-5C14-14 30-14 37-5C32 5 14 6 8-5Z');
if(!mruk){wp(g,'#e6e1da','M12-3C16-9 27-9 32-2C27 3 17 3 12-3Z');g.fillStyle='#3d2a1e';g.beginPath();g.arc(22,-3.4,4.2,0,7);g.fill();g.fillStyle='#0c0806';g.beginPath();g.arc(22,-3.4,2,0,7);g.fill();ks(g,'rgba(60,30,22,.45)',1.8,'M13-4.500C17-9 27-9 31.500-3');g.fillStyle='rgba(255,255,255,.95)';g.beginPath();g.arc(22+s*1.4,-5,.9,0,7);g.fill()}
ks(g,'#6d432f',2.4,mruk?'M11-2Q22 2 33-1':'M11-3.5C16-10 27-10 33-1.5');ks(g,'rgba(130,74,52,.6)',1.5,'M12-9Q22-14 34-6');
ks(g,'rgba(130,74,52,.42)',1.2,'M12 5Q21 11 32 5');ks(g,'rgba(130,74,52,.24)',1,'M14 10Q22 15 31 10M36-3l6-3M36 1l6 2');
wp(g,'rgba(92,90,94,.55)','M7-13C14-21 28-23 38-13C30-17 18-16 8-10Z');for(var i=0;i<46;i++){var u=i/45,x=7+u*31,y=-11.5-Math.sin(u*2.4)*6+los(i+70)*3.500;ks(g,['rgba(70,68,74,.7)','rgba(150,152,160,.75)','rgba(214,218,224,.7)'][i%3],.7,'M'+x+' '+y+'l'+(2.500+u*2)+' '+(-2.600+u*4))}g.restore()});
// nos, bruzdy, usta
ks(g,'rgba(125,70,48,.16)',1.6,'M-5-6Q-6 8-11 16M6-6Q7 8 11 16');pl(g,-10,18,5,6,'150,86,62',.45);pl(g,10,18,5,6,'150,86,62',.45);pl(g,0,17,8,7,'246,204,178',.5);ks(g,'rgba(82,38,26,.75)',1.7,'M-9 22Q-6.500 20.500-3.500 23M9 22Q6.500 20.500 3.500 23');
ks(g,'rgba(125,70,48,.46)',1.5,'M-14 17Q-25 26-26 40M14 17Q25 26 26 40');ks(g,'rgba(125,70,48,.26)',1.3,'M-31 42Q-29 52-22 57M31 42Q29 52 22 57');
wp(g,'#b5705e','M-17 37C-9 33-4 35 0 35.500C4 35 9 33 17 36C9 45-9 45-17 37Z');pl(g,0,42,11,2.600,'240,180,160',.45);ks(g,'#6e3526',1.6,'M-18 37Q-8 39 0 38.500Q9 39 19 35');ks(g,'rgba(125,70,48,.28)',1.3,'M-8 49Q0 46 8 49');
// siwe wlosy zaczesane na bok
q=g.createLinearGradient(-50,-90,50,-20);q.addColorStop(0,'#e9ecef');q.addColorStop(.5,'#c9ced5');q.addColorStop(1,'#969eaa');
wp(g,q,'M-49 2C-57-30-54-62-32-78C-6-93 34-88 48-64C55-46 54-20 49 2L44-10C45-30 42-42 36-51C16-47-12-50-30-60C-38-50-44-36-45-10Z');
g.save();g.clip(new Path2D('M-49 2C-57-30-54-62-32-78C-6-93 34-88 48-64C55-46 54-20 49 2L44-10C45-30 42-42 36-51C16-47-12-50-30-60C-38-50-44-36-45-10Z'));
pl(g,6,-52,52,10,'70,78,94',.6);pl(g,0,-78,40,11,'255,255,255',.6);pl(g,-50,-20,10,40,'70,78,94',.4);pl(g,50,-20,10,40,'60,68,86',.55);
for(i=0;i<230;i++){var v=los(i+21),w=los(i+321),x0=-38+v*16,y0=-60-v*24+w*5;ks(g,['rgba(96,104,120,.38)','rgba(255,255,255,.5)','rgba(160,168,182,.5)'][i%3],.5+.6*w,'M'+x0+' '+y0+'C'+(x0+22)+' '+(y0+2-v*10)+' '+(18+w*8)+' '+(-56-v*32)+' '+(52)+' '+(-50-v*22+w*6))}
for(i=0;i<110;i++){var v=los(i+51),w=los(i+451),n=i%2?1:-1;ks(g,i%3?'rgba(250,252,255,.4)':'rgba(96,104,120,.42)',.5+.5*w,'M'+n*(37+v*8)+' '+(-64+w*10)+'Q'+n*(46+v*6)+' -40 '+n*(45+v*5)+' '+(-12+w*14))}g.restore()}
var gl=[0,1].map(function(m){return obraz(124,172,4,-62,-96,function(g){glowa(g,m)})});

// tulow: szyja, marynarka, koszula, krawat
var tul=obraz(64,96,9,-32,-164,function(g){var q;q=g.createLinearGradient(-9,0,9,0);q.addColorStop(0,'#7c4b37');q.addColorStop(.5,'#b98264');q.addColorStop(1,'#74442f');wp(g,q,'M-8.500-162L8.500-162L10-149L0-143L-10-149Z');
q=g.createLinearGradient(-24,0,24,0);q.addColorStop(0,'#141c32');q.addColorStop(.3,'#263459');q.addColorStop(.7,'#202c4c');q.addColorStop(1,'#111829');
wp(g,q,'M-9-154C-16-150-25-149-28.500-141C-29-134-25-126-22-118C-20-108-21-96-23-79Q0-73 23-79C21-96 20-108 22-118C25-126 29-134 28.500-141C25-149 16-150 9-154L0-118Z');
g.save();g.clip(new Path2D('M-9-154C-16-150-25-149-28.500-141C-29-134-25-126-22-118C-20-108-21-96-23-79Q0-73 23-79C21-96 20-108 22-118C25-126 29-134 28.500-141C25-149 16-150 9-154L0-118Z'));
[[-25,-110,9,34,'4,7,16',.75,0],[25,-110,9,34,'4,7,16',.75,0],[-13,-128,8,14,'104,130,188',.3,.2],[13,-128,8,14,'104,130,188',.26,-.2],[0,-96,16,3,'4,7,16',.4,.12],[-9,-101,11,2.200,'4,7,16',.45,.4],[9,-101,11,2.200,'4,7,16',.45,-.4],[-10,-98.500,11,1.800,'110,136,194',.3,.4],[10,-98.500,11,1.800,'110,136,194',.3,-.4],[-12,-86,3,11,'104,130,188',.2,.1],[13,-87,3,11,'104,130,188',.2,-.1],[-7,-85,2.500,12,'4,7,16',.35,.1],[8,-85,2.500,12,'4,7,16',.3,-.1],[-22,-145,9,4,'120,146,204',.32,-.35],[22,-145,9,4,'120,146,204',.32,.35],[-21,-128,3,13,'4,7,16',.6,-.2],[21,-128,3,13,'4,7,16',.6,.2],[0,-76,26,5,'4,7,16',.5,0]].forEach(function(v){pl(g,v[0],v[1],v[2],v[3],v[4],v[5],v[6])});
// splot tkaniny
g.lineWidth=.12;for(var i=0;i<150;i++){g.strokeStyle=i%2?'rgba(150,172,220,.10)':'rgba(0,0,0,.16)';g.beginPath();g.moveTo(-50+i*.75,-156);g.lineTo(-85+i*.75,-72);g.stroke()}g.restore();
wp(g,'#f3f6fb','M-9-154L0-147L9-154L10-149L1-115L-1-115L-10-149Z');pl(g,-5,-132,3,18,'70,90,130',.5,-.25);pl(g,5,-132,3,18,'70,90,130',.5,.25);wp(g,'#dbe3ef','M-9-155L-1.500-148L-6-142L-11-151ZM9-155L1.500-148L6-142L11-151Z');
wp(g,'#1673e6','M-2.600-148.500L2.600-148.500L1.900-144L3.700-122L0-114L-3.700-122L-1.900-144Z');pl(g,-2.400,-130,1.600,18,'4,30,80',.6);pl(g,2.600,-130,1.500,18,'4,30,80',.5);pl(g,0,-147,9,5,'20,24,40',.55);pl(g,-.300,-134,.900,12,'150,205,255',.5);ks(g,'rgba(255,255,255,.28)',.7,'M-2.600-139L2.200-142M-3-132L2.800-135.500M-3.300-125L3.300-129');ks(g,'#0d4a9c',.6,'M-2-144.200L2-144.200');
g.save();g.translate(0,1.200);wp(g,'rgba(3,6,14,.45)','M-9.500-154L-18-141L-12.500-138L-16-135.500L-.500-111.500L0-118L-10-149ZM9.500-154L18-141L12.500-138L16-135.500L.500-111.500L0-118L10-149Z');g.restore();q=g.createLinearGradient(-17,-150,17,-118);q.addColorStop(0,'#35477a');q.addColorStop(.45,'#222f54');q.addColorStop(.55,'#2c3c68');q.addColorStop(1,'#1b2644');wp(g,q,'M-9.500-154L-17-141L-12-138.500L-15-136L-.5-113L0-118L-10-149ZM9.500-154L17-141L12-138.500L15-136L.5-113L0-118L10-149Z');ks(g,'rgba(6,10,22,.7)',.6,'M-17-141L-12-138.500L-15-136L-.5-113M17-141L12-138.500L15-136L.5-113M-.3-113Q1-95 2.500-76M-19-98L-10-97M19-98L10-97M-22-118Q-19-128-21-138M22-118Q19-128 21-138');
wp(g,'#f3f6fb','M11-131L18-132L18-130.500L11-129.500Z');g.fillStyle='#0a0f1d';g.beginPath();g.arc(.2,-109,1.100,0,7);g.arc(.8,-98,1.100,0,7);g.fill();
g.fillStyle='#eef3fb';g.fillRect(-13.600,-146.200,3.600,2.500);g.fillStyle='#0b84ff';g.fillRect(-13.600,-145.800,3.600,.5);g.fillRect(-13.600,-144.500,3.600,.5);});

// cala postac; f = faza kroku, m = sila kroku (0 stoi), t2 = cel palca albo null, k = ile reki uniesione
function postac(g,f,m,t2,k,mruk,unies){var s=Math.sin(f),bob=-Math.abs(Math.cos(f))*2.4*m,q;
function noga(z,v,c1){var l=Math.max(0,Math.cos(f)*(z<0?1:-1))*7*m,fy=-5+v*6*m-l,ky=-50+v*3.5*m-l*.9,fx=z*(9.5-2*m),kx=z*(10.5-m);
g.fillStyle='#07090f';g.beginPath();g.ellipse(fx+z,fy+1.5,5.800,5.600+v*2*m,0,0,7);g.fill();pl(g,fx+z-1,fy+3.500,3,2,'190,215,255',.55);g.fillStyle=walec(g,z*9.5,-92,kx,ky,10,c1);odc(g,z*9.5,-92,10.6,kx,ky,8+v*m);g.fillStyle=walec(g,kx,ky,fx,fy-5,8,c1);odc(g,kx,ky,8+v*m,fx,fy-5,6.4+v*m);pl(g,kx,ky,8,3,'4,7,16',.4,.3*z);pl(g,kx,ky+4,7,2.500,'96,122,178',.16,.3*z);pl(g,fx,fy-9,6,2.500,'4,7,16',.45,-.2*z);pl(g,z*6,-84,5,14,'4,7,16',.4);ks(g,'rgba(90,120,180,.22)',.8,'M'+z*9.5+' -88L'+kx+' '+ky+'L'+fx+' '+(fy-4))}
var n=[[-1,s],[1,-s]];if(s>0)n.reverse();n.forEach(function(v,i){noga(v[0],v[1],i?['#0a1020','#1a2442','#253256','#182140','#0a0f1e']:['#070b16','#121a30','#19233f','#111829','#070b15'])});
g.save();g.translate(Math.sin(f)*1.6*m,bob);var le=t2?t2[0]*k:0;g.translate(le*.05,-85);g.rotate(le*.0013+Math.sin(f)*.018*m);g.translate(0,85);
// lewa reka postaci (po prawej stronie ekranu)
var zs=s*m;reka(g,21.5,-138.5,28-zs*4,-82-Math.max(0,zs)*9,-1,PI/2+.06,0);
if(k<.5)reka(g,-21.5,-138.5,-28-zs*4,-82-Math.max(0,-zs)*9,1,PI/2-.06,0);
tul(g);
g.save();g.translate(le*.02,-167-unies);g.rotate(le*.0012-Math.sin(f)*.015*m);g.scale(.238,.2);gl[mruk?1:0](g);g.restore();
g.restore();
if(k>=.5||k>0&&t2){var tx=t2[0],ty=t2[1],x0=-21+le*.11,y0=-138.5-le*.02,rx=-28,ry=-82,w=io(k),px=mi(rx,tx,w),py=mi(ry+15,ty,w),d=mi(PI/2,Math.atan2(ty-y0-14,tx-x0),w);
if(k>=.5)reka(g,x0,y0,px-15.500*Math.cos(d),py-15.500*Math.sin(d),1,d,1)}}

function tunel(t,g){var i,z,mig=1+.7*od(t,BL,BL+120)*(1-od(t,BL+120,BL+900));
g.fillStyle='#05070c';g.fillRect(0,0,W,H);
var sw=od(t,60,500)*mig,r=g.createRadialGradient(X,Y,0,X,Y,S*92);r.addColorStop(0,'rgba(214,234,255,'+.95*sw*(1-.55*od(t,900,2200))+')');r.addColorStop(.16,'rgba(90,170,255,'+.62*sw+')');r.addColorStop(.5,'rgba(11,100,220,'+.26*sw+')');r.addColorStop(1,'rgba(11,80,200,0)');g.fillStyle=r;g.fillRect(0,0,W,H);
g.save();g.globalCompositeOperation='lighter';
// snopy swiatla
for(i=0;i<8;i++){var k=(i-3.500)*.30+Math.sin(t/900+i*1.700)*.10,L=Math.hypot(W,H),y0=Y-S*95,al=.11*od(t,250+i*70,750+i*70)*mig;r=g.createLinearGradient(X,y0,X+Math.sin(k)*L*.6,y0+Math.cos(k)*L*.6);r.addColorStop(0,'rgba(110,185,255,'+al*1.500+')');r.addColorStop(1,'rgba(40,120,255,0)');g.fillStyle=r;g.beginPath();g.moveTo(X+(i-3.500)*S*9,y0);g.lineTo(X+(i-3.500)*S*9+Math.sin(k-.07)*L,y0+Math.cos(k-.07)*L);g.lineTo(X+(i-3.500)*S*9+Math.sin(k+.07)*L,y0+Math.cos(k+.07)*L);g.fill()}
// ledowe bramy tunelu zapalaja sie od konca
var hw=Math.max(115,W/S*.40);for(i=0;i<8;i++){z=[9,6.500,4.800,3.600,2.700,2.050,1.550,1.180][i];var on=od(t,120+i*150,260+i*150);if(!on)continue;on*=(.45+.55*Math.max(0,1-Math.abs(t-260-i*150)/350)+.10*Math.sin(t/160+i))*mig;var a1=hw*S/z,g1=Y-92*S/z,d1=Y-FY*S/z;
g.beginPath();g.moveTo(X-a1,d1);g.lineTo(X-a1,g1+8*S/z);g.lineTo(X-a1+8*S/z,g1);g.lineTo(X+a1-8*S/z,g1);g.lineTo(X+a1,g1+8*S/z);g.lineTo(X+a1,d1);
[[9,.10],[4,.20],[1.500,.9]].forEach(function(v){g.strokeStyle='rgba('+(v[0]<2?'170,215,255':'20,130,255')+','+v[1]*on+')';g.lineWidth=v[0]*S/z/1.600;g.stroke()})}
// blysk podlogi
r=g.createLinearGradient(0,Y+S*8,0,Math.min(H,Y-FY*S));r.addColorStop(0,'rgba(90,170,255,'+.20*sw+')');r.addColorStop(1,'rgba(11,90,220,.03)');g.fillStyle=r;g.beginPath();g.moveTo(X,Y);g.lineTo(X+hw*S*1.500,Y-FY*S*1.500);g.lineTo(X-hw*S*1.500,Y-FY*S*1.500);g.fill();
// flesze po bokach
for(i=0;i<12;i++){var f0=500+los(i)*2500,p=(t-f0)/170;if(p<0||p>1)continue;var fx=X+(los(i+40)<.5?-1:1)*(.26+.22*los(i+60))*W,fy=H*(.30+.35*los(i+80)),fr=S*(6+8*los(i))*Math.sin(p*PI);r=g.createRadialGradient(fx,fy,0,fx,fy,fr);r.addColorStop(0,'rgba(240,248,255,.95)');r.addColorStop(.2,'rgba(150,200,255,.4)');r.addColorStop(1,'rgba(60,140,255,0)');g.fillStyle=r;g.fillRect(fx-fr,fy-fr,2*fr,2*fr)}
g.restore()}
function dymy(t,g,przod){g.save();g.globalCompositeOperation='lighter';for(var i=0;i<(przod?7:10);i++){var j=i+(przod?30:0),r=S*(50+50*los(j)),x=X+(los(j+9)-.5)*W*1.200+Math.sin(t/1800+j)*S*14+(los(j+5)-.5)*t*.05,y=przod?H-r*.15+los(j+3)*r*.3:Y+S*(20+50*los(j+3));g.globalAlpha=od(t,0,900)*(przod?.75:.9);g.drawImage(dym,x-r,y-r*.6,2*r,1.200*r)}g.restore()}

function flaga(t,g){var p=wy(od(t,BL,BL+620));if(!p)return;var w=220*F*S,hh=160*F*S,n=Math.max(40,Math.round(w/5)),i,am=S*1.500*od(t,BL+100,BL+700),r=p*Math.hypot(w,hh)*.56;
g.save();g.shadowColor='rgba(70,160,255,.9)';g.beginPath();g.arc(X,Y,r,0,7);g.clip();
for(i=0;i<n;i++){var u=i/n,fa=u*9-t/170,dy=Math.sin(fa)*am*(.35+.65*u),x=X-w/2+u*w;g.drawImage(fl,u*880,0,880/n,640,x,Y-hh/2+dy,w/n+.7,hh);var ci=Math.cos(fa)*.17*am/(S*1.500);g.fillStyle=ci>0?'rgba(255,255,255,'+ci+')':'rgba(5,20,60,'+-ci+')';g.fillRect(x,Y-hh/2+dy,w/n+.5,hh)}
g.restore();
if(p<1){g.save();g.globalCompositeOperation='lighter';g.globalAlpha=1-p;[[14,.25],[6,.5],[2,1]].forEach(function(v){g.strokeStyle='rgba(150,210,255,'+v[1]+')';g.lineWidth=v[0]*S/3;g.beginPath();g.arc(X,Y,r,0,7);g.stroke()});g.restore()}}

function kreski(t,g){var zn=1-od(t,BL+80,BL+420);if(t<R[0][0]||!zn)return;g.save();g.globalCompositeOperation='lighter';g.globalAlpha=zn;g.lineCap=g.lineJoin='round';var bl=1+1.200*od(t,BL-150,BL+80);
R.forEach(function(r){var p=io(od(t,r[0],r[1]));if(!p)return;var q=r[2],n=q.length-1,i,e=pkt(q,p);g.beginPath();g.moveTo(X+q[0][0]*F*S,Y+q[0][1]*F*S);for(i=1;i<=Math.floor(p*n-1e-6);i++)g.lineTo(X+q[i][0]*F*S,Y+q[i][1]*F*S);g.lineTo(X+e[0]*F*S,Y+e[1]*F*S);
[[9,.10],[5,.20],[2.600,.55],[1,1]].forEach(function(v,j){g.strokeStyle=j<3?'rgba(25,135,255,'+v[1]+')':'rgba(225,242,255,1)';g.lineWidth=v[0]*S*(j<3?bl:1);g.stroke()})});
// iskry spod palca
var i,s0,pr,e,d;for(i=0;i<120;i++){s0=R[0][0]+i*18;if(t<s0||t>s0+520||!R.some(function(r){return s0>=r[0]&&s0<=r[1]}))continue;pr=(t-s0)/520;e=palec(s0);d=los(i)*2*PI;g.fillStyle='rgba(170,215,255,'+(1-pr)+')';g.beginPath();g.arc(X+(e[0]*F+Math.cos(d)*pr*14*los(i+7))*S,Y+(e[1]*F+Math.sin(d)*pr*12*los(i+7)+pr*pr*12)*S,S*.55*(1-pr*.6),0,7);g.fill()}
if(t<BL){e=palec(t);var x=X+e[0]*F*S,y=Y+e[1]*F*S,rr=S*(9+Math.sin(t/40)),q=g.createRadialGradient(x,y,0,x,y,rr);q.addColorStop(0,'rgba(255,255,255,1)');q.addColorStop(.18,'rgba(170,215,255,.8)');q.addColorStop(1,'rgba(20,120,255,0)');g.fillStyle=q;g.fillRect(x-rr,y-rr,2*rr,2*rr)}
g.restore()}

function rysuj(t){c.setTransform(D,0,0,D,0,0);tunel(t,c);dymy(t,c,0);
// krok zwalnia przed kamera
var p=od(t,150,2150),z=1+6.500*Math.pow(1-p,1.700),m=1-od(t,1850,2200),f=(7.500-z)*1.750*PI/1.900,k=od(t,1980,2300)*(1-od(t,BL+60,BL+420)),tp=palec(t),s=S/z,mr=(t>1500&&t<1600)||(t>3230&&t<3330);
function uklad(g,dx){g.setTransform(D*s,0,0,D*s,D*X+(dx||0),D*(Y-FY*s))}
a.setTransform(1,0,0,1,0,0);a.clearRect(0,0,A.width,A.height);uklad(a);postac(a,f,m,k>0?[tp[0]*F,tp[1]*F+FY]:null,k,mr,1.200*od(t,BL,BL+300));
// pod swiatlo: lekki cien tylko w glebi tunelu, potem normalne kolory
a.setTransform(1,0,0,1,0,0);a.globalCompositeOperation='source-atop';a.fillStyle='rgba(4,9,22,'+mi(.45,0,od(t,200,1300))+')';a.fillRect(0,0,A.width,A.height);
var q=a.createLinearGradient(0,D*Y,0,A.height);q.addColorStop(0,'rgba(4,8,18,0)');q.addColorStop(1,'rgba(4,8,18,.35)');a.fillStyle=q;a.fillRect(0,0,A.width,A.height);a.globalCompositeOperation='source-over';
// niebieska krawedz swiatla z obu stron
var e=Math.max(1,s*.75*D);b.setTransform(1,0,0,1,0,0);b.globalCompositeOperation='source-over';b.clearRect(0,0,B.width,B.height);b.drawImage(A,0,0);b.globalCompositeOperation='source-in';b.fillStyle='#8cc8ff';b.fillRect(0,0,B.width,B.height);
b.globalCompositeOperation='destination-out';b.drawImage(A,e,e*.5);
// odbicie w podlodze
c.save();c.globalAlpha=.16;c.setTransform(1,0,0,-.55,0,D*(Y-FY*s)*1.550);c.drawImage(A,0,0);c.restore();
c.save();c.setTransform(1,0,0,1,0,0);c.shadowColor='rgba(40,140,255,.75)';c.shadowBlur=Math.min(40,s*7)*D;c.drawImage(A,0,0);c.shadowBlur=0;c.globalCompositeOperation='lighter';c.globalAlpha=.5;c.drawImage(B,0,0);
b.globalCompositeOperation='source-over';b.clearRect(0,0,B.width,B.height);b.drawImage(A,0,0);b.globalCompositeOperation='source-in';b.fillRect(0,0,B.width,B.height);b.globalCompositeOperation='destination-out';b.drawImage(A,-e,e*.5);c.drawImage(B,0,0);c.restore();
dymy(t,c,1);c.save();c.translate(0,S*13*io(od(t,BL,BL+520)));flaga(t,c);kreski(t,c);c.restore();
// rozblysk i konfetti
var i,x=od(t,BL-60,BL+60)*(1-od(t,BL+60,BL+560));if(x){c.save();c.globalCompositeOperation='lighter';var r=c.createRadialGradient(X,Y,0,X,Y,Math.max(W,H)*.75);r.addColorStop(0,'rgba(220,238,255,'+.85*x+')');r.addColorStop(.35,'rgba(60,150,255,'+.5*x+')');r.addColorStop(1,'rgba(11,100,255,0)');c.fillStyle=r;c.fillRect(0,0,W,H);c.restore()}
var v=(t-BL)/1000;if(v>0)for(i=0;i<110;i++){var d=los(i)*2*PI,w=S*(60+150*los(i+200)),u=1-Math.exp(-2.600*v),px=X+Math.cos(d)*w*u,py=Y+Math.sin(d)*w*.75*u+S*26*v*v;c.save();c.globalAlpha=kl(v*8);c.translate(px,py);c.rotate(d*3+v*(4+6*los(i+9)));c.scale(1,Math.cos(v*9+i));c.fillStyle=i%3?(i%3==1?'#0b84ff':'#8cc8ff'):'#f3f7ff';c.fillRect(-S*.9,-S*.5,S*1.800,S);c.restore()}}
o._r=rysuj;

var t0,zywe=1;requestAnimationFrame(function k(t){if(!zywe)return;t0=t0||t;rysuj(t-t0);requestAnimationFrame(k)});
var z=setTimeout(koniec,INTRO),ev=['pointerdown','keydown','wheel'];
function koniec(){if(!z)return;clearTimeout(z);z=0;ev.forEach(function(x){removeEventListener(x,koniec)});h.classList.remove('intro');
o.style.pointerEvents='none';o.animate([{opacity:1,transform:'none'},{opacity:0,transform:'scale(1.06)'}],{duration:450,easing:'ease-out',fill:'forwards'}).onfinish=function(){zywe=0;removeEventListener('resize',rozmiar);o.remove()}}
ev.forEach(function(x){addEventListener(x,koniec,{passive:true})})})();
