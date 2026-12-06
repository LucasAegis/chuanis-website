(function(){
  'use strict';
  if(new URLSearchParams(location.search).has('embed'))document.body.classList.add('embed');
  var cv=document.getElementById('scene'),ctx=cv.getContext('2d');
  var W=1000,H=500,DPR=Math.min(window.devicePixelRatio||1,2);

  function fit(){
    var cssW=cv.clientWidth||W;
    var cssH=cssW*H/W;
    var dpr=Math.min(window.devicePixelRatio||1,2);
    cv.width=Math.round(cssW*dpr);
    cv.height=Math.round(cssH*dpr);
    cv.style.height=cssH+'px';
    ctx.setTransform(dpr*cssW/W,0,0,dpr*cssH/H,0,0);
  }
  // Report true content height to parent; parent sets iframe height exactly.
  // No ResizeObserver: resizing the iframe reflows inner content -> feedback loop.
  /* 只上报 body 自身的内容高度。
   * 坑：iframe 里 documentElement.scrollHeight 等于"当前视口高度"，一旦用
   * max(body, documentElement) 上报，父页会把 iframe 撑到视口那么高；撑高后内层
   * 视口再变大、再上报更大值，形成每次 +2px 的自激循环（实测被撑到 4800px，
   * 页面上出现几整屏空白）。这里只取 body 盒子高度，并做数值去抖。 */
  var __lastH = -1;
  function reportHeight(){
    var h = Math.floor(document.body ? document.body.getBoundingClientRect().height : 0);
    if (h > 0 && Math.abs(h - __lastH) < 1) return;
    __lastH = h;
    try{window.parent.postMessage({type:'chuanis-frame-height',h:h,id:'serialization'},'*');}catch(e){}
  }
  fit();reportHeight();
  window.addEventListener('resize',function(){fit();reportHeight();});

  var DUR=11.6;                 // 动画总长（秒）
  // URL 参数：?t=9.5 直接跳到某秒；?fail=1 从意外脱离分支开始；?pause=1 打开即暂停
  var qs=new URLSearchParams(location.search);
  var t=Math.max(0,Math.min(DUR-0.01,parseFloat(qs.get('t'))||0));
  var playing=qs.get('pause')!=='1';
  var speed=1,failMode=qs.get('fail')==='1',last=0;

  var phases=[
    {s:0,e:0.9,id:'00',name:'STANDBY / SYSTEM ARMED'},
    {s:0.9,e:1.8,id:'01',name:'Step 0 · physical contact & detection'},
    {s:1.8,e:3.0,id:'02',name:'Step 1 · anchoring (implicit handshake)'},
    {s:3.0,e:3.4,id:'03',name:'Step 2 · signal loss, T=0 ruling'},
    {s:3.4,e:6.4,id:'04',name:'Step 3 · encode Count 1 / 2 / 3'},
    {s:6.4,e:7.8,id:'05',name:'Step 4 · encoding end (long silence)'},
    {s:7.8,e:10.8,id:'06',name:'Step 5 · dual-timer ruling -> S2 -> S1'},
    {s:10.8,e:11.6,id:'07',name:'Powered / lifecycle maintained'}
  ];
  function phaseAt(x){for(var i=0;i<phases.length;i++)if(x>=phases[i].s&&x<phases[i].e)return phases[i];return phases[phases.length-1];}
  function curState(x){return failMode?stateFail(x):state(x);}
  function curPhase(x){return failMode?failPhaseAt(x):phaseAt(x);}

  // 指纹脉冲窗口：[开始,结束,是否锚定]
  var pulses=[[1.85,2.95,true],[3.45,3.72,false],[4.45,4.72,false],[5.45,5.72,false]];
  function signalAt(x){
    for(var i=0;i<pulses.length;i++){
      var p=pulses[i];if(x<p[0]||x>p[1])continue;
      var u=(x-p[0])/(p[1]-p[0]);
      // 五段脉冲簇：on 2 : off 1 : on 3 : off 1 : on 2
      var seg=(p[2]?u*10:u*4)%9;
      return (seg<2||seg>=3&&seg<6||seg>=7)?1:0;
    }
    return 0;
  }

  // 动态状态（正常通电流程）
  function state(x){
    var contact=x>=0.9;
    var approach=Math.max(0,Math.min(1,(x-0.9)/0.55));
    var cx1=250+150*approach;
    var cw=180,cy=150,ch=160,cx2=590;
    var count=x>=3.72?1:0;if(x>=4.72)count=2;if(x>=5.72)count=3;
    // 计时器：T=0 起跑，每次脉冲复位；长静默后跑满
    var start=3.4,reset=[3.72,4.72,5.72];
    var base=start;for(var i=0;i<reset.length;i++)if(x>=reset[i])base=reset[i];
    var hw=Math.max(0,Math.min(1,(x-base)/1.4));
    var lg=Math.max(0,Math.min(1,(x-base)/2.8));
    var s2=(x>=9.2),s1=(x>=10.0),current=(x>=9.9);
    return {fail:false,contact:contact,cx1:cx1,cw:cw,cy:cy,ch:ch,cx2:cx2,
            count:count,hw:hw,lg:lg,s2:s2,s1:s1,current:current,signal:signalAt(x)};
  }

  // 意外脱离分支（独立时间线：通电维持 → 外部检出 → 先断电 → 后分离）
  // 前提：COMPLETE握手、处于已通电维持状态；不再发送任何测试序列。
  // 检出：外部脱离检测信号源（压力/应变传感器）感知载体非预期分离趋势 —— 比电学变化更早。
  // 响应：先紧急断电（S1/S2 同帧断开、切断能量），确认断电后才执行机械分离。
  var FD={detect:2.8, powerOff:2.8, mechStart:3.8, mechEnd:5.0};
  function failPhaseAt(x){
    if(x<FD.detect)  return {id:'F0',name:'Powered · external sensor monitoring'};
    if(x<FD.mechStart)return {id:'F1',name:'detachment detected -> emergency power-off'};
    if(x<FD.mechEnd)  return {id:'F2',name:'power-off confirmed -> mechanical release'};
    return {id:'F3',name:'fail-safe · both loops stay open'};
  }
  function stateFail(x){
    var detected=x>=FD.detect;
    var powerOff=x>=FD.powerOff;
    var mech=Math.max(0,Math.min(1,(x-FD.mechStart)/(FD.mechEnd-FD.mechStart)));  
    var cx1=400-150*mech;  // 接触位 400 → 分离位 250
    var contact=!powerOff; // 断电瞬间接触效力即终止，界面标记转为断开
    return {fail:true,detected:detected,powerOff:powerOff,mech:mech,
            contact:contact,cx1:cx1,cw:180,cy:150,ch:160,cx2:590,
            count:0,hw:0,lg:0,s2:!powerOff,s1:!powerOff,
            current:!powerOff,signal:0};
  }

  function grid(){
    ctx.fillStyle='#F8F6F0';ctx.fillRect(0,0,W,H);
    ctx.strokeStyle='rgba(120,112,96,.10)';ctx.lineWidth=1;
    for(var x=0;x<=W;x+=40){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();}
    for(var y=0;y<=H;y+=40){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}
  }

  function conductor(x,y,w,h,label,color,tone){
    ctx.save();
    ctx.fillStyle=tone==='c1'?'rgba(181,52,42,.055)':'rgba(11,61,36,.055)';
    ctx.fillRect(x,y,w,h);
    ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
    ctx.strokeStyle=tone==='c1'?'rgba(181,52,42,.10)':'rgba(11,61,36,.10)';
    for(var i=-h;i<w+h;i+=14){ctx.beginPath();ctx.moveTo(x+i,y+h);ctx.lineTo(x+i+h,y);ctx.stroke();}
    ctx.restore();
    ctx.strokeStyle=color;ctx.lineWidth=2;ctx.strokeRect(x+.5,y+.5,w-1,h-1);
    ctx.fillStyle=color;ctx.font='700 19px ui-monospace,Consolas,monospace';
    ctx.fillText(label,x+13,y+28);
    ctx.font='10px ui-monospace,Consolas,monospace';ctx.fillStyle='#6B665C';
    ctx.fillText(tone==='c1'?'SOURCE / FIRST SYSTEM':'RECEIVER / SECOND SYSTEM',x+13,y+44);
  }

  function sw(x,y,closed,label){
    ctx.strokeStyle=closed?'#0B3D24':'#B5342A';ctx.lineWidth=3;ctx.lineCap='round';
    ctx.beginPath();ctx.arc(x-16,y,4,0,6.29);ctx.fillStyle=closed?'#0B3D24':'#B5342A';ctx.fill();
    ctx.beginPath();ctx.arc(x+16,y,4,0,6.29);ctx.fill();
    ctx.beginPath();ctx.moveTo(x-16,y);
    if(closed)ctx.lineTo(x+16,y);else ctx.lineTo(x+13,y-15);
    ctx.stroke();
    ctx.fillStyle=closed?'#0B3D24':'#B5342A';ctx.font='700 11px ui-monospace,Consolas,monospace';
    ctx.fillText(label,x-8,y+30);
    ctx.font='10px ui-monospace,Consolas,monospace';ctx.fillStyle='#6B665C';
    ctx.fillText(closed?'CLOSED':'OPEN',x-14,y-24);
  }

  function ring(cx,cy,r,p,color,label){
    ctx.strokeStyle='rgba(120,112,96,.22)';ctx.lineWidth=5;
    ctx.beginPath();ctx.arc(cx,cy,r,0,6.29);ctx.stroke();
    ctx.strokeStyle=color;ctx.lineWidth=5;ctx.lineCap='round';
    ctx.beginPath();ctx.arc(cx,cy,r,-Math.PI/2,-Math.PI/2+6.283*p);ctx.stroke();
    ctx.fillStyle='#1B1A17';ctx.font='700 11px ui-monospace,Consolas,monospace';
    ctx.textAlign='center';ctx.fillText(label,cx,cy+4);ctx.textAlign='left';
  }

  function pathOf(s){
    var gx=s.cx1+s.cw, gy=s.cy+s.ch/2;
    return [[s.cx1+18,gy+22],[s.cx1+58,gy+22],[s.cx1+96,gy+22],[gx,gy],[s.cx2,gy],[s.cx2+50,gy],[s.cx2+118,gy]];
  }
  function pointOn(path,u){
    var segs=[],total=0;
    for(var i=0;i<path.length-1;i++){
      var a=path[i],b=path[i+1],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
      segs.push({a:a,b:b,len:len});total+=len;
    }
    var d=u*total;
    for(var j=0;j<segs.length;j++){
      if(d<=segs[j].len){var k=d/segs[j].len;return [segs[j].a[0]+(segs[j].b[0]-segs[j].a[0])*k,segs[j].a[1]+(segs[j].b[1]-segs[j].a[1])*k];}
      d-=segs[j].len;
    }
    return path[path.length-1];
  }

  function draw(){
    grid();
    var s=curState(t);
    var C1='#B5342A',C2='#0B3D24';

    // 标注
    ctx.fillStyle='#6B665C';ctx.font='11px ui-monospace,Consolas,monospace';
    ctx.fillText('LOW-VOLTAGE TEST SIGNAL',110,96);
    ctx.fillText('MAIN POWER PATH',110,345);

    // 导体
    conductor(s.cx1,s.cy,s.cw,s.ch,'C1',C1,'c1');
    conductor(s.cx2,s.cy,s.cw,s.ch,'C2',C2,'c2');

    // 接触界面 301
    var gx=s.cx1+s.cw,gy=s.cy+s.ch/2;
    if(s.contact){
      var glow=ctx.createRadialGradient(gx,gy,0,gx,gy,34);
      glow.addColorStop(0,'rgba(181,52,42,.55)');glow.addColorStop(1,'rgba(181,52,42,0)');
      ctx.fillStyle=glow;ctx.beginPath();ctx.arc(gx,gy,34,0,6.29);ctx.fill();
      ctx.fillStyle=C1;ctx.beginPath();ctx.arc(gx,gy,4,0,6.29);ctx.fill();
    }else{
      ctx.strokeStyle='rgba(181,52,42,.45)';ctx.setLineDash([4,4]);
      ctx.beginPath();ctx.moveTo(gx,gy-30);ctx.lineTo(gx,gy+30);ctx.stroke();ctx.setLineDash([]);
    }
    // 接触界面编号：加浅底并上移，避免被接触光晕/导体框盖住末位
    ctx.fillStyle='rgba(248,246,240,.9)';ctx.fillRect(gx-16,gy-56,34,15);
    ctx.fillStyle=s.contact?C1:'#6B665C';ctx.font='10px ui-monospace,Consolas,monospace';
    ctx.fillText('301',gx-12,gy-45);

    // 主回路
    var path=pathOf(s);
    ctx.strokeStyle=s.current?'rgba(11,61,36,.30)':'rgba(120,112,96,.25)';
    ctx.lineWidth=6;ctx.lineJoin='round';
    ctx.beginPath();ctx.moveTo(path[0][0],path[0][1]);
    for(var i=1;i<path.length;i++)ctx.lineTo(path[i][0],path[i][1]);
    ctx.stroke();

    // 电流粒子
    if(s.current){
      for(var k=0;k<64;k++){
        var u=((k/64)+(t*0.35))%1;
        var p=pointOn(path,u);
        ctx.fillStyle='rgba(11,61,36,'+(0.35+0.5*Math.sin(k*1.7+t*4)*0.5+0.25)+')';
        ctx.beginPath();ctx.arc(p[0],p[1],2.6,0,6.29);ctx.fill();
      }
    }

    // 开关：画在导体上方，不与框内文字重叠
    sw(s.cx1+56,s.cy-16,s.s1,'S1');
    sw(s.cx2+56,s.cy-16,s.s2,'S2');

    // 脉冲信号（导线上的红点）
    if(s.signal&&s.contact){
      var pu=((t*2.2)%1);
      var pp=pointOn(path,0.08+pu*0.42);
      ctx.fillStyle=C1;ctx.shadowColor=C1;ctx.shadowBlur=14;
      ctx.beginPath();ctx.arc(pp[0],pp[1],5,0,6.29);ctx.fill();ctx.shadowBlur=0;
    }

    // 双计时器
    ring(300,408,26,s.hw,'#405F70','10ms HW');
    ring(392,408,26,s.lg,'#B5342A','20ms LOGIC');
    ctx.fillStyle='#6B665C';ctx.font='10px ui-monospace,Consolas,monospace';
    ctx.fillText('HW TIMER',268,456);
    ctx.fillText('LOGIC TIMER',362,456);

    // COUNT 大字
    ctx.fillStyle='#6B665C';ctx.font='10px ui-monospace,Consolas,monospace';
    ctx.fillText(failMode?'HANDSHAKE':'COUNT',690,392);
    if(failMode){
      ctx.fillStyle=C2;ctx.font='700 20px ui-monospace,Consolas,monospace';
      ctx.fillText('COMPLETE',688,440);
    }else{
      ctx.fillStyle=s.count>=3?C2:'#1B1A17';ctx.font='800 52px ui-monospace,Consolas,monospace';
      ctx.fillText(String(s.count),688,444);
    }

    // 示波器
    var ox=745,oy=372,ow=210,oh=88;
    ctx.strokeStyle='#D7D1C1';ctx.lineWidth=1;ctx.strokeRect(ox+.5,oy+.5,ow-1,oh-1);
    ctx.fillStyle='#6B665C';ctx.font='9px ui-monospace,Consolas,monospace';ctx.fillText('SIGNAL SCOPE',ox+6,oy-6);
    ctx.strokeStyle='rgba(120,112,96,.18)';ctx.beginPath();ctx.moveTo(ox,oy+oh/2);ctx.lineTo(ox+ow,oy+oh/2);ctx.stroke();
    ctx.strokeStyle=C1;ctx.lineWidth=1.6;ctx.beginPath();
    for(var px=0;px<=ow;px+=2){
      var tt=t-1.6+px/ow*1.6;
      var v=failMode?0:signalAt(tt);   // 意外脱离阶段无测试信号
      var yy=oy+oh-10-v*(oh-24);
      if(px===0)ctx.moveTo(ox+px,yy);else ctx.lineTo(ox+px,yy);
    }
    ctx.stroke();

    // 裁决 / FAIL
    if(s.fail){
      if(!s.detected){
        ctx.fillStyle=C2;ctx.font='800 22px ui-monospace,Consolas,monospace';
        ctx.fillText('LIVE / powered',404,66);
        ctx.fillStyle='#6B665C';ctx.font='11px ui-monospace,Consolas,monospace';
        ctx.fillText('external sensor watches carrier · no more test pulses',404,88);
      }else{
      ctx.fillStyle='rgba(181,52,42,.92)';ctx.font='800 32px ui-monospace,Consolas,monospace';
      ctx.fillText('FAIL-SAFE',404,66);
      ctx.fillStyle='#6B665C';ctx.font='11px ui-monospace,Consolas,monospace';
      if(!s.powerOff){
        ctx.fillText('detachment detected: unintended separation',404,88);
      }else if(s.mech<1){
        ctx.fillText('① power off: S1 / S2 open same frame',404,88);
        ctx.fillText('② release only after power-off confirmed',404,104);
      }else{
        ctx.fillText('both loops open · no hot unplug, no arc',404,88);
      }
      }
    }else if(t>=9.2&&t<9.9){
      ctx.fillStyle=C2;ctx.font='800 20px ui-monospace,Consolas,monospace';
      ctx.fillText('COUNT=3 match -> C2 path intact -> S2 closes first',232,72);
    }else if(t>=9.9){
      ctx.fillStyle=C2;ctx.font='800 20px ui-monospace,Consolas,monospace';
      ctx.fillText('S2 before S1: main power applied only now',232,72);
    }
  }
  function chY(s){return 34;}

  function updateHud(){
    var s=curState(t),p=curPhase(t);
    document.getElementById('sceneId').textContent=p.id+' / '+p.name;
    document.getElementById('hTime').textContent=(t/DUR*100).toFixed(1)+' ms';
    var c=document.getElementById('hCount');c.textContent=failMode?'COMPLETE ✓':String(s.count);c.className='v'+(failMode?' green':(s.count>=3?' green':''));
    var swEl=document.getElementById('hSwitch');
    swEl.textContent=(s.s1?'CLOSED':'OPEN')+' / '+(s.s2?'CLOSED':'OPEN');
    if(failMode&&!s.detected)swEl.textContent='CLOSED / CLOSED';
    swEl.className='v '+((s.s1&&s.s2)?'green':'');
    var v=document.getElementById('hVerdict');
    if(s.fail){
      if(!s.detected){v.textContent='powered · monitoring';v.className='v green';}
      else if(s.mech<1){v.textContent='detachment · power off first';v.className='v red';}
      else{v.textContent='fail-safe · released';v.className='v red';}
    }
    else if(t>=9.2){v.textContent='genuine · safe power-on';v.className='v green';}
    else if(t>=3.4){v.textContent='verifying · Count '+s.count;v.className='v';}
    else{v.textContent='STANDBY';v.className='v';}
    document.getElementById('prog').style.width=(t/DUR*100)+'%';
  }

  function loop(ts){
    if(!last)last=ts;
    var dt=Math.min(0.05,(ts-last)/1000);last=ts;
    if(playing){t+=dt*speed;if(t>DUR)t=0;}
    draw();updateHud();requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  var playBtn=document.getElementById('play');
  playBtn.addEventListener('click',function(){
    playing=!playing;playBtn.textContent=playing?'⏸ Pause':'▶ Play';
    playBtn.className=playing?'on':'';
  });
  document.getElementById('replay').addEventListener('click',function(){t=0;playing=true;playBtn.textContent='⏸ Pause';playBtn.className='on';});
  var speedBtn=document.getElementById('speed');
  speedBtn.addEventListener('click',function(){speed=speed===1?0.5:speed===0.5?2:1;speedBtn.textContent='Speed x'+speed;});
  var brBtn=document.getElementById('branch');
  brBtn.addEventListener('click',function(){
    failMode=!failMode;brBtn.textContent=failMode?'Switch to: normal power-on':'Switch to: detachment';
    brBtn.className=failMode?'warn on':'';t=0;
  });
  Array.prototype.forEach.call(document.querySelectorAll('button[data-t]'),function(b){
    b.addEventListener('click',function(){t=parseFloat(b.getAttribute('data-t'));playing=true;playBtn.textContent='⏸ Pause';playBtn.className='on';});
  });
})();
