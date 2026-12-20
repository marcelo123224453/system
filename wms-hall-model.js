// Shared by the editor and server. All coordinates represent footprint minima, in metres.
(() => {
  'use strict';
  const sizes = {
    pallet_rack:[6,1.2,4.2], shelf_rack:[6,1,3], floor_zone:[4,3,.05], quarantine:[3,3,.1],
    dock:[3,1,3], pack_table:[2,1,.95], wall:[5,.2,3], pillar:[.5,.5,5]
  };
  const profiles = {reach_280:2.8,counterbalance_320:3.2,pedestrian_180:1.8};
  const rack = o => !!o && ['pallet_rack','shelf_rack'].includes(o.type);
  const pad = n => String(n).padStart(2,'0');
  const round = n => Math.round(n*1000)/1000;
  const foot = o => ({x:o.x,y:o.y,w:o.rot%180?o.d:o.w,d:o.rot%180?o.w:o.d});
  const ast = h => profiles[h.forkliftProfile] ?? h.customAst;
  function item(type,n,x,y) {
    const [w,d,h] = sizes[type], o={id:'o'+n,type,label:'R'+pad(n),x,y,w,d,h,rot:0};
    if(rack(o)) Object.assign(o,{aisle:'A'+pad(n),rackNo:n,bays:6,levels:3,slotsPerBay:1,
      levelHeightCm:type==='pallet_rack'?140:100,maxLoadKg:type==='pallet_rack'?1000:120,udtFromLevel:3,numberingDir:'ltr'});
    else o.label=type.split('_').map(s=>s[0]).join('').toUpperCase()+pad(n);
    if(type==='floor_zone') o.zoneRole='in';
    return o;
  }
  function preset(index) {
    const [widthM,depthM,heightM,rows,cols]=[[24,18,6,3,2],[20,15,5,2,2],[40,25,8,4,3],[60,30,12,5,4]][index];
    const objects=[];
    for(let i=0;i<rows*cols;i++){
      const o=item(index===0||index===1||index===2&&i%3===2?'shelf_rack':'pallet_rack',
        i+1,2+(i%cols)*(widthM-2)/cols,2+Math.floor(i/cols)*5);
      o.label=String.fromCharCode(65+i);
      if(index===3) Object.assign(o,{levels:7,h:9.8,w:10,bays:10,slotsPerBay:2});
      objects.push(o);
    }
    if(index) ['dock','floor_zone','pack_table','quarantine'].forEach((t,i)=>objects.push(item(t,objects.length+1,1+4*i,depthM-(i===0?1:4))));
    return {hallCode:'H1',widthM,depthM,heightM,objects,forkliftProfile:'reach_280',customAst:2.8,underlay:null};
  }
  const presets=[0,1,2,3].map(preset);
  function check2(s) {
    let n=17;
    for(let i=0;i<s.length;i++) n=(n*31+s.charCodeAt(i)*(i+3))%9701;
    return pad(n%97+1);
  }
  function address(h,o,b,p,s=1) {
    const reverse = o.numberingDir==='rtl'||(o.numberingDir==='snake'&&p%2===0);
    const bay=reverse?o.bays-b+1:b;
    return h.hallCode+'-'+o.aisle+'-R'+pad(o.rackNo)+'-B'+pad(bay)+'-P'+pad(p)+(o.slotsPerBay>1?'-S'+pad(s):'');
  }
  function valid(h) {
    const num=(x,min=.001,max=1000)=>Number.isFinite(x)&&x>=min&&x<=max;
    const int=(x,max)=>Number.isInteger(x)&&num(x,1,max);
    const key=x=>typeof x==='string'&&/^[A-Z0-9]{1,10}$/.test(x);
    if(!h||!key(h.hallCode)||![h.widthM,h.depthM,h.heightM].every(x=>num(x,.1))||
      ![...Object.keys(profiles),'custom'].includes(h.forkliftProfile)||!num(ast(h),.1,100)||
      !Array.isArray(h.objects)||h.objects.length>500)return false;
    const u=h.underlay;
    if(u&&!(typeof u.dataURL==='string'&&u.dataURL.length<=9000000&&/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(u.dataURL)
      &&num(u.opacity,0,1)&&num(u.scaleMetersPerPx,.0000001,1000)&&int(u.width,50000)&&int(u.height,50000)
      &&num(u.x,-10000,10000)&&num(u.y,-10000,10000)))return false;
    const ids=new Set();
    for(const o of h.objects){
      if(!o||typeof o.id!=='string'||!/^[\w-]{1,64}$/.test(o.id)||ids.has(o.id)||typeof o.type!=='string'||!Object.hasOwn(sizes,o.type)
        ||typeof o.label!=='string'||o.label.length>48||![0,90,180,270].includes(o.rot)
        ||![o.w,o.d,o.h].every(x=>num(x))||![o.x,o.y].every(x=>num(x,-2000,2000)))return false;
      if(o.type==='floor_zone'&&!['in','out','buffer'].includes(o.zoneRole))return false;
      ids.add(o.id);
      if(rack(o)&&!(key(o.aisle)&&int(o.rackNo,9999)&&int(o.bays,20)&&int(o.levels,8)&&int(o.slotsPerBay,4)
        &&num(o.levelHeightCm,1,10000)&&num(o.maxLoadKg,1,1000000)&&int(o.udtFromLevel,9)
        &&['ltr','rtl','snake'].includes(o.numberingDir)))return false;
    }
    return true;
  }
  function pair(a,b) {
    const A=foot(a), B=foot(b);
    const x=round(Math.max(A.x,B.x)-Math.min(A.x+A.w,B.x+B.w));
    const y=round(Math.max(A.y,B.y)-Math.min(A.y+A.d,B.y+B.d));
    if(x<0&&y<0)return {error:a.type==='dock'||b.type==='dock'?'dock':'collision'};
    if(!rack(a)||!rack(b))return;
    const vertical=a.rot%180||b.rot%180;
    const horizontal=! (a.rot%180)||!(b.rot%180);
    if((x<0&&horizontal)||(y<0&&vertical)){
      const vx=x>=0;
      return {gap:vx?x:y,vx,x:vx?Math.min(A.x+A.w,B.x+B.w):Math.max(A.x,B.x)-x/2,
        y:vx?Math.max(A.y,B.y)-y/2:Math.min(A.y+A.d,B.y+B.d)};
    }
  }
  function analyse(h) {
    const errors=[],warnings=[],gaps=[],addresses=new Set(),labels=new Set();
    let pallet=0,shelf=0,area=0,zones=0,usable=h.widthM*h.depthM;
    h.objects.forEach((a,i)=>{
      const f=foot(a);
      if(a.x<0||a.y<0||round(a.x+f.w)>h.widthM||round(a.y+f.d)>h.depthM||a.h>h.heightM)errors.push({a,reason:'bounds'});
      if(rack(a)){
        const key=a.aisle+'-'+a.rackNo;
        if(addresses.has(key)||labels.has(a.label.toUpperCase()))errors.push({a,reason:'duplicate'});
        addresses.add(key);labels.add(a.label.toUpperCase());
        if(round(a.levelHeightCm*a.levels/100)>a.h)errors.push({a,reason:'height'});
        area+=a.w*a.d;
        const places=a.levels*a.bays*a.slotsPerBay;
        if(a.type==='pallet_rack')pallet+=places;else shelf+=places;
      }
      if(['floor_zone','quarantine'].includes(a.type))zones++;
      if(['pillar','wall'].includes(a.type))usable-=a.w*a.d;
      for(let j=0;j<i;j++){
        const b=h.objects[j], p=pair(a,b);
        if(!p)continue;
        if(p.error)errors.push({a,b,reason:p.error});
        else gaps.push({a,b,...p});
      }
    });
    gaps.sort((a,b)=>a.gap-b.gap);
    const sides=new Set(),nearest=[];
    for(const g of gaps){
      const k=g.vx?'x':'y',sign=g.a[k]>g.b[k]?'+':'-';
      const keys=[g.a.id+k+sign,g.b.id+k+(sign==='+'?'-':'+')];
      if(keys.some(key=>!sides.has(key)))nearest.push(g);
      keys.forEach(key=>sides.add(key));
      if(g.gap<ast(h))warnings.push({...g,reason:'narrow',missing:round(ast(h)-g.gap)});
    }
    return {errors,warnings,gaps:nearest,stats:{pallet,shelf,zones,usable:round(Math.max(0,usable)),coverage:round(100*area/(h.widthM*h.depthM)),minGap:gaps[0]?.gap??null}};
  }
  globalThis.WmsHallModel={sizes,profiles,rack,foot,ast,round,pad,item,presets,check2,address,valid,pair,analyse};
})();
