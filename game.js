(function(){
'use strict';
var $=function(i){return document.getElementById(i)};
var SAVE_KEY='helal-story-v1';
var S=null; // game state
var scene,camera,renderer,sun,hemi,player,playerPos={x:-14,z:3.8},playerRot=0;
var bldgs=[],colliders=[],npcs={},markers=[],clock=new THREE.Clock(),gateMesh=null,gateCol=null;
var joy={x:0,z:0,active:false,id:null},keys={};
var inDialog=false,paused=true,nearNpc=null,walkT=0,moveAcc=0,lastSave=0,fadeBusy=false;
var tex={};

/* ---------- helpers ---------- */
function loadImg(src){return new Promise(function(res){var i=new Image();i.onload=function(){res(i)};i.onerror=function(){res(null)};i.src=src;});}
function canvasTex(w,h,fn){var c=document.createElement('canvas');c.width=w;c.height=h;fn(c.getContext('2d'),w,h);var t=new THREE.CanvasTexture(c);t.anisotropy=4;return t;}
function lam(c,o){o=o||{};o.color=c;return new THREE.MeshLambertMaterial(o);}
function mesh(g,m,x,y,z){var o=new THREE.Mesh(g,m);o.position.set(x||0,y||0,z||0);o.castShadow=true;o.receiveShadow=true;return o;}
function hex(c){return new THREE.Color(c);}
function arClock(m){var h=Math.floor(m/60)%24,mm=m%60,ap=h>=12?'م':'ص';var h12=h%12;if(h12===0)h12=12;return h12+':'+(mm<10?'0':'')+mm+' '+ap;}
function toast(t){var e=$('toast');e.textContent=t;e.style.display='block';clearTimeout(toast.t);toast.t=setTimeout(function(){e.style.display='none'},2600);}
function wallTex(color,rows,cols,o){o=o||{};return canvasTex(256,256,function(x,w,h){
  x.fillStyle=color;x.fillRect(0,0,w,h);
  x.fillStyle='rgba(0,0,0,.06)';for(var i=0;i<40;i++){x.fillRect(Math.random()*w,Math.random()*h,2+Math.random()*30,1);}
  var ww=w/cols,hh=h/rows;
  for(var r=0;r<rows;r++)for(var c=0;c<cols;c++){
    if(o.doorBottom&&r===rows-1&&c===Math.floor(cols/2)){x.fillStyle='#4b3320';x.fillRect(c*ww+ww*.2,r*hh+hh*.12,ww*.6,hh*.88);x.fillStyle='#e8c14a';x.fillRect(c*ww+ww*.62,r*hh+hh*.55,5,5);continue;}
    var wx=c*ww+ww*.22,wy=r*hh+hh*.2,wW=ww*.56,wH=hh*.55;
    x.fillStyle='rgba(0,0,0,.25)';x.fillRect(wx-3,wy-3,wW+6,wH+6);
    x.fillStyle=o.lit?'#ffe9a0':'#7fb4d6';x.fillRect(wx,wy,wW,wH);
    x.fillStyle='rgba(255,255,255,.35)';x.fillRect(wx,wy,wW*.4,wH);
    x.fillStyle='#3b3b3b';x.fillRect(wx,wy+wH/2-1,wW,2);
    if(o.shutters){x.fillStyle=o.shutters;x.fillRect(wx-wW*.32,wy,wW*.3,wH);x.fillRect(wx+wW*1.02,wy,wW*.3,wH);}
  }
  x.fillStyle='rgba(0,0,0,.12)';x.fillRect(0,h-10,w,10);
});}
function signTex(text,bg,fg,w,h){return canvasTex(512,Math.round(512*h/w),function(x,W,H){
  x.fillStyle=bg;x.fillRect(0,0,W,H);x.strokeStyle=fg;x.lineWidth=8;x.strokeRect(8,8,W-16,H-16);
  x.fillStyle=fg;x.font='bold '+Math.round(H*.5)+'px Tahoma,Arial,sans-serif';x.textAlign='center';x.textBaseline='middle';x.direction='rtl';x.fillText(text,W/2,H/2+4,W-40);
});}

/* ---------- world ---------- */
function addBuilding(x0,z0,x1,z1,h,color,o){
  o=o||{};var w=x1-x0,d=z1-z0;
  var rows=Math.max(2,Math.round(h/3)),cols=Math.max(2,Math.round(w/3));
  var side=lam(0xffffff,{map:wallTex(color,rows,cols,{doorBottom:o.door,shutters:o.shutters,lit:o.lit})});
  var top=lam(o.roof||0x8a8f99);
  var m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),[side,side,top,top,side,side]);
  m.position.set((x0+x1)/2,h/2,(z0+z1)/2);m.castShadow=true;m.receiveShadow=true;scene.add(m);
  // roof parapet + tank
  var par=mesh(new THREE.BoxGeometry(w+.3,.4,d+.3),lam(0x70747d),(x0+x1)/2,h+.1,(z0+z1)/2);scene.add(par);
  var tank=null;if(w>6){tank=mesh(new THREE.CylinderGeometry(.9,.9,1.3,12),lam(0x3b6ea5),x0+w*.3,h+.9,z0+d*.4);scene.add(tank);}
  colliders.push({x0:x0-.1,x1:x1+.1,z0:z0-.1,z1:z1+.1});
  side.transparent=true;top.transparent=true;var extras=[par];if(typeof tank!=='undefined'&&tank)extras.push(tank);
  var bo={m:m,side:side,top:top,box:[x0,0,z0,x1,h+.5,z1],extras:extras,op:1};bldgs.push(bo);
  if(o.sign){var sg=new THREE.Mesh(new THREE.PlaneGeometry(o.sw||6,o.sh||1.5),new THREE.MeshBasicMaterial({map:signTex(o.sign,o.sbg||'#b3261e',o.sfg||'#fff',o.sw||6,o.sh||1.5)}));
    sg.position.set((x1+x0)/2,(o.sy||3.6),z1+.06);scene.add(sg);
    var aw=mesh(new THREE.BoxGeometry(w*.9,.15,1.2),lam(o.awn||0xd9534f),(x0+x1)/2,2.5,z1+.6);scene.add(aw);}
  return m;
}
function addTree(x,z,s){s=s||1;var t=new THREE.Group();t.add(mesh(new THREE.CylinderGeometry(.18*s,.25*s,1.6*s,8),lam(0x6b4a2b),0,.8*s,0));
  t.add(mesh(new THREE.SphereGeometry(1.1*s,12,10),lam(0x3f8f4a),0,2.1*s,0));t.add(mesh(new THREE.SphereGeometry(.8*s,12,10),lam(0x4fa35a),.5*s,2.7*s,.2*s));
  t.position.set(x,0,z);scene.add(t);colliders.push({x0:x-.35,x1:x+.35,z0:z-.35,z1:z+.35});}
function addLamp(x,z){var g=new THREE.Group();g.add(mesh(new THREE.CylinderGeometry(.07,.09,4.2,6),lam(0x333640),0,2.1,0));
  var b=new THREE.Mesh(new THREE.SphereGeometry(.3,10,8),new THREE.MeshBasicMaterial({color:0xfff2b0}));b.position.y=4.3;g.add(b);g.position.set(x,0,z);scene.add(g);}
function addCar(x,z,color,rot){var g=new THREE.Group();g.add(mesh(new THREE.BoxGeometry(4.2,.9,1.9),lam(color),0,.75,0));
  g.add(mesh(new THREE.BoxGeometry(2.2,.8,1.7),lam(color),-.2,1.5,0));g.add(mesh(new THREE.BoxGeometry(2.25,.5,1.75),lam(0x8fd0e8),-.2,1.55,0));
  [[-1.4,.9],[1.4,.9],[-1.4,-.9],[1.4,-.9]].forEach(function(p){var w=mesh(new THREE.CylinderGeometry(.38,.38,.3,12),lam(0x111111),p[0],.38,p[1]);w.rotation.x=Math.PI/2;g.add(w);});
  g.position.set(x,0,z);g.rotation.y=rot||0;scene.add(g);
  var hw=rot?1.2:2.2,hd=rot?2.2:1.2;colliders.push({x0:x-hw,x1:x+hw,z0:z-hd,z1:z+hd});}
function addCrate(x,z,s){s=s||1.2;scene.add(mesh(new THREE.BoxGeometry(s,s,s),lam(0xb8854a),x,s/2,z));colliders.push({x0:x-s/2,x1:x+s/2,z0:z-s/2,z1:z+s/2});}
function buildWorld(){
  scene=new THREE.Scene();scene.background=hex(0x9ed3f0);scene.fog=new THREE.Fog(0x9ed3f0,38,90);
  hemi=new THREE.HemisphereLight(0xdfefff,0x8a7a60,.85);scene.add(hemi);
  sun=new THREE.DirectionalLight(0xfff0d0,.85);sun.position.set(-20,40,16);sun.castShadow=true;
  sun.shadow.mapSize.set(1024,1024);var sc=sun.shadow.camera;sc.left=-26;sc.right=26;sc.top=26;sc.bottom=-26;sc.near=5;sc.far=100;sun.shadow.bias=-.0006;
  scene.add(sun);scene.add(sun.target);
  // ground
  var ground=new THREE.Mesh(new THREE.PlaneGeometry(200,200),lam(0xc9b999));ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
  var road=lam(0x3d4048);
  var r1=new THREE.Mesh(new THREE.PlaneGeometry(80,6),road);r1.rotation.x=-Math.PI/2;r1.position.set(0,.02,0);r1.receiveShadow=true;scene.add(r1);
  var r2=new THREE.Mesh(new THREE.PlaneGeometry(6,60),road);r2.rotation.x=-Math.PI/2;r2.position.set(0,.021,0);r2.receiveShadow=true;scene.add(r2);
  var dm=new THREE.MeshBasicMaterial({color:0xe8e4c8});
  for(var i=-38;i<38;i+=4){if(Math.abs(i)<4)continue;var d=new THREE.Mesh(new THREE.PlaneGeometry(2,.2),dm);d.rotation.x=-Math.PI/2;d.position.set(i,.04,0);scene.add(d);}
  for(var j=-28;j<28;j+=4){if(Math.abs(j)<4)continue;var d2=new THREE.Mesh(new THREE.PlaneGeometry(.2,2),dm);d2.rotation.x=-Math.PI/2;d2.position.set(0,.04,j);scene.add(d2);}
  // sidewalks (lighter strips)
  var sw=lam(0xd9d0bd);
  [[-38,-5,-3.2],[3.2,38,-3.2]].forEach(function(a){});
  function strip(x0,x1,z0,z1){var p=new THREE.Mesh(new THREE.PlaneGeometry(x1-x0,z1-z0),sw);p.rotation.x=-Math.PI/2;p.position.set((x0+x1)/2,.03,(z0+z1)/2);p.receiveShadow=true;scene.add(p);}
  strip(-40,-3,-6,-3);strip(3,40,-6,-3);strip(-40,-3,3,6);strip(3,40,3,6);
  // lot dirt
  var lot=new THREE.Mesh(new THREE.PlaneGeometry(17,18),lam(0x9c8460));lot.rotation.x=-Math.PI/2;lot.position.set(28.5,.03,18);lot.receiveShadow=true;scene.add(lot);
  // north row
  addBuilding(-38,-26,-28,-8,10,'#e9d8b4',{shutters:'#4e7a5a'});
  addBuilding(-26,-24,-18,-8,8,'#d8b7a0',{shutters:'#7a4e4e'});
  addBuilding(-16,-18,-7,-6,5,'#f0e2a8',{door:true,sign:'بقالة مدام نادية',sbg:'#1e6b3a',sy:3.6,awn:0x2e9e5b,sw:6.5});
  addBuilding(-26,-28,-6,-26,3,'#cfc7b8');
  addBuilding(10,-18,19,-6,5,'#cfe2e8',{door:true,sign:'صالون عم حسين',sbg:'#233a8a',sy:3.6,awn:0x3b5bd9,sw:6.5});
  addBuilding(4,-28,19,-19,7,'#e0c9b0');
  addBuilding(22,-24,37,-6,10,'#f3e0f0',{door:true,lit:true,sign:'قاعة ليالي النص نص للأفراح',sbg:'#6a1b9a',sy:4.2,awn:0xc03ba6,sw:9,sh:1.8});
  // south row
  addBuilding(-38,16,-28,27,6,'#cfe8d4',{roof:0xa8d6b4});
  var min=mesh(new THREE.CylinderGeometry(.7,.9,14,12),lam(0xf1ead8),-29.5,7,17.5);scene.add(min);
  scene.add(mesh(new THREE.CylinderGeometry(1,1,.5,12),lam(0xd9c58a),-29.5,10.5,17.5));
  scene.add(mesh(new THREE.SphereGeometry(.8,12,8),lam(0x2e9e5b),-29.5,14.4,17.5));scene.add(mesh(new THREE.TorusGeometry(.35,.08,6,14,4.6),new THREE.MeshBasicMaterial({color:0xffd45e}),-29.5,15.6,17.5));
  colliders.push({x0:-30.4,x1:-28.6,z0:16.6,z1:18.4});
  addBuilding(-24,6,-12,16,5,'#ffe2a0',{door:true,sign:'كشري هلال',sbg:'#e07a00',sy:3.6,awn:0xf0a030,sw:7});
  addBuilding(-26,19,-12,27,8,'#e3c9c0',{shutters:'#5b4a8a'});
  addBuilding(7,6,17,16,5,'#d8d0f0',{door:true,sign:'كشري الأمراء',sbg:'#4a148c',sy:3.6,awn:0x7b3fe4,sw:7});
  addBuilding(7,19,17,27,9,'#e6d6a8',{shutters:'#2d6a9f'});
  addBuilding(-10,6,-5,12,4,'#c9d9c4');addBuilding(-10,19,-5,27,7,'#d4c0a8');
  // kiosk
  scene.add(mesh(new THREE.BoxGeometry(3.4,2.8,2.2),lam(0x2e7bd4),6.6,1.4,-6.4));
  scene.add(mesh(new THREE.BoxGeometry(3.8,.25,2.8),lam(0xf0c030),6.6,2.95,-6.2));
  var ks=new THREE.Mesh(new THREE.PlaneGeometry(3.2,.8),new THREE.MeshBasicMaterial({map:signTex('كشك عم سيد','#1a1a1a','#ffd45e',3.2,.8)}));ks.position.set(6.6,2.45,-5.28);scene.add(ks);
  colliders.push({x0:4.8,x1:8.4,z0:-7.6,z1:-5.2});
  // lot fence + gate
  var fm=lam(0x7a5b3a);
  function fence(x0,x1,z0,z1){var w=x1-x0,d=z1-z0;scene.add(mesh(new THREE.BoxGeometry(Math.max(w,.2),1.5,Math.max(d,.2)),fm,(x0+x1)/2,.75,(z0+z1)/2));colliders.push({x0:x0-.2,x1:x1+.2,z0:z0-.2,z1:z1+.2});}
  fence(20,25.5,8.9,9.1);fence(30.5,37,8.9,9.1);fence(19.9,20.1,9,27);
  gateMesh=mesh(new THREE.BoxGeometry(5,1.6,.2),lam(0x2f5d8a),28,.8,9);scene.add(gateMesh);gateCol={x0:25.5,x1:30.5,z0:8.7,z1:9.3};colliders.push(gateCol);
  var hut=mesh(new THREE.BoxGeometry(2,2.2,2),lam(0xb06a3a),32.5,1.1,6.6);scene.add(hut);colliders.push({x0:31.5,x1:33.5,z0:5.6,z1:7.6});
  // RV lab in lot
  var rv=new THREE.Group();rv.add(mesh(new THREE.BoxGeometry(5.4,2.4,2.4),lam(0xe8e2cc),0,1.7,0));rv.add(mesh(new THREE.BoxGeometry(1.6,1.6,2.3),lam(0xd8d2bc),3.4,1.3,0));
  rv.add(mesh(new THREE.BoxGeometry(5.5,.35,1.2),lam(0x3b8a5a),0,1.7,1.25));
  [[-1.8,1.2],[1.6,1.2],[-1.8,-1.2],[1.6,-1.2],[3.4,1.2],[3.4,-1.2]].forEach(function(p){var w=mesh(new THREE.CylinderGeometry(.45,.45,.3,12),lam(0x111111),p[0],.45,p[1]);w.rotation.x=Math.PI/2;rv.add(w);});
  var rs=new THREE.Mesh(new THREE.PlaneGeometry(2.4,.6),new THREE.MeshBasicMaterial({map:signTex('معمل رمضان السري','#1b3a1b','#9cff9c',2.4,.6)}));rs.position.set(0,2.6,1.25);rs.rotation.x=-.1;rv.add(rs);
  rv.position.set(32,0,14.5);scene.add(rv);colliders.push({x0:28.8,x1:36.6,z0:13.1,z1:15.9});
  addCrate(24,13);addCrate(25.3,13.2,1);addCrate(24.6,14.3,1.1);addCrate(22,23);addCrate(23.2,23.5,1.4);addCrate(35,25,1.3);
  // props
  addTree(-4.5,-4.5,1);addTree(4.5,4.8,1.1);addTree(-20,4.6,.9);addTree(20,-4.6,1);addTree(-36,-4.5,1.1);addTree(36,4.6,1);addTree(-8,-18.5,.9);addTree(20.5,6,1);
  [-30,-14,12,30].forEach(function(x){addLamp(x,-3.4);addLamp(x+4,3.4);});
  addCar(-26,-2.0,0xd32f2f,0);addCar(15,2.2,0x1976d2,0);addCar(-1.8,-16,0x388e3c,Math.PI/2);addCar(1.8,14,0xf9a825,Math.PI/2);
  // world edge walls (invisible)
  colliders.push({x0:-60,x1:-38.5,z0:-60,z1:60},{x0:37.5,x1:60,z0:-60,z1:60},{x0:-60,x1:60,z0:-60,z1:-27},{x0:-60,x1:60,z0:27.5,z1:60});
}

/* ---------- characters ---------- */
function makeChar(o){
  var g=new THREE.Group();var skin=o.skin||0xe0a07a;
  var sm=lam(skin);var tshirt=lam(o.shirt||0x3366aa),pants=lam(o.pants||0x333b55);
  var body=new THREE.Group();g.add(body);
  var belly=o.belly||1;
  var torso=mesh(new THREE.CylinderGeometry(.5*belly,.56*belly,1,16),tshirt,0,1.15,0);body.add(torso);
  if(o.apron){var ap=mesh(new THREE.BoxGeometry(.8*belly,.95,.12),lam(o.apron),0,1.1,.5*belly);body.add(ap);}
  if(o.hijab){body.add(mesh(new THREE.ConeGeometry(.78,.9,16),lam(o.hijab),0,1.62,-.1));}
  var legs=[],arms=[];
  [-1,1].forEach(function(s){
    var l=new THREE.Group();l.position.set(.22*s,.72,0);l.add(mesh(new THREE.CylinderGeometry(.17,.15,.75,10),pants,0,-.37,0));l.add(mesh(new THREE.BoxGeometry(.3,.18,.46),lam(0x2b2118),0,-.75,.08));body.add(l);legs.push(l);
    var a=new THREE.Group();a.position.set(.62*s*belly,1.55,0);a.add(mesh(new THREE.CylinderGeometry(.13,.12,.78,10),tshirt,0,-.35,0));a.add(mesh(new THREE.SphereGeometry(.13,10,8),sm,0,-.78,0));body.add(a);arms.push(a);
  });
  body.add(mesh(new THREE.CylinderGeometry(.18,.2,.22,10),sm,0,1.7,0));
  var head=new THREE.Group();head.position.set(0,2.2,0);body.add(head);
  var R=1;var skull=mesh(new THREE.SphereGeometry(1,28,22),sm,0,0,0);skull.scale.set(.56,.6,.54);head.add(skull);
  [-1,1].forEach(function(s){var e=mesh(new THREE.SphereGeometry(1,10,8),sm,.55*s,-.02,-.02);e.scale.set(.1,.17,.12);head.add(e);});
  if(o.faceTex){
    var dg=new THREE.SphereGeometry(1,28,22,Math.PI/2-.9,1.8,.9,1.5);
    var dm=new THREE.MeshLambertMaterial({map:o.faceTex,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
    var dec=new THREE.Mesh(dg,dm);dec.scale.set(.565,.612,.55);dec.position.y=0;head.add(dec);
  }else{
    var wm=new THREE.MeshBasicMaterial({color:0xffffff}),bm=new THREE.MeshBasicMaterial({color:0x111111});
    [-1,1].forEach(function(s){var e=new THREE.Mesh(new THREE.SphereGeometry(.075,10,8),wm);e.position.set(.2*s,.06,.5);head.add(e);var p=new THREE.Mesh(new THREE.SphereGeometry(.045,8,8),bm);p.position.set(.2*s,.06,.57);head.add(p);
      var b=new THREE.Mesh(new THREE.BoxGeometry(.19,.035,.04),bm);b.position.set(.2*s,.2,.52);head.add(b);});
    var nose=mesh(new THREE.SphereGeometry(.07,8,8),sm,0,-.04,.55);head.add(nose);
    var mo=new THREE.Mesh(new THREE.BoxGeometry(.2,.03,.03),new THREE.MeshBasicMaterial({color:0x5a2a2a}));mo.position.set(0,-.24,.5);head.add(mo);
  }
  if(o.hijab){var hj=mesh(new THREE.SphereGeometry(1,24,16,Math.PI/2+1.0,Math.PI*2-2.0,0,Math.PI*.78),lam(o.hijab),0,.03,-.04);hj.scale.set(.62,.66,.6);hj.material.side=THREE.DoubleSide;head.add(hj);}
  if(o.hair!==undefined&&o.hair!==null&&!o.hijab){
    var hm=lam(o.hair);
    if(o.curly){
      var N=110;for(var i=0;i<N;i++){var y=1-(i+.5)/N*2,rr=Math.sqrt(1-y*y),th=i*2.399963;var vx=Math.cos(th)*rr,vz=Math.sin(th)*rr,vy=y;
        var keep=(vy>.6)||(vz<.25&&vy>-.2&&vy<.95);if(Math.abs(vx)>.9&&Math.abs(vy)<.3)keep=false;if(vz>0.25&&vy<.68)keep=false;if(vz>.45&&vy<.78)keep=false;if(!keep)continue;
        var c=mesh(new THREE.SphereGeometry(.15+Math.random()*.04,8,6),hm,vx*.52,vy*.56,vz*.5);head.add(c);}
    }else if(o.hair!==false){var cap=mesh(new THREE.SphereGeometry(1,20,12,0,Math.PI*2,0,Math.PI*.42),hm,0,.02,-.03);cap.scale.set(.585,.63,.57);head.add(cap);}
  }
  if(o.cap){var cp=mesh(new THREE.SphereGeometry(1,18,10,0,Math.PI*2,0,Math.PI*.4),lam(o.cap),0,.06,0);cp.scale.set(.6,.62,.58);head.add(cp);head.add(mesh(new THREE.BoxGeometry(.5,.05,.4),lam(o.cap),0,.18,.55));}
  if(o.mustache){var mu=mesh(new THREE.BoxGeometry(.34,.07,.08),lam(o.mustache),0,-.17,.5);head.add(mu);}
  if(o.goatee){var gm=new THREE.MeshLambertMaterial({color:0x241d1a});
    var mu2=mesh(new THREE.BoxGeometry(.3,.045,.05),gm,0,-.125,.535);mu2.castShadow=false;head.add(mu2);
    [-1,1].forEach(function(s){var v=mesh(new THREE.BoxGeometry(.03,.2,.04),gm,.15*s,-.235,.51);v.rotation.z=-.12*s;v.castShadow=false;head.add(v);});
    var chin=mesh(new THREE.ConeGeometry(.13,.2,10),gm,0,-.4,.44);chin.rotation.x=Math.PI*.78;chin.castShadow=false;head.add(chin);
  }
  if(o.glasses){var gl=new THREE.MeshBasicMaterial({color:0x151515});
    [-1,1].forEach(function(s){var rim=new THREE.Mesh(new THREE.TorusGeometry(.105,.014,6,20),gl);rim.position.set(.185*s,.085,.545);head.add(rim);
      var lens=new THREE.Mesh(new THREE.CircleGeometry(.1,16),new THREE.MeshBasicMaterial({color:0xcfeaff,transparent:true,opacity:.18}));lens.position.set(.185*s,.085,.548);head.add(lens);
      var tm=new THREE.Mesh(new THREE.BoxGeometry(.02,.02,.45),gl);tm.position.set(.3*s,.085,.32);head.add(tm);});
    var br=new THREE.Mesh(new THREE.BoxGeometry(.09,.016,.016),gl);br.position.set(0,.1,.55);head.add(br);}
  g.scale.setScalar(o.scale||1);
  g.userData={legs:legs,arms:arms,head:head,body:body,t:Math.random()*6};
  var sh=new THREE.Mesh(new THREE.CircleGeometry(.8,16),new THREE.MeshBasicMaterial({color:0,transparent:true,opacity:.25}));sh.rotation.x=-Math.PI/2;sh.position.y=.05;g.add(sh);
  return g;
}
function makeCat(){var g=new THREE.Group();var c=lam(0xe8a33a),cw=lam(0xfff3e0);
  g.add(mesh(new THREE.SphereGeometry(.5,12,10),c,0,.5,0)).scale.set(1,.8,1.5);
  var h=mesh(new THREE.SphereGeometry(.32,12,10),c,0,.85,.7);g.add(h);
  [-1,1].forEach(function(s){var e=mesh(new THREE.ConeGeometry(.12,.25,4),c,.18*s,1.12,.65);g.add(e);
    var ey=new THREE.Mesh(new THREE.SphereGeometry(.05,8,8),new THREE.MeshBasicMaterial({color:0x111111}));ey.position.set(.12*s,.9,.98);g.add(ey);});
  var n=new THREE.Mesh(new THREE.SphereGeometry(.04,6,6),new THREE.MeshBasicMaterial({color:0xff8aa0}));n.position.set(0,.82,1.02);g.add(n);
  var tail=mesh(new THREE.CylinderGeometry(.06,.05,1,6),c,0,.9,-.85);tail.rotation.x=-.7;g.add(tail);
  var sh=new THREE.Mesh(new THREE.CircleGeometry(.8,14),new THREE.MeshBasicMaterial({color:0,transparent:true,opacity:.25}));sh.rotation.x=-Math.PI/2;sh.position.y=.05;g.add(sh);
  g.userData={tail:tail};return g;}
function nameTag(text,color){var t=canvasTex(256,64,function(x,w,h){x.fillStyle='rgba(20,12,40,.78)';x.beginPath();x.roundRect?x.roundRect(4,8,w-8,h-16,14):x.rect(4,8,w-8,h-16);x.fill();x.fillStyle=color||'#fff';x.font='bold 30px Tahoma,Arial';x.textAlign='center';x.textBaseline='middle';x.direction='rtl';x.fillText(text,w/2,h/2+2,w-20);});
  var s=new THREE.Sprite(new THREE.SpriteMaterial({map:t,transparent:true,depthTest:false}));s.scale.set(3,.75,1);s.renderOrder=10;return s;}

var NPC_DEFS=[
 {id:'mama',name:'ماما سنية',x:-18,z:4.6,o:{skin:0xe3b08a,shirt:0x8e3b6e,hijab:0xd96aa7,pants:0x5a2a4a,scale:.95}},
 {id:'sayed',name:'عم سيد',x:6.6,z:-4.2,o:{skin:0xc99068,shirt:0xcfcfcf,pants:0x4b4b4b,hair:0xdddddd,mustache:0x555555,belly:1.1,scale:1}},
 {id:'hussein',name:'عم حسين',x:14.5,z:-4.8,o:{skin:0xd9a07a,shirt:0x2e4a9a,pants:0x222222,hair:0x1a1a1a,mustache:0x1a1a1a,apron:0xffffff}},
 {id:'bibo',name:'بيبو',x:-7,z:1.2,o:{skin:0xe8b490,shirt:0xd32f2f,pants:0x2b3a6a,hair:0x2b1d12,scale:.7}},
 {id:'fathi',name:'عم فتحي',x:12,z:4.7,o:{skin:0xd09870,shirt:0xf3f3f3,pants:0x3b2d60,hair:0x222222,mustache:0x222222,apron:0x7b3fe4,cap:0xffffff,belly:1.2}},
 {id:'nadia',name:'مدام نادية',x:-11.5,z:-4.8,o:{skin:0xe8b898,shirt:0x2e9e5b,hijab:0xffffff,pants:0x3a5a3a}},
 {id:'bakhit',name:'عم بخيت',x:28,z:7.4,o:{skin:0xb98258,shirt:0x8a6a3a,pants:0x4b3a2a,hair:0xcccccc,mustache:0xaaaaaa,cap:0x8a8a8a}},
 {id:'cat',name:'القطة بشمهندس',x:27,z:15.5,cat:true},
 {id:'ramadan',name:'رمضان صبحي 🕵️',x:33,z:18.2,o:{skin:0xc68e6c,shirt:0xf0a020,pants:0x222a3a,hair:0x2a1d18,curly:true,glasses:true,goatee:true,faceKey:'ramadan',scale:1.1}},
 {id:'karim',name:'العريس كريم',x:29.5,z:-4.6,o:{skin:0xdba37a,shirt:0x111111,pants:0x111111,hair:0x1a1a1a,mustache:0x1a1a1a}}
];
function buildNpcs(){
  NPC_DEFS.forEach(function(d){
    var g;if(d.cat)g=makeCat();else{var o=Object.assign({},d.o);if(o.faceKey==='ramadan'&&tex.ramadan)o.faceTex=tex.ramadan;g=makeChar(o);}
    g.position.set(d.x,0,d.z);g.rotation.y=Math.PI;scene.add(g);
    var tag=nameTag(d.name,d.id==='ramadan'?'#ff8a80':'#fff');tag.position.set(0,d.cat?2:(d.o&&d.o.scale&&d.o.scale<.8?3:4.1),0);g.add(tag);
    var mk=new THREE.Mesh(new THREE.ConeGeometry(.35,.8,4),new THREE.MeshBasicMaterial({color:0xffd45e,depthTest:false}));mk.rotation.x=Math.PI;mk.position.set(0,5.1,0);mk.renderOrder=11;mk.visible=false;g.add(mk);
    npcs[d.id]={def:d,g:g,mk:mk,home:{x:d.x,z:d.z},t:Math.random()*6};
  });
  npcs.ramadan.g.visible=false;npcs.cat.g.visible=true;
}
function buildPlayer(){
  var o={skin:0xe08a5f,shirt:0x2a4fa0,pants:0x2b3550,hair:0x2a2220,curly:true,apron:0xf6f2e8,belly:1.18,faceTex:tex.helal,scale:1.18};
  player=makeChar(o);scene.add(player);player.position.set(playerPos.x,0,playerPos.z);
}

/* ---------- state ---------- */
function newState(){return {step:0,flags:{},money:50,mins:540,pos:{x:-14,z:3.8},rot:0,played:0};}
function save(){try{S.pos={x:playerPos.x,z:playerPos.z};S.rot=playerRot;localStorage.setItem(SAVE_KEY,JSON.stringify(S));}catch(e){}}
function loadSave(){try{var s=JSON.parse(localStorage.getItem(SAVE_KEY));if(s&&s.flags&&s.step<8)return s;}catch(e){}return null;}

/* ---------- objectives ---------- */
function targets(){var f=S.flags,t=[];
  switch(S.step){
   case 0:t=['mama'];break;
   case 1:['sayed','hussein','bibo'].forEach(function(k){if(!f['c_'+k])t.push(k);});break;
   case 2:t=['fathi'];break;
   case 3:if(!f.tea)t.push('sayed');if(!f.sardine)t.push('nadia');if(f.tea&&!f.gate)t.push('bakhit');break;
   case 4:t=['cat'];break;
   case 5:t=['ramadan'];break;
   case 6:t=['mama'];break;
   case 7:t=['karim'];break;}
  return t;}
function missionText(){var f=S.flags;
  switch(S.step){
   case 0:return '<b>المهمة:</b> كلّم ماما سنية قدّام المحل.';
   case 1:var n=(f.c_sayed?1:0)+(f.c_hussein?1:0)+(f.c_bibo?1:0);return '<b>المهمة:</b> اسأل الجيران عن الكشكول ('+n+'/3): عم سيد، عم حسين، بيبو.';
   case 2:return '<b>المهمة:</b> روح كلّم عم فتحي في كشري الأمراء.';
   case 3:var a=[];if(!f.sardine)a.push('هات سردينة (بقالة مدام نادية)');if(!f.tea)a.push('اشتري شاي لعم بخيت (كشك عم سيد)');else if(!f.gate)a.push('وديّ الشاي لعم بخيت عند بوابة الخرابة');return '<b>المهمة:</b> '+a.join(' + ');
   case 4:return '<b>المهمة:</b> ادخل الخرابة وارمي السردينة للقطة بشمهندس.';
   case 5:return '<b>المهمة:</b> واجه الحرامي: رمضان صبحي!';
   case 6:return '<b>المهمة:</b> ارجع بالكشكول لماما سنية.';
   case 7:return '<b>المهمة:</b> وصّل الصواني لقاعة الفرح وكلّم العريس.';}
  return '';}
function refreshHud(){$('mtxt').innerHTML=missionText();$('clock').textContent='🕘 '+arClock(S.mins).replace(/^/,'');$('cash').textContent='💰 '+S.money+' ج';
  var t=targets();Object.keys(npcs).forEach(function(k){npcs[k].mk.visible=t.indexOf(k)>=0;});
  npcs.ramadan.g.visible=(S.step>=4&&S.step<=5)||S.flags.ramadanSeen&&S.step<6;
  if(S.flags.gate&&gateMesh){gateMesh.visible=false;var i=colliders.indexOf(gateCol);if(i>=0)colliders.splice(i,1);}
  if(S.step>=6)npcs.ramadan.g.visible=false;
}
function lighting(){var h=S.mins/60;var k; // 0 morning .. 1 noon .. 2 sunset .. 3 night
  var sky,sunC,sunI,hemiI;
  if(h<12){k=(h-9)/3;sky=mix(0xa8d8f5,0x8fd0ff,k);sunC=0xfff4dc;sunI=.85+.15*k;hemiI=.85;}
  else if(h<17){k=(h-12)/5;sky=mix(0x8fd0ff,0xffc890,k);sunC=mix(0xfff4dc,0xffb060,k);sunI=1-.15*k;hemiI=.85-.1*k;}
  else{k=Math.min(1,(h-17)/3);sky=mix(0xffc890,0x2a2a5a,k);sunC=mix(0xffb060,0x6070c0,k);sunI=.85-.5*k;hemiI=.75-.3*k;}
  scene.background.set(sky);scene.fog.color.set(sky);sun.color.set(sunC);sun.intensity=sunI;hemi.intensity=hemiI;
  var a=.6+(h-9)*.13;sun.position.set(playerPos.x-26*Math.cos(a)*1.0,34,playerPos.z+18);sun.target.position.set(playerPos.x,0,playerPos.z);
}
function mix(a,b,k){return new THREE.Color(a).lerp(new THREE.Color(b),Math.max(0,Math.min(1,k))).getHex();}

/* ---------- dialog engine ---------- */
var SP={helal:{n:'زياد هلال',img:A.avatar_helal},mama:{n:'ماما سنية',e:'👩'},sayed:{n:'عم سيد',e:'👴'},hussein:{n:'عم حسين',e:'💈'},bibo:{n:'بيبو',e:'⚽'},fathi:{n:'عم فتحي',e:'👨‍🍳'},nadia:{n:'مدام نادية',e:'🧕'},bakhit:{n:'عم بخيت',e:'💂'},cat:{n:'بشمهندس',e:'🐱'},ramadan:{n:'رمضان صبحي',img:A.avatar_ramadan},karim:{n:'العريس كريم',e:'🤵'},nar:{n:'الراوي',e:'🎬'}};
var D={};
function def(id,s,t,o){o=o||{};o.s=s;o.t=t;D[id]=o;}
/* mama */
def('pre','helal','أكلّم ماما سنية الأول، أكيد عندها تفاصيل.');
def('mama0','mama','يا هلاااال! الحقني يا بني! كشكول الدقّة اختفى من درج المحل!',{n:'mama0b'});
def('mama0b','helal','كشكول إيه يا ماما؟ كشكول دقّة الكشري؟ السر الحربي بتاع العيلة؟!',{n:'mama0c'});
def('mama0c','mama','هو بعينه! أبوك الله يرحمه كاتب فيه السر. والفرح النهاردة وخمسين صينية مستنيين، ولو الدقّة طلعت وحشة الحارة كلها هتبطّل تسلّم علينا!',{ch:[{t:'متقلقيش يا ماما، أنا هلال كولومبو!',n:'mama2'},{t:'يمكن حطّيتيه في التلاجة؟',n:'mama1'}]});
def('mama1','mama','في التلاجة؟! دوّرت في الفريزر كمان، ملقتش غير حمام من رمضان اللي فات!',{n:'mama2'});
def('mama2','mama','خد 50 جنيه في جيبك واسأل الجيران. كل واحد شاف حاجة أو سمع حاجة… وكلهم هيتكلموا كتير.',{n:'mama2b'});
def('mama2b','helal','ماشي. التحقيق بدأ. ومحدش يقولي يا شيف… النهاردة أنا مفتش.',{f:function(){S.step=1;S.money=Math.max(S.money,50);toast('مهمة جديدة: اسأل أهل الحارة');}});
def('mamaW','mama','لسه يا هلال؟ يلّا كلّم الناس، الساعة بتجري والصواني مش هتطبخ نفسها!');
def('mamaW2','mama','روح كلّم عم فتحي كمان، حاسّة إن دماغه في الموضوع.');
def('mamaW3','mama','اللي جاي في الطريق ده مش لعب. هات سردينة وشاي وروح الخرابة، وانت جدع!');
def('mama6','mama','جبت الكشكول؟! يا حبيبي يا ابني! (بتقلّب فيه) إيه ده… صفحة السر مأكولة نص!',{n:'mama6b'});
def('mama6b','helal','رمضان قال إنه صوّرها قبل ما القطة تاكلها، وآخر سطر مكتوب فيها: "ملعقة شطة زيادة… وحبّة حب".',{n:'mama6c'});
def('mama6c','mama','آه يا قلبي! ده السر الحقيقي من أيام أبوك. الدقّة مش في الخل ولا التوم… الدقّة في إنك تعملها لحد بتحبه. يلّا خد الصواني، العريس مستنّي!',{f:function(){S.step=7;toast('الصواني معاك. روح قاعة الفرح!');}});
/* sayed */
def('sayed1','sayed','يا أهلاً بالنجم! سجاير؟ شيبسي؟ مناديل؟ ولا جاي تسأل برضه؟',{n:'sayed1b'});
def('sayed1b','helal','عم سيد، كشكول المحل اتسرق. لمحت حاجة الصبح؟',{n:'sayed1c'});
def('sayed1c','sayed','الصبح وأنا بفتح الكشك شفت واحد بنضارة ودقن زي بتاعة والتر وايت ماشي مستخبّي، وقطة صفرا بتجري قدّامه وفي بقها ورق!',{n:'sayed1d'});
def('sayed1d','helal','والتر وايت؟! في دمنهور؟! إنت متأكد إنك مكنتش لسه نايم؟',{n:'sayed1e'});
def('sayed1e','sayed','عيني لسه مش فاتحة. اشتري شيبسي بخمسة جنيه وأفتكرلك أكتر!',{ch:[{t:'اشتري شيبسي (5 ج)',n:'sayed1y'},{t:'لا شكراً، هسأل غيرك',n:'sayed1n'}]});
def('sayed1y','sayed','تعيش! آه افتكرت… الراجل ده دخل ناحية الخرابة اللي ورا قاعة الفرح. الله أعلم بيعمل إيه هناك.',{f:function(){if(S.money>=5){S.money-=5;S.flags.c_sayed=true;toast('دليل: راجل بنضارة ودقن دخل الخرابة');checkClues();}else{toast('مفيش فلوس كفاية');}}});
def('sayed1n','sayed','براحتك يا هلال. الشيبسي مش هيهرب… بس أنا ممكن أنسى.');
def('sayedShop','sayed','أؤمرني يا هلال! عايز إيه؟',{ch:[{t:'شاي لعم بخيت (5 ج)',n:'sayedTea'},{t:'ولا حاجة، سلامو عليكو',n:null}]});
def('sayedTea','sayed','كوباية شاي سكر مظبوط للحارس. أهي!',{f:function(){if(S.flags.tea){toast('معاك شاي بالفعل');return;}if(S.money>=5){S.money-=5;S.flags.tea=true;toast('اشتريت الشاي ☕');checkPrep();}else toast('مفيش فلوس');}});
/* hussein */
def('hus1','hussein','اتفضل يا هلال! تحب نظبّط الشعر؟ ده شعرك محتاج لجنة تحقيق!',{n:'hus1b'});
def('hus1b','helal','لا يا عم حسين، أنا بدوّر على كشكول المحل. شفت حاجة؟',{n:'hus1c'});
def('hus1c','hussein','أنا ماسك مقص وعيني على الزبون… بس الصبح عدّى واحد ريحته توم وخل، طالع من ناحية الخرابة.',{ch:[{t:'ريحة توم وخل؟ يبقى عم فتحي!',n:'hus1f'},{t:'خليني أتأكد الأول',n:'hus1o'}]});
def('hus1f','hussein','أنا ماقلتش حاجة! أنا حلّاق مش قاضي!',{f:function(){S.flags.c_hussein=true;S.flags.leanFathi=true;toast('دليل: ريحة توم وخل');checkClues();}});
def('hus1o','hussein','عين العقل! التحقيق عايز هدوء… زي الحلاقة.',{f:function(){S.flags.c_hussein=true;toast('دليل: ريحة توم وخل');checkClues();}});
def('husW','hussein','لسه عايز تظبّط الشعر؟ ولا لسه بتحقق يا كولومبو؟');
/* bibo */
def('bibo1','bibo','هلال! هلال! بتلعب كورة؟ لسه 4 أهداف وهكسب!',{n:'bibo1b'});
def('bibo1b','helal','مش وقته يا بيبو. شفت حد خد كشكول من المحل؟',{n:'bibo1c'});
def('bibo1c','bibo','شفت عم فتحي الصبح واقف تحت شباك المحل بيبصّ جوّه! وبعدين شفت واحد تاني بدقن بيدّي القطة سردينة ويقولها "شاطرة يا شريكتي".',{ch:[{t:'استنى… قطة بتشتغل مع حد؟!',n:'bibo1d'},{t:'تمام يا بيبو، شكراً',n:'bibo1e'}]});
def('bibo1d','bibo','القطة دي اسمها بشمهندس، وبتسرق أي ورق ريحته سمك. بس قلّي، هتلعب ضربة واحدة؟',{ch:[{t:'ضربة واحدة بس!',n:'bibo1g'},{t:'بعدين يا بيبو',n:'bibo1e'}]});
def('bibo1g','bibo','شووووت! (الكورة راحت في الكشك). عم سيد! آسف! … انت تمام يا هلال؟',{n:'bibo1e'});
def('bibo1e','helal','تمام. شكراً يا بيبو.',{f:function(){S.flags.c_bibo=true;toast('دليل: القطة بشمهندس شريكة الحرامي');checkClues();}});
def('biboW','bibo','لسه ضرباتك تحت الصفر يا هلال!');
/* fathi */
def('fathiEarly','fathi','إيه ده؟ هلال بنفسه؟ بعدين يا باشا، لسه مفتوح ومش فاضي!');
def('fathi2','fathi','إيه ده؟ هلال بنفسه في كشري الأمراء؟ جاي تاكل ولا تتجسس؟',{ch:[{t:'ورّيني الكشكول يا فتحي! أنا عارف إنك سرقته!',n:'fathiA'},{t:'يا عم فتحي، مش جاي أتهمك… محتاج مساعدتك',n:'fathiB'}]});
def('fathiA','fathi','أنا؟! أنا اللي بقول إن دقّتكم أحسن من دقّتي؟! اطلع برّه! ولو عايز سردينة هتشتريها بفلوسك!',{n:'fathiA2'});
def('fathiA2','helal','يا ساتر… هو كده زعل خلاص.',{f:function(){S.flags.accused=true;},a:function(){startEvent();}});
def('fathiB','fathi','خلاص خلاص، أنا برضه شفت القطة دي بتسرق ورق السمك. وشفت راجل بدقن بيدّيها أكل! خد السردينة دي، القطة بتموت فيها.',{n:'fathiB2'});
def('fathiB2','helal','تسلم يا عم فتحي. ظلمتك في دماغي.',{f:function(){S.flags.sardine=true;S.flags.accused=false;toast('اخدت سردينة 🐟');},a:function(){startEvent();}});
def('fathiW','fathi','لسه بتدوّر؟ ربنا يوفقك. بس بلاش تقرّب من الكاونتر.');
def('fathiW2','fathi','سامحني يا هلال. بصراحة كنت غيران من الدقّة بتاعتكم.');
/* nadia */
def('nadia1','nadia','يا أهلاً يا هلال! إنت أول واحد يسأل عن القطة بشمهندس النهاردة… بس مش هتكون الأخير.',{n:'nadiaMenu'});
def('nadiaMenu','nadia','عايز حاجة؟',{ch:[{t:'سردينة (10 ج)',n:'nadiaBuy'},{t:'لا شكراً',n:null}]});
def('nadiaBuy','nadia','سردينة طازة، ريحتها تجيب القطط من بيروت!',{f:function(){if(S.flags.sardine){toast('معاك سردينة بالفعل');return;}if(S.money>=10){S.money-=10;S.flags.sardine=true;toast('اشتريت سردينة 🐟');checkPrep();}else toast('مفيش فلوس');}});
def('nadiaHave','nadia','معاك السردينة؟ استخدمها بحكمة، مش كل ورقة تتغلّف بيها!');
def('nadiaBuy0','nadia','خلّص الأول التحقيق، وبعدين تعالى هات سردينة.');
/* bakhit */
def('bakhit0','bakhit','الخرابة ممنوع الدخول. ده أمر. …إلا في حالة واحدة بس.',{n:'bakhit0b'});
def('bakhit0b','helal','حالة إيه يا عم بخيت؟',{n:'bakhit0c'});
def('bakhit0c','bakhit','كوباية شاي سكر مظبوط. من كشك عم سيد. غير كده أنا ماسمعتش حاجة!');
def('bakhitTea','bakhit','ده شاي ولا ذهب؟ (بيشرب) آه… دلوقتي أنا شفتك بتعدّي وأنا مش شايف. البوابة مفتوحة.',{f:function(){S.flags.gate=true;S.flags.tea=false;toast('البوابة اتفتحت!');checkPrep();}});
def('bakhitOpen','bakhit','ادخل ادخل. وانتبه، في راجل بدقن جوّه مبيحبش الزوّار.');
def('bakhitEarly','bakhit','مفيش دخول دلوقتي. الأوامر أوامر.');
/* cat */
def('catNo','cat','مياو… (بتبصّلك بنظرة: هات السردينة الأول، وبعدين نتكلم).');
def('catYes','cat','(بتشمّ السردينة وتقفز عليها. بتتنقل بسرعة ناحية الكرفانة وبتتشتت خالص).',{n:'catYes2'});
def('catYes2','helal','القطة اتلهت! دلوقتي الطريق فاضي للمعمل السري.',{f:function(){S.flags.catDone=true;S.flags.ramadanSeen=true;S.step=5;npcs.cat.g.position.set(24.5,0,13.5);toast('مهمة جديدة: واجه الحرامي');}});
def('catDone','cat','(بتاكل السردينة وهي سعيدة وملهاش علاقة بالدنيا).');
/* ramadan */
def('ram0','ramadan','هلال؟! إزاي وصلت؟! ده المعمل السري!',{n:'ram0b'});
def('ram0b','helal','الحرامي: رمضان صبحي! بنضارة ودقن والتر وايت… في الخرابة! والكشكول ده في إيدك!',{n:'ram0c'});
def('ram0c','ramadan','أنا مش حرامي… أنا باحث! (بيظبّط النضارة بإصبع واحد) وأنا ماسكه بالحق الشرعي للعلم.',{ch:[{t:'فهّمني ليه يا رمضان؟',n:'ramA'},{t:'هقول لماما سنية!',n:'ramB'}]});
def('ramA','ramadan','أختي خطوبتها الخميس، ووعدتها بصينية كشري عمرها ما اتاكلت زيها. كسفت أطلب الدقّة منك… قلت أسرق الكشكول وأتعلّم وأرجّعه قبل ما تحس.',{n:'ramA2'});
def('ramA2','helal','وبشمهندس شريكك؟',{n:'ramA3'});
def('ramA3','ramadan','القطة دي دماغها أكبر من دماغي. إحنا فريق: أنا العقل وهي الأيدي. خد الكشكول يا هلال… وسامحني.',{f:function(){S.flags.ramNice=true;},n:'ramEnd'});
def('ramB','ramadan','لااااا! ماما سنية لأ! الست دي لو عرفت هتحرمني من الكشري سنين! خد الكشكول واتفضل، وبالراحة على الدقن!',{f:function(){S.flags.ramNice=false;},n:'ramEnd'});
def('ramEnd','ramadan','بس الصفحة الأخيرة القطة أكلت نصها. أنا صوّرتها قبل كده: آخر سطر مكتوب "ملعقة شطة زيادة… وحبّة حب". السر مش في الخل يا هلال.',{n:'ramEnd2'});
def('ramEnd2','helal','حرامي ومعاه نصيحة كمان! امشي يا رمضان.',{f:function(){S.flags.notebook=true;S.step=6;toast('رجع الكشكول! ارجع لماما');}});
def('ramW','ramadan','أنا أصلاً كنت هرجّعه… بعد الخميس.');
/* karim */
def('kar0','karim','هلال! الصواني وصلت؟ كل المعازيم جعانين وأنا هموت من الفرحة والجوع!',{n:'kar1'});
def('kar1','helal','وصلت كلها يا عريس. وفيه حكاية طويلة عن كشكول وقطة ودقن.',{n:'kar2'});
def('kar2','karim','أنا مش فاهم حاجة، بس الريحة تجنن. إيه السر في الدقّة بتاعتكم؟ الناس بتسأل!',{ch:[{t:'هقول السر للحارة كلها!',n:'endA'},{t:'السر ده ملكي أنا بس!',n:'endB'}]});
def('endA','nar','',{f:function(){finish('A');}});
def('endB','nar','',{f:function(){finish('B');}});
def('karW','karim','الفرح مستني الصواني يا هلال… استعجل!');
def('karFirst','karim','هلال! لسه ماجبتش الصواني؟ الناس هتاكل بعض!');

function checkClues(){if(S.flags.c_sayed&&S.flags.c_hussein&&S.flags.c_bibo&&S.step===1){S.step=2;toast('خلصت التحقيقات! روح لعم فتحي');}}
function checkPrep(){if(S.step===3&&S.flags.gate&&S.flags.sardine){S.step=4;toast('جاهز! ادخل الخرابة');}}

/* dialog UI */
var curId=null,typing=null,curNode=null;
function startDialog(id){if(!id)return;inDialog=true;$('dlg').style.display='block';showNode(id);$('talk').style.display='none';}
function showNode(id){
  var n=D[id];if(!n){endDialog();return;}curId=id;curNode=n;
  if(n.f){n.f();}
  var sp=SP[n.s]||SP.nar;$('nm').textContent=sp.n;
  var p=$('pic');p.innerHTML='';if(sp.img){var im=document.createElement('img');im.src=sp.img;p.appendChild(im);}else p.textContent=sp.e||'🎬';
  $('chs').innerHTML='';$('more').style.display='none';
  var tx=n.t||'';var i=0;$('tx').textContent='';clearInterval(typing);
  if(!tx){afterText();return;}
  typing=setInterval(function(){i+=2;$('tx').textContent=tx.slice(0,i);if(i>=tx.length){clearInterval(typing);typing=null;afterText();}},22);
}
function afterText(){var n=curNode;$('tx').textContent=n.t||'';
  if(n.ch){$('chs').innerHTML='';n.ch.forEach(function(c){var b=document.createElement('button');b.className='ch';b.textContent=c.t;b.onclick=function(e){e.stopPropagation();pick(c);};$('chs').appendChild(b);});}
  else $('more').style.display='block';
}
function pick(c){if(c.f)c.f();goNext(c.n);}
function goNext(next){
  var n=curNode;
  if(next){showNode(next);return;}
  endDialog(n);
}
function endDialog(n){
  clearInterval(typing);typing=null;inDialog=false;$('dlg').style.display='none';
  n=n||curNode;if(n&&n.a){var af=n.a;n.a=null;af();}
  // run hook of last node chain: functions run when node displayed finishes
  S.mins+=8;refreshHud();save();
}
$('dlg').addEventListener('pointerdown',function(e){
  if(!curNode)return;
  if(typing){clearInterval(typing);typing=null;afterText();return;}
  if(curNode.ch)return;
  if(curNode.n)goNext(curNode.n);else endDialog();
});
// run node hooks that have no choices when node shown & no next typed (fix: hook runs on advance)
/* events */
function fadeText(lines,done){var f=$('fade');f.innerHTML='<div>'+lines+'</div>';f.style.pointerEvents='auto';f.style.opacity=1;setTimeout(function(){f.style.opacity=0;f.style.pointerEvents='none';if(done)done();},3200);}
function startEvent(){
  S.step=3;S.mins+=60;refreshHud();
  setTimeout(function(){inDialog=true;fadeText('⚡<br>الكهربا قطعت في الحارة كلها!<br><span style="font-size:17px;opacity:.8">…وبعدين تليفون ماما سنية بيرن</span>',function(){
    D.evt1={s:'mama',t:'هلال! الكهربا رجعت؟ العريس كلّمني، الفرح اتقدّم ساعة! عايزين الأكل 7 مش 8!',n:'evt2'};
    D.evt2={s:'helal',t:'يعني هدوّر على كشكول، وسردينة، وشاي، وحرامي، في ساعة؟ مفيش مشكلة. أنا بس هعيّط شوية.',f:function(){toast('مهمة: سردينة + شاي لعم بخيت');}};
    $('dlg').style.display='block';showNode('evt1');
  });},400);
}

/* dialog selection per npc */
function dialogFor(id){var f=S.flags,st=S.step;
  switch(id){
   case 'mama':if(st===0)return 'mama0';if(st===1)return 'mamaW';if(st===2)return 'mamaW2';if(st<6)return 'mamaW3';if(st===6)return 'mama6';return 'mamaW';
   case 'sayed':if(st===0)return 'pre';if(!f.c_sayed&&st===1)return 'sayed1';return 'sayedShop';
   case 'hussein':if(st===0)return 'pre';if(!f.c_hussein)return 'hus1';return 'husW';
   case 'bibo':if(st===0)return 'pre';if(!f.c_bibo)return 'bibo1';return 'biboW';
   case 'fathi':if(st<2)return 'fathiEarly';if(st===2)return 'fathi2';return f.accused?'fathiW':'fathiW2';
   case 'nadia':if(st<2)return 'nadiaBuy0';if(f.sardine)return 'nadiaHave';return 'nadia1';
   case 'bakhit':if(st<3)return 'bakhitEarly';if(f.gate)return 'bakhitOpen';if(f.tea)return 'bakhitTea';return 'bakhit0';
   case 'cat':if(f.catDone)return 'catDone';if(st<4)return 'catNo';if(f.sardine){f.sardine=false;return 'catYes';}return 'catNo';
   case 'ramadan':if(st===5)return 'ram0';return 'ramW';
   case 'karim':if(st===7)return 'kar0';return 'karFirst';}
  return null;}
function startTalk(id){if(inDialog||fadeBusy)return;var d=dialogFor(id);if(!d)return;
  var n=npcs[id];if(n){var dx=playerPos.x-n.g.position.x,dz=playerPos.z-n.g.position.z;n.g.rotation.y=Math.atan2(dx,dz);}
  Object.keys(D).forEach(function(k){delete D[k]._done;});
  startDialog(d);}

/* finale */
function finish(kind){
  inDialog=true;$('dlg').style.display='none';
  var f=S.flags;var mins=Math.round(S.played/60);
  var tA='الحارة كلها اتجمّعت على صينية الكشري. هلال وقف على كرسي وقال: "الدقّة بتاعتنا…" وكتب الوصفة على ورقة كبيرة علّقها قدّام المحل.';
  var extra=f.accused?'عم فتحي جه وهلال اعتذرله قدّام الكل على الاتهام الغلط، وقعدوا يتخانقوا على مين دقّته أحسن لحد الفجر. ':'عم فتحي جه يساعد في الصواني من غير ما حد يطلب منه. ';
  var ram=f.ramNice?'ورمضان صبحي دخل بنضارته ودقنه وخد أول صينية لخطوبة أخته، وبشمهندس مشيت وراه بتتأمّل السمك.':'ورمضان اتسحب بالدقن وهو بيقول "كان مجرد بحث علمي".';
  var tB='هلال قرر السر يفضل سرّ. الفرح نجح والكل كل وسقّف… لحد ما بشمهندس قفزت من الشباك وخطفت أكبر صينية وجريت على الخرابة. رمضان صبحي صرخ: "قلتلك الدقن مش بتتحاسب!"';
  var h='<img id="face" src="'+A.avatar_helal+'" alt=""><h1>'+(kind==='A'?'النهاية: كشري الحارة':'النهاية: السرّ والقطة')+'</h1><p>'+(kind==='A'?(tA+'<br>'+extra+ram):tB)+'</p>'+
   '<p style="opacity:.8;font-size:15px">القضية اتقفلت. الوقت اللي لعبته: حوالي '+(mins<1?'أقل من دقيقة':mins+' دقيقة')+'. القرارات: '+(f.accused?'اتهمت فتحي':'اتكلمت بذوق')+' و'+(f.ramNice?'سمعت رمضان':'هددت رمضان')+'.</p>'+
   '<button class="big" id="bagain">العب تاني من الأول</button>';
  var e=$('end');e.innerHTML=h;e.style.display='flex';S.step=8;try{localStorage.removeItem(SAVE_KEY);}catch(x){}
  $('bagain').onclick=function(){e.style.display='none';startGame(true);};
}

/* ---------- input ---------- */
function setupInput(){
  var joyEl=$('joy'),knob=$('knob');
  function jmove(e){var r=joyEl.getBoundingClientRect();var cx=r.left+r.width/2,cy=r.top+r.height/2;var dx=e.clientX-cx,dy=e.clientY-cy;var L=Math.sqrt(dx*dx+dy*dy),M=r.width/2-8;
    var k=L>M?M/L:1;dx*=k;dy*=k;knob.style.transform='translate('+dx+'px,'+dy+'px)';joy.x=dx/M;joy.z=dy/M;}
  joyEl.addEventListener('pointerdown',function(e){joy.active=true;joy.id=e.pointerId;joyEl.setPointerCapture(e.pointerId);jmove(e);e.preventDefault();});
  joyEl.addEventListener('pointermove',function(e){if(joy.active&&e.pointerId===joy.id)jmove(e);});
  function jend(e){if(e.pointerId!==joy.id)return;joy.active=false;joy.x=joy.z=0;knob.style.transform='translate(0,0)';}
  joyEl.addEventListener('pointerup',jend);joyEl.addEventListener('pointercancel',jend);
  window.addEventListener('keydown',function(e){keys[e.key.toLowerCase()]=true;if((e.key==='e'||e.key===' '||e.key==='Enter')&&!inDialog&&nearNpc)startTalk(nearNpc);});
  window.addEventListener('keyup',function(e){keys[e.key.toLowerCase()]=false;});
  $('talk').addEventListener('pointerdown',function(e){e.preventDefault();if(nearNpc)startTalk(nearNpc);});
  document.addEventListener('touchmove',function(e){e.preventDefault();},{passive:false});
  document.addEventListener('gesturestart',function(e){e.preventDefault();});
}

/* ---------- loop ---------- */
function collide(x,z){var r=.55;for(var i=0;i<colliders.length;i++){var c=colliders[i];if(x>c.x0-r&&x<c.x1+r&&z>c.z0-r&&z<c.z1+r)return true;}return false;}
function update(dt){
  var t=performance.now()/1000;
  if(!paused&&!inDialog){
    var ix=joy.x,iz=joy.z;if(keys.a||keys.arrowleft)ix-=1;if(keys.d||keys.arrowright)ix+=1;if(keys.w||keys.arrowup)iz-=1;if(keys.s||keys.arrowdown)iz+=1;
    var L=Math.sqrt(ix*ix+iz*iz);
    if(L>.12){if(L>1){ix/=L;iz/=L;L=1;}var sp=6.2*Math.min(1,L);var nx=playerPos.x+ix*sp*dt,nz=playerPos.z+iz*sp*dt;
      if(!collide(nx,playerPos.z))playerPos.x=nx;if(!collide(playerPos.x,nz))playerPos.z=nz;
      var tr=Math.atan2(ix,iz);var d=tr-playerRot;while(d>Math.PI)d-=Math.PI*2;while(d<-Math.PI)d+=Math.PI*2;playerRot+=d*Math.min(1,dt*14);
      walkT+=dt*10*L;moveAcc+=dt;S.played+=dt;if(moveAcc>3){moveAcc=0;S.mins+=1;refreshHud();}}
    else{walkT*=.9;}
    S.played+=0;
  }
  player.position.set(playerPos.x,0,playerPos.z);player.rotation.y=playerRot;
  var u=player.userData,sw=Math.sin(walkT)*.7*(Math.abs(Math.sin(walkT))>.01&&(joy.active||keys.w||keys.a||keys.s||keys.d||keys.arrowup||keys.arrowdown||keys.arrowleft||keys.arrowright)?1:0);
  u.legs[0].rotation.x=sw;u.legs[1].rotation.x=-sw;u.arms[0].rotation.x=-sw*.8;u.arms[1].rotation.x=sw*.8;u.body.position.y=Math.abs(sw)*.06;
  // npcs
  var best=null,bd=3.2;
  Object.keys(npcs).forEach(function(k){var n=npcs[k];if(!n.g.visible)return;n.t+=dt;
    if(k==='cat'){n.g.userData.tail.rotation.z=Math.sin(n.t*3)*.5;}else{var ud=n.g.userData;ud.body.position.y=Math.sin(n.t*2)*.03;ud.head.rotation.y=Math.sin(n.t*.7)*.25;ud.arms[0].rotation.x=Math.sin(n.t*1.3)*.06;ud.arms[1].rotation.x=-Math.sin(n.t*1.3)*.06;}
    if(k==='bibo'&&!inDialog){n.g.position.x=n.home.x+Math.sin(n.t*.5)*3;n.g.rotation.y=Math.cos(n.t*.5)>0?Math.PI/2:-Math.PI/2;ud.legs[0].rotation.x=Math.sin(n.t*8)*.6;ud.legs[1].rotation.x=-Math.sin(n.t*8)*.6;}
    n.mk.position.y=(k==='cat'?2.6:5.1)+Math.sin(t*4)*.2;n.mk.rotation.y+=dt*2;
    var dx=n.g.position.x-playerPos.x,dz=n.g.position.z-playerPos.z,d=Math.sqrt(dx*dx+dz*dz);if(d<bd){bd=d;best=k;}
    if(d<7&&k!=='bibo'){var df=Math.atan2(-dx,-dz)-n.g.rotation.y;while(df>Math.PI)df-=Math.PI*2;while(df<-Math.PI)df+=Math.PI*2;n.g.rotation.y+=df*Math.min(1,dt*3);}
  });
  nearNpc=best;$('talk').style.display=(best&&!inDialog&&!paused)?'flex':'none';
  // fade occluding buildings
  var ccx=camera.position.x,ccy=camera.position.y,ccz=camera.position.z;
  bldgs.forEach(function(b){var hit=segBox(ccx,ccy,ccz,playerPos.x,1.6,playerPos.z,b.box);var tg=hit?.18:1;b.op+=(tg-b.op)*Math.min(1,dt*8);b.side.opacity=b.op;b.top.opacity=b.op;b.side.depthWrite=b.op>.95;b.top.depthWrite=b.op>.95;b.extras.forEach(function(e){e.visible=b.op>.6;});});
  // camera
  var cx=playerPos.x,cz=playerPos.z;camera.position.x+=(cx-camera.position.x)*Math.min(1,dt*6);camera.position.z+=((cz+7.6)-camera.position.z)*Math.min(1,dt*6);camera.position.y=12.5;
  camera.lookAt(camera.position.x,0,camera.position.z-7.6+.8);
  if(window.__cam){var C=window.__cam;camera.position.set(C[0],C[1],C[2]);camera.lookAt(C[3],C[4],C[5]);}
  if(S&&!paused){lighting();if(t-lastSave>5){lastSave=t;save();}}
}
function segBox(x0,y0,z0,x1,y1,z1,b){var t0=0,t1=1,d=[x1-x0,y1-y0,z1-z0],o=[x0,y0,z0],mn=[b[0],b[1],b[2]],mx=[b[3],b[4],b[5]];for(var i=0;i<3;i++){if(Math.abs(d[i])<1e-6){if(o[i]<mn[i]||o[i]>mx[i])return false;}else{var a=(mn[i]-o[i])/d[i],c=(mx[i]-o[i])/d[i];if(a>c){var t=a;a=c;c=t;}if(a>t0)t0=a;if(c<t1)t1=c;if(t0>t1)return false;}}return true;}
function loop(){requestAnimationFrame(loop);var dt=Math.min(.05,clock.getDelta());if(S)update(dt);renderer.render(scene,camera);}
function resize(){var w=innerWidth,h=innerHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.fov=w/h<1?62:48;camera.updateProjectionMatrix();}

/* ---------- start ---------- */
function startGame(fresh){
  var sv=fresh?null:loadSave();S=sv||newState();if(!S.played)S.played=0;
  playerPos.x=S.pos.x;playerPos.z=S.pos.z;playerRot=S.rot||0;camera.position.set(playerPos.x,12.5,playerPos.z+7.6);
  $('menu').style.display='none';paused=false;inDialog=false;$('dlg').style.display='none';
  Object.keys(D).forEach(function(k){delete D[k]._done;});
  if(fresh){gateMesh.visible=true;if(colliders.indexOf(gateCol)<0)colliders.push(gateCol);npcs.cat.g.position.set(27,0,15.5);}
  refreshHud();lighting();
  if(S.step===0&&!S.flags.intro){S.flags.intro=true;inDialog=true;fadeText('🕘 الساعة 9 الصبح<br>حارة النص نص<br><span style="font-size:17px;opacity:.8">النهاردة فرح كريم… و50 صينية كشري مستنيّة</span>',function(){inDialog=false;startTalk('mama');});}
}
async function init(){
  renderer=new THREE.WebGLRenderer({canvas:$('c'),antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  camera=new THREE.PerspectiveCamera(48,1,.5,160);
  var imgs=await Promise.all([loadImg(A.face_helal),loadImg(A.face_ramadan)]);
  if(imgs[0]){tex.helal=new THREE.Texture(imgs[0]);tex.helal.needsUpdate=true;tex.helal.anisotropy=4;}
  if(imgs[1]){tex.ramadan=new THREE.Texture(imgs[1]);tex.ramadan.needsUpdate=true;tex.ramadan.anisotropy=4;}
  buildWorld();buildNpcs();buildPlayer();setupInput();resize();window.addEventListener('resize',resize);
  S=newState();lighting();
  var sv=loadSave();if(sv){$('bcont').style.display='';}
  $('bnew').onclick=function(){startGame(true);};$('bcont').onclick=function(){startGame(false);};
  $('menu').style.display='flex';$('loading').style.display='none';
  loop();
  window.G={S:function(){return S},tp:function(x,z){playerPos.x=x;playerPos.z=z;},step:function(n){S.step=n;refreshHud();},flag:function(k,v){S.flags[k]=v;refreshHud();},talk:startTalk,start:startGame,near:function(){return nearNpc;},joy:joy,keys:keys,npcs:npcs,mins:function(m){S.mins=m;lighting();refreshHud();},finish:finish,tick:function(){}};
}
init();
})();
