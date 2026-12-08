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
  var T_SIL_START=305;   // 最后一次脱离，进入最终silent
  var T_HW_EVT=T_SIL_START+T_HW;      // 405 硬件停工事件
  var T_VERDICT=T_SIL_START+T_LOGIC;  // 415 逻辑最ruling决
  var T_HW_RESET=T_HW_EVT+T_RESET_DELAY; // 430 硬件复位
  var T_DECODE=435, T_EXEC=450, TOTAL=470;

  var DUR=14.2;                 // 动画总长（秒）
  var MS_PER_SEC=TOTAL/DUR;
  var t=0,playing=true,speed=1,last=0;

  var qs=new URLSearchParams(location.search);
  if(qs.has('t')){t=Math.max(0,Math.min(DUR-0.01,parseFloat(qs.get('t'))||0));playing=false;}
  if(qs.has('pause'))playing=false;
  if(qs.has('speed'))speed=parseFloat(qs.get('speed'))||1;

  var MODE='wide',DW=1000,DH=660;
  /* 横屏嵌入时按钮栏必须收成一行：英文标签比中文长一倍（"0 / Contact"、"Detail:
     reset to zero"），一整行放不下就会顶成两行，多出的 31px 把 HUD 挤出屏幕。
     横屏嵌入只留序号（阶段名画布顶栏已经写了），全尺寸页仍保留完整标签。 */
  var __stepLabels=null;
  function compactSteps(){
    var bs=document.querySelectorAll('button[data-t]');
    if(!__stepLabels){__stepLabels=[];for(var i=0;i<bs.length;i++)__stepLabels.push(bs[i].textContent);}
    var compact=(MODE==='landscape'&&document.body.classList.contains('embed'));
    for(var j=0;j<bs.length;j++)bs[j].textContent=compact?String(j):__stepLabels[j];
  }
  function fit(){
    var cssW=cv.clientWidth||W;
    /* 方向判定必须读「真正承载页面的视口」：首页把 demo 嵌在 iframe 里，
       iframe 的高由内容决定，用自身 innerHeight 会把竖屏手机判成横屏。 */
    var dirWin=window;
    try{ if(window.parent&&window.parent!==window&&window.parent.innerWidth>0&&window.parent.innerHeight>0) dirWin=window.parent; }catch(e){}
    var dirPortrait = dirWin.innerHeight >= dirWin.innerWidth;
    var portrait = cssW<900 && dirPortrait;
    MODE = cssW>=900 ? 'wide' : (portrait?'portrait':'landscape');
    if(MODE==='portrait'){DW=390;DH=560;}
    else if(MODE==='landscape'){DW=844;DH=290;}
    else {DW=1000;DH=660;}
    // 平板竖：限宽 560 居中，字号放大且整页仍一屏
    if(MODE==='portrait' && cssW>560){
      cv.style.width='560px';cv.style.marginLeft='auto';cv.style.marginRight='auto';cssW=560;
    }else{
      cv.style.width='';cv.style.marginLeft='';cv.style.marginRight='';
    }
    var cssH=cssW*DH/DW;
    var dpr=Math.min(window.devicePixelRatio||1, MODE==='wide'?2:3);
    cv.width=Math.round(cssW*dpr);
    cv.height=Math.round(cssH*dpr);
    cv.style.height=cssH+'px';
    ctx.setTransform(dpr*cssW/DW,0,0,dpr*cssW/DW,0,0);
    document.body.setAttribute('data-mode',MODE);
    compactSteps();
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
  /* 首次 fit() 可能发生在父页布局未就绪时（parent.innerHeight 还是 0），
     会被误判成横屏、把高度报小（实测首页嵌入只报 251，真实 702）。
     布局落定后补算几次；body 尺寸若有变化再补报，父页据此校正 iframe 高度。 */
  [0,60,200,600,1500].forEach(function(d){setTimeout(function(){fit();reportHeight();},d);});
  if(window.ResizeObserver){try{new ResizeObserver(function(){reportHeight();}).observe(document.body);}catch(e){}}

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
  // 当前是否处于某段silent；返回起点（用于双轨计时）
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

    // ===== 底部：cycle band —— 把"1/2/3 为何one cycle"画出来 =====
    ctx.fillStyle='#1B1A17';ctx.font='700 11px sans-serif';
    ctx.fillText('cycle band · lost -> start timer · back -> reset',X0,570);

    // 计时锯齿：silent期计时值增长，重现瞬间归零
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

  /* ================= 手机竖版 390×560 / 手机横版 844×290 =================
   * 和桌面版共用同一条时间线（voltageAt / countAt / silentStart / hwElapsed / logicElapsed），
   * 只是坐标系按设备重排：字号是屏幕真实像素，不参与任何整体缩放。 */
  var MK={paper:'#F8F6F0',ink:'#1B1A17',mute:'#6B665C',red:'#B5342A',green:'#0B3D24',blue:'#405F70'};
  function iTxt(t,x,y,size,weight,color,align,font){
    ctx.font=weight+' '+size+'px '+(font||'ui-monospace,SFMono-Regular,Consolas,monospace');
    ctx.fillStyle=color; ctx.textAlign=align||'left';
    ctx.fillText(t,x,y); ctx.textAlign='left';
  }
  function iGrid(w,h,step){
    ctx.fillStyle=MK.paper; ctx.fillRect(0,0,w,h);
    ctx.strokeStyle='rgba(120,112,96,.10)'; ctx.lineWidth=1;
    for(var x=0;x<=w;x+=step){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke();}
    for(var y=0;y<=h;y+=step){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();}
  }
  function ivText(ms){
    if(ms<T_VERDICT)return 'awaiting ruling';
    if(ms<T_DECODE)return 'Count=3 · one cycle';
    if(ms<T_EXEC)return 'lookup -> mapping hit';
    return 'controlled exec · DONE';
  }
  // cycle band（竖/横共用）
  function cycleBand(x,y,w,h,ms){
    var segs=[[0,110,'idle'],[110,125,'silent'],[125,305,'1/2/3'],[305,415,'ruling']];
    var cols=['rgba(120,112,96,.10)','rgba(181,52,42,.45)','rgba(181,52,42,.14)','rgba(11,61,36,.22)'];
    ctx.font='600 9.5px ui-monospace,SFMono-Regular,Consolas,monospace';
    for(var i=0;i<segs.length;i++){
      var sx=x+w*(segs[i][0]/470), sw=w*((segs[i][1]-segs[i][0])/470);
      ctx.fillStyle=cols[i]; ctx.fillRect(sx,y,sw,h);
      /* 15ms 的silent段只有 7–11px 宽，标签一律放不下：宁可不标，也不让字压字 */
      if(ctx.measureText(segs[i][2]).width+6>sw) continue;
      iTxt(segs[i][2],sx+sw/2,y+h+12,9.5,600,MK.mute,'center');
    }
    var px=x+w*(Math.min(ms,TOTAL)/470);
    ctx.strokeStyle=MK.ink; ctx.lineWidth=1.5;
    ctx.beginPath();ctx.moveTo(px,y-3);ctx.lineTo(px,y+h+3);ctx.stroke();
  }
  // 电压曲线（含区间带、事件编号），竖/横共用
  function voltChart(x0,x1,yTop,yBot,ms,labelSize){
    function yv(v){return yBot-(v/5.5)*(yBot-yTop);}
    function xm(m){return x0+(m/TOTAL)*(x1-x0);}
    ctx.fillStyle='rgba(11,61,36,.07)'; ctx.fillRect(x0,yv(5.25),x1-x0,yv(4.75)-yv(5.25));
    ctx.strokeStyle='rgba(11,61,36,.35)'; ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(x0,yv(5.25));ctx.lineTo(x1,yv(5.25));ctx.stroke();
    ctx.beginPath();ctx.moveTo(x0,yv(4.75));ctx.lineTo(x1,yv(4.75));ctx.stroke();
    iTxt('valid 4.75 - 5.25V',x1-2,yv(5.25)-6,labelSize,600,MK.green,'right');
    ctx.strokeStyle='rgba(120,112,96,.45)'; ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(x0,yBot);ctx.lineTo(x1,yBot);ctx.stroke();
    ctx.strokeStyle=MK.red; ctx.lineWidth=2; ctx.beginPath();
    for(var px=Math.round(x0);px<=x1;px++){
      var m=(px-x0)/(x1-x0)*TOTAL, y=yv(voltageAt(m));
      if(px===Math.round(x0))ctx.moveTo(px,y); else ctx.lineTo(px,y);
    }
    ctx.stroke();
    if(ms>0&&ms<TOTAL){
      var hx=xm(ms),hy=yv(voltageAt(ms));
      ctx.strokeStyle='rgba(181,52,42,.25)'; ctx.setLineDash([3,4]);
      ctx.beginPath();ctx.moveTo(hx,yTop-2);ctx.lineTo(hx,yBot);ctx.stroke();ctx.setLineDash([]);
      ctx.fillStyle=MK.red; ctx.beginPath();ctx.arc(hx,hy,4,0,6.29); ctx.fill();
    }
    for(var i=0;i<P.length;i++){
      var ex=xm(P[i].on);
      ctx.strokeStyle='rgba(181,52,42,.28)'; ctx.lineWidth=1; ctx.setLineDash([3,3]);
      ctx.beginPath();ctx.moveTo(ex,yv(5));ctx.lineTo(ex,yBot);ctx.stroke();ctx.setLineDash([]);
      ctx.fillStyle=MK.red; ctx.beginPath();ctx.arc(ex,yv(5),3,0,6.29); ctx.fill();
    }
    return {yv:yv,xm:xm};
  }
  function silentState(ms){
    var sst=silentStart(ms),stTxt,stCol=MK.mute;
    if(sst<0){stTxt='no silence yet · timers idle';}
    else if(isResetWindow(ms)){stTxt='signal back -> both timers reset';stCol=MK.red;}
    else if(ms>=T_HW_EVT&&ms<T_VERDICT){stTxt='HW timeout caught · awaiting logic';stCol=MK.blue;}
    else if(ms>=T_VERDICT){stTxt='cycle-end boundary fixed';stCol=MK.green;}
    else stTxt='silence continues · timers running';
    return {sst:sst,txt:stTxt,col:stCol};
  }

  function drawPortrait(ms){
    iGrid(390,560,26);
    iTxt('VOLTAGE',16,19,10.5,600,MK.mute);
    iTxt(stageOf(ms)[0],374,19,10,700,MK.red,'right');

    var ch=voltChart(32,374,48,186,ms,9.5);
    iTxt('5V',14,ch.yv(5)+4,9.5,600,MK.mute);
    iTxt('0V',14,190,9.5,600,MK.mute);
    for(var i=0;i<P.length;i++){iTxt(String(i+1),ch.xm(P[i].on),200,9.5,700,MK.red,'center');}
    iTxt('0',32,200,9.5,600,MK.mute,'center');
    iTxt(TOTAL+' ms',374,200,9.5,600,MK.mute,'right');

    ctx.strokeStyle='rgba(120,112,96,.18)'; ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(16,212);ctx.lineTo(374,212);ctx.stroke();

    iTxt('HW timer · limit 100ms',16,230,10.5,600,MK.mute);
    iTxt(Math.round(hwElapsed(ms))+' ms',374,230,11,700,MK.blue,'right');
    ctx.fillStyle='#E2DDD0'; ctx.fillRect(16,238,358,8);
    ctx.fillStyle=MK.blue; ctx.fillRect(16,238,358*(hwElapsed(ms)/T_HW),8);

    iTxt('LOGIC timer · limit 110ms',16,264,10.5,600,MK.mute);
    iTxt(Math.round(logicElapsed(ms))+' ms',374,264,11,700,MK.red,'right');
    ctx.fillStyle='#E2DDD0'; ctx.fillRect(16,272,358,8);
    ctx.fillStyle=MK.red; ctx.fillRect(16,272,358*(logicElapsed(ms)/T_LOGIC),8);

    ctx.strokeStyle='rgba(120,112,96,.18)'; ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(16,292);ctx.lineTo(374,292);ctx.stroke();

    var c=countAt(ms), ss=silentState(ms);
    iTxt('COUNT',16,310,10.5,600,MK.mute);
    var cFont='"PingFang SC","Microsoft YaHei",sans-serif';
    iTxt(String(c),16,362,46,800,c>=3?MK.green:MK.ink,'left',cFont);
    ctx.font='800 46px '+cFont;
    iTxt('/ 3',18+ctx.measureText(String(c)).width,362,13,600,MK.mute);
    iTxt('silence '+(ss.sst<0?0:Math.round(ms-ss.sst))+' ms',374,316,11,700,MK.mute,'right');
    iTxt(c>=3?'3 detachments in one cycle':'each detachment resets',374,336,10,600,MK.mute,'right');
    iTxt(ss.txt,16,382,10.5,700,ss.col);

    ctx.strokeStyle='rgba(120,112,96,.18)'; ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(16,396);ctx.lineTo(374,396);ctx.stroke();

    iTxt('VERDICT',16,414,10.5,600,MK.mute);
    var done=ms>=T_EXEC;
    iTxt(ivText(ms),16,442,17,800,done?MK.green:(c>=3?MK.ink:MK.mute));

    var v=voltageAt(ms);
    iTxt('voltage '+(v>0?v.toFixed(2):'0.00')+' V',16,466,10.5,600,(v>=4.75&&v<=5.25)?MK.green:MK.red);
    iTxt(isResetWindow(ms)?'dev reset':(ss.sst>=0?'dev silent':'dev —'),150,466,10.5,600,MK.mute);
    iTxt(done?'net local':'net —',272,466,10.5,600,done?MK.green:MK.mute);

    iTxt('cycle band',16,492,10,600,MK.mute);
    cycleBand(16,504,358,7,ms);
  }

  function drawLandscape(ms){
    iGrid(844,290,26);
    iTxt('VOLTAGE',16,14,10,600,MK.mute);
    iTxt(stageOf(ms)[0],150,14,10,700,MK.red);
    iTxt(Math.round(ms)+' ms',828,14,10,700,MK.red,'right');

    // 左区：电压曲线
    var ch=voltChart(46,584,30,176,ms,9);
    iTxt('5V',22,ch.yv(5)+4,9,600,MK.mute);
    iTxt('0V',22,180,9,600,MK.mute);
    for(var i=0;i<P.length;i++){iTxt(String(i+1),ch.xm(P[i].on),190,9,700,MK.red,'center');}
    iTxt('0',46,190,9,600,MK.mute,'center');
    iTxt(TOTAL+' ms',584,190,9,600,MK.mute,'right');

    // 左区：双轨计时
    iTxt('HW ≤100ms',16,210,9.5,600,MK.mute);
    iTxt(Math.round(hwElapsed(ms))+' ms',584,210,10,700,MK.blue,'right');
    ctx.fillStyle='#E2DDD0'; ctx.fillRect(16,216,568,7);
    ctx.fillStyle=MK.blue; ctx.fillRect(16,216,568*(hwElapsed(ms)/T_HW),7);

    iTxt('LOGIC ≤110ms',16,240,9.5,600,MK.mute);
    iTxt(Math.round(logicElapsed(ms))+' ms',584,240,10,700,MK.red,'right');
    ctx.fillStyle='#E2DDD0'; ctx.fillRect(16,246,568,7);
    ctx.fillStyle=MK.red; ctx.fillRect(16,246,568*(logicElapsed(ms)/T_LOGIC),7);

    var ss=silentState(ms);
    iTxt(ss.txt,16,272,10,700,ss.col);

    // 右区
    ctx.strokeStyle='rgba(120,112,96,.18)'; ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(604,24);ctx.lineTo(604,276);ctx.stroke();

    var c=countAt(ms);
    iTxt('COUNT',616,30,9.5,600,MK.mute);
    iTxt(String(c),616,80,42,800,c>=3?MK.green:MK.ink,'left','"PingFang SC","Microsoft YaHei",sans-serif');
    iTxt('/ 3',656,80,12,600,MK.mute);
    iTxt(c>=3?'one cycle':'reset',828,80,9.5,600,c>=3?MK.green:MK.mute,'right');
    iTxt('silence '+(ss.sst<0?0:Math.round(ms-ss.sst))+' ms',828,48,10,700,MK.mute,'right');

    iTxt('VERDICT',616,108,9.5,600,MK.mute);
    var done=ms>=T_EXEC;
    iTxt(ivText(ms),616,132,16,800,done?MK.green:(c>=3?MK.ink:MK.mute));

    iTxt('cycle band',616,160,9.5,600,MK.mute);
    cycleBand(616,170,212,7,ms);

    var v=voltageAt(ms);
    iTxt('voltage '+(v>0?v.toFixed(2):'0.00')+' V',616,214,10,600,(v>=4.75&&v<=5.25)?MK.green:MK.red);
    iTxt(isResetWindow(ms)?'dev reset':(ss.sst>=0?'dev silent':'dev —'),720,214,10,600,MK.mute);
    iTxt(done?'net local':'net —',616,238,10,600,done?MK.green:MK.mute);
  }

  function frame(now){
    if(!last)last=now;
    var dt=Math.min(0.05,(now-last)/1000);last=now;
    if(playing){t+=dt*speed;if(t>=DUR){t=DUR;playing=false;elPlay.textContent='▶ Play';elPlay.className='';}}
    var ms=Math.min(TOTAL,t*MS_PER_SEC);
    if(MODE==='portrait')drawPortrait(ms);
    else if(MODE==='landscape')drawLandscape(ms);
    else draw(ms);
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
