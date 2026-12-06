(function(){
  'use strict';
  if(new URLSearchParams(location.search).has('embed'))document.body.classList.add('embed');
  var cv=document.getElementById('scene'),ctx=cv.getContext('2d');
  var W=1000,H=660,DPR=Math.min(window.devicePixelRatio||1,2);

  // ===== 示例参数（毫秒）=====
  var T_POWER=10;        // 物理接触后 C1 导通上电
  var T_ANCHOR=110;      // 上电后稳定 100ms → 锚定完成
  var T0=110;            // 首次脱离 → 周期开始
  var P=[{on:125,off:175},{on:190,off:240},{on:255,off:305}]; // 三次通断
  var T_HW=100;          // 硬件超时时长
  var T_LOGIC=110;       // 最终确认时长
  var T_RESET_DELAY=25;  // 硬件复位延时
  var T_SIL_START=305;   // 最后一次脱离，进入最终静默
  var T_HW_EVT=T_SIL_START+T_HW;      // 405 硬件停工事件
  var T_VERDICT=T_SIL_START+T_LOGIC;  // 415 逻辑最终裁决
  var T_HW_RESET=T_HW_EVT+T_RESET_DELAY; // 430 硬件复位
  var T_DECODE=435, T_EXEC=450, TOTAL=470;

  var DUR=14.2;                 // 动画总长（秒）
  var MS_PER_SEC=TOTAL/DUR;
  var t=0,playing=true,speed=1,last=0;

  var qs=new URLSearchParams(location.search);
  if(qs.has('t')){t=Math.max(0,Math.min(DUR-0.01,parseFloat(qs.get('t'))||0));playing=false;}
  if(qs.has('pause'))playing=false;
  if(qs.has('speed'))speed=parseFloat(qs.get('speed'))||1;

  function fit(){
    var cssW=cv.clientWidth||W;
    var cssH=cssW*H/W;
    var dpr=Math.min(window.devicePixelRatio||1,2);
    cv.width=Math.round(cssW*dpr);
    cv.height=Math.round(cssH*dpr);
    cv.style.width='100%';cv.style.height=cssH+'px';
    ctx.setTransform(dpr*cssW/W,0,0,dpr*cssH/H,0,0);
  }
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
    try{window.parent.postMessage({type:'chuanis-frame-height',h:h,id:'implicit'},'*');}catch(e){}
  }
  fit();reportHeight();
  window.addEventListener('resize',function(){fit();reportHeight();});

  // ===== 由模拟时间推导状态（可跳帧）=====
  function voltageAt(ms){
    if(ms<T_POWER)return 0;
    if(ms<T_ANCHOR)return 4.95+Math.sin(ms*0.25)*0.012;
    for(var i=0;i<P.length;i++){
      if(ms>=P[i].on&&ms<P[i].off)return 5.0;
      if(ms<P[i].on){ if(i===0)return 0; return 0; }
      if(i===P.length-1)return 0;
    }
    return 0;
  }
  function countAt(ms){
    var c=0;for(var i=0;i<P.length;i++)if(ms>=P[i].off)c++;return c;
  }
  // 当前是否处于某段静默；返回起点（用于双轨计时）
  function silentStart(ms){
    if(ms>=T0&&ms<P[0].on)return T0;
    if(ms>=P[0].off&&ms<P[1].on)return P[0].off;
    if(ms>=P[1].off&&ms<P[2].on)return P[1].off;
    if(ms>=T_SIL_START)return T_SIL_START;
    return -1;
  }
  function hwElapsed(ms){var s=silentStart(ms);return s<0?0:Math.min(ms-s,T_HW);}
  function logicElapsed(ms){var s=silentStart(ms);return s<0?0:Math.min(ms-s,T_LOGIC);}
  function isResetWindow(ms){
    return (ms>=P[0].on&&ms<P[0].on+9)||(ms>=P[1].on&&ms<P[1].on+9)||(ms>=P[2].on&&ms<P[2].on+9);
  }
  function stageOf(ms){
    if(ms<T_POWER)return ['00 / physical contact',0];
    if(ms<T_ANCHOR)return ['01 / power-on anchoring',1];
    if(ms<P[0].on)return ['02 / detachment · T=0',2];
    if(ms<T_SIL_START)return ['03 / intermittent counting',3];
    if(ms<T_VERDICT)return ['04 / silent dual-timer ruling',4];
    if(ms<T_EXEC)return ['05 / lookup & decode',5];
    return ['06 / controlled execution',6];
  }

  // ===== 绘图小工具 =====
  function box(x,y,w,h,title,active){
    ctx.fillStyle=active?'rgba(181,52,42,.05)':'rgba(27,26,23,.018)';
    ctx.fillRect(x,y,w,h);
    ctx.strokeStyle=active?'rgba(181,52,42,.5)':'#D7D1C1';ctx.lineWidth=1;
    ctx.strokeRect(x+.5,y+.5,w-1,h-1);
    ctx.fillStyle=active?'#B5342A':'#6B665C';
    ctx.font='600 10px ui-monospace,Consolas,monospace';
    ctx.fillText(title,x+10,y+17);
  }
  function ring(cx,cy,r,p,label,color,sub){
    ctx.lineWidth=5;ctx.strokeStyle='#E2DDD0';
    ctx.beginPath();ctx.arc(cx,cy,r,0,Math.PI*2);ctx.stroke();
    if(p>0){
      ctx.strokeStyle=color;ctx.lineCap='round';
      ctx.beginPath();ctx.arc(cx,cy,r,-Math.PI/2,-Math.PI/2+Math.PI*2*p);ctx.stroke();
      ctx.lineCap='butt';
    }
    ctx.fillStyle='#1B1A17';ctx.textAlign='center';
    ctx.font='700 15px ui-monospace,Consolas,monospace';ctx.fillText(label,cx,cy+3);
    ctx.fillStyle='#6B665C';ctx.font='9px ui-monospace,Consolas,monospace';ctx.fillText(sub,cx,cy+r+15);
    ctx.textAlign='left';
  }

  function draw(ms){
    ctx.clearRect(0,0,W,H);
    // 淡网格
    ctx.strokeStyle='rgba(27,26,23,.045)';ctx.lineWidth=1;
    for(var g=40;g<W;g+=40){ctx.beginPath();ctx.moveTo(g,0);ctx.lineTo(g,H);ctx.stroke();}
    for(var g2=40;g2<H;g2+=40){ctx.beginPath();ctx.moveTo(0,g2);ctx.lineTo(W,g2);ctx.stroke();}

    var X0=58,X1=690,YTOP=74,YBOT=384;   // 波形区
    function mx(m){return X0+(m/TOTAL)*(X1-X0);}
    function my(v){return YBOT-(v/5.5)*(YBOT-YTOP);}

    // 区间带
    ctx.fillStyle='rgba(181,52,42,.075)';ctx.fillRect(X0,my(5.25),X1-X0,my(4.75)-my(5.25));
    var anchored=ms>=T_ANCHOR;
    if(anchored){ctx.fillStyle='rgba(11,61,36,.14)';ctx.fillRect(X0,my(5.0),X1-X0,my(4.90)-my(5.0));}
    ctx.fillStyle='#B5342A';ctx.font='10px ui-monospace,Consolas,monospace';
    ctx.fillText('valid window [4.75, 5.25]',X0+6,YTOP-30);
    if(anchored){ctx.fillStyle='#0B3D24';ctx.fillText('anchored [4.90, 5.00] · steady 4.95V',X0+330,YTOP-30);}

    // 坐标轴
    ctx.strokeStyle='#B9B3A4';ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(X0,YTOP-14);ctx.lineTo(X0,YBOT);ctx.lineTo(X1+8,YBOT);ctx.stroke();
    ctx.fillStyle='#6B665C';ctx.font='10px ui-monospace,Consolas,monospace';
    ctx.fillText('5V',26,my(5)+4);ctx.fillText('0V',26,my(0)+4);
    for(var tk=0;tk<=TOTAL;tk+=100){ctx.fillText(tk+'',mx(tk)-9,YBOT+17);}
    ctx.textAlign='right';ctx.fillText('ms',X1+6,YBOT+17);ctx.textAlign='left';  // 单位贴住时间轴末端，不压右侧面板边框

    // 波形（未发生部分淡虚线，已发生部分实线）
    function wave(upto,dashed,color,lw){
      ctx.save();ctx.beginPath();
      var first=true;
      for(var x=X0;x<=Math.max(X0,mx(upto));x+=2){
        var m=((x-X0)/(X1-X0))*TOTAL;
        if(m>upto+0.01)break;
        var y=my(voltageAt(m));
        if(first){ctx.moveTo(x,y);first=false;}else ctx.lineTo(x,y);
      }
      if(dashed){ctx.setLineDash([4,4]);ctx.strokeStyle='rgba(107,102,92,.35)';}
      else{ctx.strokeStyle=color;}
      ctx.lineWidth=lw;ctx.stroke();ctx.restore();
    }
    wave(TOTAL,true,null,1);
    wave(ms,false,'#B5342A',2.5);

    // 扫描头
    if(ms>0&&ms<=TOTAL){
      var hx=mx(ms),hy=my(voltageAt(ms));
      ctx.strokeStyle='rgba(181,52,42,.25)';ctx.setLineDash([3,4]);
      ctx.beginPath();ctx.moveTo(hx,YTOP-10);ctx.lineTo(hx,YBOT);ctx.stroke();ctx.setLineDash([]);
      ctx.fillStyle='#B5342A';ctx.beginPath();ctx.arc(hx,hy,4.5,0,Math.PI*2);ctx.fill();
    }

    // T=0 竖线
    if(ms>=T0){
      ctx.strokeStyle='#B5342A';ctx.setLineDash([5,4]);
      ctx.beginPath();ctx.moveTo(mx(T0),YTOP);ctx.lineTo(mx(T0),YBOT);ctx.stroke();ctx.setLineDash([]);
      ctx.fillStyle='#B5342A';ctx.font='700 11px ui-monospace,Consolas,monospace';
      var t0x=mx(T0)+9;
      ctx.fillStyle='rgba(244,241,232,.94)';ctx.fillRect(t0x-5,YTOP-18,106,18);
      ctx.fillStyle='#B5342A';ctx.font='700 11px ui-monospace,Consolas,monospace';
      ctx.fillText('T=0 · cycle start',t0x,YTOP-4);
    }
    // 三次事件标注
    for(var i=0;i<P.length;i++){
      if(ms>=P[i].off){
        var ex=mx((P[i].on+P[i].off)/2);
        ctx.fillStyle='#0B3D24';ctx.font='700 13px ui-monospace,Consolas,monospace';
        ctx.fillText('Event '+(i+1),ex-24,my(5)-13);
        ctx.strokeStyle='rgba(11,61,36,.5)';ctx.beginPath();
        ctx.moveTo(ex,my(5)-9);ctx.lineTo(ex,my(5)-24);ctx.stroke();
      }
    }
    // 清零重置提示
    if(isResetWindow(ms)){
      ctx.fillStyle='rgba(181,52,42,.95)';
      ctx.fillRect(mx(ms)-52,YBOT-58,104,22);
      ctx.fillStyle='#fff';ctx.font='700 10px ui-monospace,Consolas,monospace';
      ctx.fillText('silence <100ms -> reset',mx(ms)-46,YBOT-43);
    }
    // 双轨裁决标注
    if(ms>=T_HW_EVT&&ms<T_VERDICT){
      ctx.fillStyle='#405F70';ctx.font='600 11px ui-monospace,Consolas,monospace';
      ctx.fillText('T=405ms HW timeout -> caught by logic',X0+8,YBOT-16);
    }
    if(ms>=T_VERDICT){
      ctx.strokeStyle='#0B3D24';ctx.setLineDash([6,4]);
      ctx.beginPath();ctx.moveTo(mx(T_VERDICT),YTOP-10);ctx.lineTo(mx(T_VERDICT),YBOT);ctx.stroke();ctx.setLineDash([]);
      ctx.fillStyle='#0B3D24';ctx.font='700 11px ui-monospace,Consolas,monospace';
      ctx.textAlign='right';ctx.fillText('T=415ms cycle-end ruling',mx(T_VERDICT)-8,YBOT-16);ctx.textAlign='left';
    }

    // ===== 右侧 C2 内部 =====
    var RX=706,RW=278;
    // 锚定（框 y=58 h=126；标题 y+17=75；内容从 y+40 起）
    var anchActive=ms>=T_POWER&&ms<T_ANCHOR;
    box(RX,58,RW,126,'C2 / baseline anchoring',anchActive||anchored);
    ctx.fillStyle='#1B1A17';ctx.font='11px sans-serif';
    if(ms<T_POWER){ctx.fillStyle='#6B665C';ctx.fillText('awaiting contact...',RX+12,100);}
    else if(ms<T_ANCHOR){
      ctx.fillText('within [4.75, 5.25] · reading 4.95V',RX+12,100);
      var p=Math.min(1,(ms-T_POWER)/(T_ANCHOR-T_POWER));
      ctx.fillStyle='#D7D1C1';ctx.fillRect(RX+12,114,RW-24,7);
      ctx.fillStyle='#B5342A';ctx.fillRect(RX+12,114,(RW-24)*p,7);
      ctx.fillStyle='#6B665C';ctx.font='10px ui-monospace,Consolas,monospace';
      ctx.fillText('held steady '+Math.round(ms-T_POWER)+' / 100 ms',RX+12,146);
    }else{
      ctx.fillText('steady 4.95V',RX+12,100);
      ctx.fillStyle='#0B3D24';ctx.font='700 11px sans-serif';
      ctx.fillText('locked [4.90, 5.00] · anchored',RX+12,126);
      ctx.fillStyle='#6B665C';ctx.font='10px ui-monospace,Consolas,monospace';
      ctx.fillText('baseline set · watching detachment',RX+12,152);
    }

    // 双轨计时（框 y=192 h=152；标题 209；圆环中心 268；副标 314；状态 334）
    var inSilent=silentStart(ms)>=0;
    box(RX,192,RW,152,'C2 / dual-timer boundary',inSilent||ms>=T_VERDICT);
    ring(RX+72,268,32,Math.min(1,hwElapsed(ms)/T_HW),
         String(Math.round(hwElapsed(ms))),'#B5342A','HW timeout 100ms');
    ring(RX+206,268,32,Math.min(1,logicElapsed(ms)/T_LOGIC),
         String(Math.round(logicElapsed(ms))),'#405F70','logic confirm 110ms');
    ctx.fillStyle='#6B665C';ctx.font='10px sans-serif';ctx.textAlign='center';
    if(ms<T0)ctx.fillText('no silence yet · timers idle',RX+RW/2,334);
    else if(isResetWindow(ms)){ctx.fillStyle='#B5342A';ctx.fillText('silence broken -> both timers reset',RX+RW/2,334);}
    else if(ms>=T_HW_EVT&&ms<T_VERDICT){ctx.fillStyle='#405F70';ctx.fillText('HW timeout caught · awaiting logic',RX+RW/2,334);}
    else if(ms>=T_VERDICT){ctx.fillStyle='#0B3D24';ctx.fillText('cycle-end boundary fixed',RX+RW/2,334);}
    else ctx.fillText('silence continues · timers running',RX+RW/2,334);
    ctx.textAlign='left';

    // Count（框 y=352 h=60；标题 369；内容 398）
    var c=countAt(ms);
    box(RX,352,RW,60,'C2 / valid discrete-event count',c>0);
    ctx.fillStyle=c>0?'#B5342A':'#B9B3A4';ctx.font='800 26px ui-monospace,Consolas,monospace';
    ctx.fillText(String(c),RX+14,398);
    ctx.fillStyle='#6B665C';ctx.font='10px sans-serif';
    ctx.fillText('only threshold-verified events count',RX+52,394);

    // 映射库（框 y=420 h=74；标题 437；三行 460/476/492）
    var hit=ms>=T_DECODE&&c===3;
    box(RX,420,RW,74,'C2 / mapping library -> decode',hit);
    var rows=[['1','1st unique message (record)'],['2','2nd unique message (recognize)'],['3','identity info -> controlled action']];
    for(var r=0;r<3;r++){
      var y=460+r*16,isHit=(r+1===c&&ms>=T_DECODE);
      ctx.fillStyle=isHit?'#0B3D24':'#6B665C';ctx.font=(isHit?'700 ':'')+'10px sans-serif';
      ctx.fillText(rows[r][0]+' -> '+rows[r][1],RX+14,y);
      if(isHit){ctx.fillStyle='#0B3D24';ctx.fillRect(RX+RW-30,y-9,18,2);}
    }

    // 执行（框 y=502 h=54；标题 519；内容 540/554）
    var done=ms>=T_EXEC;
    box(RX,500,RW,58,'controlled execution',done);
    if(done){
      ctx.fillStyle='#0B3D24';ctx.font='700 12px sans-serif';
      ctx.fillText('decoded -> execute controlled action',RX+12,537);
      ctx.fillStyle='#6B665C';ctx.font='10px sans-serif';
      ctx.fillText('(action from mapping-library entry)',RX+12,551);
    }else{
      ctx.fillStyle='#B9B3A4';ctx.font='11px sans-serif';
      ctx.fillText('awaiting decode...',RX+12,542);
    }

    // ===== 底部：周期归属带 —— 把"1/2/3 为何同一周期"画出来 =====
    ctx.fillStyle='#1B1A17';ctx.font='700 11px sans-serif';
    ctx.fillText('cycle band · lost -> start timer · back -> reset',X0,570);

    // 计时锯齿：静默期计时值增长，重现瞬间归零
    var TB_Y=578,TB_H=16;
    ctx.fillStyle='rgba(27,26,23,.035)';ctx.fillRect(X0,TB_Y,X1-X0,TB_H);
    for(var x=X0;x<=X1;x++){
      var m=((x-X0)/(X1-X0))*TOTAL;
      var past=m<=ms, inSil=silentStart(m)>=0;
      var val=inSil?hwElapsed(m):0;
      var h=Math.max(1,(val/T_HW)*(TB_H-2));
      if(past){
        ctx.fillStyle = m>=T_SIL_START ? 'rgba(11,61,36,.85)' : 'rgba(181,52,42,.8)';
        ctx.fillRect(x,TB_Y+TB_H-h,1.6,h);
      }else{
        ctx.fillStyle='rgba(107,102,92,.13)';ctx.fillRect(x,TB_Y+TB_H-2,1.6,2);
      }
    }
    // 重现点 = 事件 1/2/3，计时被立刻清零
    for(var i=0;i<P.length;i++){
      if(ms>=P[i].on){
        var rx=mx(P[i].on);
        ctx.strokeStyle='#0B3D24';ctx.lineWidth=1;
        ctx.beginPath();ctx.moveTo(rx,TB_Y-3);ctx.lineTo(rx,TB_Y+TB_H+3);ctx.stroke();
        ctx.fillStyle='#0B3D24';ctx.font='700 10px ui-monospace,Consolas,monospace';
        ctx.fillText('Event '+(i+1)+' reset',rx-16,607);
      }
    }
    // 连续周期大括号：边界始终未闭合
    if(ms>=T0){
      var bx0=mx(T0),bx1=mx(Math.min(ms,T_VERDICT));
      ctx.strokeStyle='#B5342A';ctx.lineWidth=1.5;
      ctx.beginPath();ctx.moveTo(bx0,612);ctx.lineTo(bx0,620);ctx.lineTo(bx1,620);ctx.lineTo(bx1,612);ctx.stroke();
      ctx.fillStyle='#B5342A';ctx.font='700 10px sans-serif';
      ctx.fillText('one continuous cycle · boundary never closed',bx0+8,632);
    }
    ctx.fillStyle='#1B1A17';ctx.font='600 10px sans-serif';
    ctx.fillText('interim silence reset -> 1/2/3 in one cycle -> Count=3',X0,649);

    // 右侧对照卡
    var CX=706,CW=278;
    ctx.fillStyle='rgba(11,61,36,.06)';ctx.fillRect(CX,566,CW,42);
    ctx.strokeStyle='rgba(11,61,36,.4)';ctx.lineWidth=1;ctx.strokeRect(CX+.5,566.5,CW-1,41);
    ctx.fillStyle='#0B3D24';ctx.font='700 10px sans-serif';ctx.fillText('✓ with resets (this case)',CX+10,582);
    ctx.font='10px sans-serif';ctx.fillText('1/2/3 -> one cycle -> Count=3',CX+10,599);
    ctx.fillStyle='rgba(181,52,42,.05)';ctx.fillRect(CX,612,CW,42);
    ctx.strokeStyle='rgba(181,52,42,.35)';ctx.strokeRect(CX+.5,612.5,CW-1,41);
    ctx.fillStyle='#B5342A';ctx.font='700 10px sans-serif';ctx.fillText('✗ without resets (control)',CX+10,628);
    ctx.font='10px sans-serif';ctx.fillText('3 separate cycles -> Count=1,1,1',CX+10,645);

  }

  // ===== 交互 =====
  var elPlay=document.getElementById('play'),elReplay=document.getElementById('replay'),
      elSpeed=document.getElementById('speed'),elBranch=document.getElementById('branch'),
      elProg=document.getElementById('prog'),elScene=document.getElementById('sceneId'),
      elTime=document.getElementById('hTime'),elVolt=document.getElementById('hVolt'),
      elCycle=document.getElementById('hCycle'),elCount=document.getElementById('hCount');
  elPlay.onclick=function(){playing=!playing;elPlay.textContent=playing?'⏸ Pause':'▶ Play';elPlay.className=playing?'on':'';};
  elReplay.onclick=function(){t=0;playing=true;elPlay.textContent='⏸ Pause';elPlay.className='on';};
  var speeds=[1,0.5,2],si=0;
  elSpeed.onclick=function(){si=(si+1)%3;speed=speeds[si];elSpeed.textContent='Speed x'+speed;};
  document.querySelectorAll('button[data-t]').forEach(function(b){
    b.onclick=function(){t=Math.max(0,Math.min(DUR-0.01,parseFloat(b.dataset.t)));playing=false;elPlay.textContent='▶ Play';elPlay.className='';};
  });
  elBranch.onclick=function(){
    t=(P[1].on-8)/MS_PER_SEC;playing=false;elPlay.textContent='▶ Play';elPlay.className='';
    elBranch.classList.toggle('on');
  };

  function frame(now){
    if(!last)last=now;
    var dt=Math.min(0.05,(now-last)/1000);last=now;
    if(playing){t+=dt*speed;if(t>=DUR){t=DUR;playing=false;elPlay.textContent='▶ Play';elPlay.className='';}}
    var ms=Math.min(TOTAL,t*MS_PER_SEC);
    draw(ms);
    var st=stageOf(ms);
    elScene.textContent=st[0];elProg.style.width=(t/DUR*100)+'%';
    elTime.textContent=Math.round(ms)+' ms';
    elVolt.textContent=voltageAt(ms).toFixed(2)+' V';
    elCycle.textContent=ms<T0?'not started':ms<T_VERDICT?'cycle open':'cycle closed';
    var c=countAt(ms);elCount.textContent=String(c)+(ms>=T_DECODE?' -> 3 hit':'');
    elCount.className='v'+(ms>=T_DECODE?' green':(c>0?' red':''));
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
