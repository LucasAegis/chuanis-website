(function(){
  'use strict';
  if(new URLSearchParams(location.search).has('embed'))document.body.classList.add('embed');
  var cv=document.getElementById('scene'),ctx=cv.getContext('2d');
  var W=1000,H=720,DPR=Math.min(window.devicePixelRatio||1,2);

  // ===== 时间轴（秒）=====
  var AUDIO_END=1.6, SLICE_END=3.2, DUAL_END=5.0, DRAFT_END=7.0,
      DEEP_END=9.5, REPLACE_END=11.5, DONE_END=12.5;
  var DUR=12.5;
  var t=0,playing=true,speed=1,last=0;

  var qs=new URLSearchParams(location.search);
  if(qs.has('t')){t=Math.max(0,Math.min(DUR-0.01,parseFloat(qs.get('t'))||0));playing=false;}
  if(qs.has('pause'))playing=false;
  if(qs.has('speed'))speed=parseFloat(qs.get('speed'))||1;

  var MODE='wide',DW=1000,DH=720;
  /* 横屏嵌入时按钮栏必须收成一行：英文标签比中文长一倍（"4 / Background
     refinement"），一整行放不下就会顶成两行，多出的 31px 把 HUD 挤出屏幕。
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
    var dirWin=window;
    try{ if(window.parent&&window.parent!==window&&window.parent.innerWidth>0&&window.parent.innerHeight>0) dirWin=window.parent; }catch(e){}
    var dirPortrait = dirWin.innerHeight >= dirWin.innerWidth;
    var portrait = cssW<900 && dirPortrait;
    MODE = cssW>=900 ? 'wide' : (portrait?'portrait':'landscape');
    if(MODE==='portrait'){DW=390;DH=560;}
    else if(MODE==='landscape'){DW=844;DH=290;}
    else {DW=1000;DH=720;}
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
    try{window.parent.postMessage({type:'chuanis-frame-height',h:h,id:'voice'},'*');}catch(e){}
  }
  // Report true content height so the parent can size the iframe precisely.
  fit();reportHeight();
  window.addEventListener('resize',function(){fit();reportHeight();});
  /* 首次 fit() 可能发生在父页布局未就绪时（parent.innerHeight 还是 0），
     会被误判成横屏、把高度报小（实测首页嵌入只报 251，真实 702）。
     布局落定后补算几次；body 尺寸若有变化再补报，父页据此校正 iframe 高度。 */
  [0,60,200,600,1500].forEach(function(d){setTimeout(function(){fit();reportHeight();},d);});
  if(window.ResizeObserver){try{new ResizeObserver(function(){reportHeight();}).observe(document.body);}catch(e){}}

  function box(x,y,w,h,title,active,accent){
    ctx.fillStyle=active?'rgba(181,52,42,.045)':'rgba(27,26,23,.018)';
    ctx.fillRect(x,y,w,h);
    var c=accent||'#B5342A';
    ctx.strokeStyle=active?c.replace(')',',.5)').replace('rgb(','rgba('):'#D7D1C1';
    if(c.charAt(0)==='#'){ctx.strokeStyle=active?'rgba(181,52,42,.5)':'#D7D1C1';}
    ctx.lineWidth=1;ctx.strokeRect(x+.5,y+.5,w-1,h-1);
    ctx.fillStyle=active?'#B5342A':'#6B665C';
    ctx.font='600 10px ui-monospace,Consolas,monospace';
    ctx.fillText(title,x+10,y+17);
  }
  function ring(cx,cy,r,p,label,color,sub){
    ctx.lineWidth=6;ctx.strokeStyle='#E2DDD0';
    ctx.beginPath();ctx.arc(cx,cy,r,0,Math.PI*2);ctx.stroke();
    if(p>0){ctx.strokeStyle=color;ctx.lineCap='round';
      ctx.beginPath();ctx.arc(cx,cy,r,-Math.PI/2,-Math.PI/2+Math.PI*2*p);ctx.stroke();ctx.lineCap='butt';}
    ctx.fillStyle='#1B1A17';ctx.textAlign='center';
    ctx.font='700 15px ui-monospace,Consolas,monospace';ctx.fillText(label,cx,cy+2);
    ctx.fillStyle='#6B665C';ctx.font='9px ui-monospace,Consolas,monospace';ctx.fillText(sub,cx,cy+r+15);
    ctx.textAlign='left';
  }
  function bar(x,y,w,h,p,color){
    ctx.fillStyle='#D7D1C1';ctx.fillRect(x,y,w,h);
    ctx.fillStyle=color;ctx.fillRect(x,y,w*Math.max(0,Math.min(1,p)),h);
  }
  function stageOf(s){
    if(s<AUDIO_END)return '00 / Audio capture';
    if(s<SLICE_END)return '01 / Dynamic slicing';
    if(s<DUAL_END)return '02 / Dual-track dispatch';
    if(s<DRAFT_END)return '03 / Draft streaming';
    if(s<DEEP_END)return '04 / Background refinement';
    if(s<REPLACE_END)return '05 / Seamless replacement';
    return '06 / DONE';
  }

  function draw(s){
    ctx.clearRect(0,0,W,H);
    ctx.strokeStyle='rgba(27,26,23,.045)';ctx.lineWidth=1;
    for(var g=40;g<W;g+=40){ctx.beginPath();ctx.moveTo(g,0);ctx.lineTo(g,H);ctx.stroke();}
    for(var g2=40;g2<H;g2+=40){ctx.beginPath();ctx.moveTo(0,g2);ctx.lineTo(W,g2);ctx.stroke();}

    // ===== 区域1：音频流与切片 y=44-150 =====
    var aAct=s<AUDIO_END||(s>=AUDIO_END&&s<SLICE_END);
    box(24,44,952,110,'① AUDIO STREAM / capture + slicing',aAct);
    var cuts=[300,560,820];
    var waveActive=s<AUDIO_END;
    ctx.strokeStyle=waveActive?'rgba(181,52,42,.8)':'rgba(27,26,23,.18)';
    ctx.lineWidth=1.6;
    ctx.beginPath();
    for(var x=44;x<968;x+=4){
      var amp=waveActive?(10+16*Math.abs(Math.sin(x*0.06)+Math.sin(x*0.017)*0.7)):6;
      var y=98-Math.sin(x*0.11)*amp*0.5;
      if(x===44)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    }
    ctx.stroke();
    // 切点
    var cutLabels=['pause cut','pause cut','hard cut 8-10s'];
    for(var i=0;i<cuts.length;i++){
      var shown=s>=SLICE_END||(s>=AUDIO_END&&s<SLICE_END&&(i+1)*1.0<=s-AUDIO_END+0.6);
      ctx.strokeStyle=shown?'rgba(181,52,42,.55)':'rgba(181,52,42,.18)';
      ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(cuts[i],66);ctx.lineTo(cuts[i],132);ctx.stroke();ctx.setLineDash([]);
      if(shown){ctx.fillStyle='#B5342A';ctx.font='600 10px ui-monospace,Consolas,monospace';
        ctx.fillText(cutLabels[i],cuts[i]-24,60);}
    }
    ctx.fillStyle='#6B665C';ctx.font='10px ui-monospace,Consolas,monospace';
    ctx.fillText('pause 500-800ms -> cut',44,142);
    ctx.fillText('speech > 8-10s -> forced hard cut',330,142);
    ctx.fillText('slices freed after use',700,142);

    // ===== 区域2：异步双轨 y=160-330 =====
    var fastAct=s>=DUAL_END&&s<DEEP_END;
    box(24,160,460,170,'② FAST TRACK / CPU · small model · streaming draft',fastAct);
    var fp=s<DUAL_END?0:(s<DRAFT_END?(s-DUAL_END)/(DRAFT_END-DUAL_END):1);
    ring(96,246,38,fp,'CPU','#0B3D24','low latency');
    ctx.fillStyle='#1B1A17';ctx.font='600 12px sans-serif';
    ctx.fillText('small-model streaming decode',150,222);
    ctx.fillStyle='#6B665C';ctx.font='11px sans-serif';
    ctx.fillText('draft first, instant display',150,246);
    if(s>=DUAL_END){
      ctx.fillStyle='#B5342A';ctx.font='700 12px sans-serif';
      ctx.fillText('Draft: Set the break pressure to 3 bar',150,278);
      ctx.fillStyle='#6B665C';ctx.font='10px ui-monospace,Consolas,monospace';
      ctx.fillText('"same sound - wrong word',150,300);
    }else{
      ctx.fillStyle='#6B665C';ctx.font='11px sans-serif';ctx.fillText('waiting for slices...',150,278);
    }

    var deepAct=s>=DEEP_END&&s<REPLACE_END;
    box(504,160,472,170,'③ DEEP TRACK / NPU · deep model · refinement',deepAct);
    var dp=s<DUAL_END?0:(s<DEEP_END?(s-DUAL_END)/(DEEP_END-DUAL_END):(s<REPLACE_END?(s-DEEP_END)/(REPLACE_END-DEEP_END):1));
    ring(576,246,38,dp,'NPU','#405F70','high latency');
    ctx.fillStyle='#1B1A17';ctx.font='600 12px sans-serif';
    ctx.fillText('deep semantic refinement',630,222);
    ctx.fillStyle='#6B665C';ctx.font='11px sans-serif';
    ctx.fillText('lexicon mapping + boundary dedup',630,246);
    if(s>=DEEP_END){
      ctx.fillStyle='#0B3D24';ctx.font='700 12px sans-serif';
      ctx.fillText('Final: Set the brake pressure to 3 bar',630,278);
      ctx.fillStyle='#405F70';ctx.font='10px ui-monospace,Consolas,monospace';
      ctx.fillText('lexicon: break -> brake',630,300);
    }else if(s>=DUAL_END){
      ctx.fillStyle='#6B665C';ctx.font='11px sans-serif';ctx.fillText('background inference...',630,278);
    }else{
      ctx.fillStyle='#6B665C';ctx.font='11px sans-serif';ctx.fillText('waiting for slices...',630,278);
    }

    // ===== 区域3：显示区域 y=342-560 =====
    // 显示区起画点对齐 stageOf 的 DUAL_END（与"Draft上屏"阶段起点一致）
    var dispAct=s>=DUAL_END;
    box(24,342,952,218,'④ DISPLAY / draft streaming -> in-place correction',dispAct);
    // 屏幕
    ctx.fillStyle='rgba(255,255,255,.5)';ctx.fillRect(60,378,880,126);
    ctx.strokeStyle='#D7D1C1';ctx.lineWidth=1;ctx.strokeRect(60.5,378.5,879,125);
    // 状态徽章
    if(s>=DUAL_END){
      var badge=s<DEEP_END?'DRAFTING':(s<REPLACE_END?'REFINING':'DONE');
      var bcol=s<DEEP_END?'#B5342A':(s<REPLACE_END?'#405F70':'#0B3D24');
      ctx.fillStyle=bcol;ctx.font='700 10px ui-monospace,Consolas,monospace';
      ctx.fillText(badge,900,400);
    }
    var draft=['Set','the','break','pressure','to','3','bar'];
    var fin=['Set','the','brake','pressure','to','3','bar'];
    var DIFF=2,x0=90,gap=16,y=452;
    ctx.font='700 22px sans-serif';
    var xs=[],acc=x0;
    for(var q=0;q<draft.length;q++){
      xs.push(acc);
      acc+=Math.max(ctx.measureText(draft[q]).width,ctx.measureText(fin[q]).width)+gap;
    }
    if(s>=DUAL_END){
      var shown=0;
      if(s<DUAL_END+1.6) shown=Math.min(draft.length,Math.floor((s-DUAL_END)/1.6*draft.length)+1);
      else shown=draft.length;
      var rp=s<DEEP_END?0:(s<REPLACE_END?(s-DEEP_END)/(REPLACE_END-DEEP_END):1);
      ctx.font='700 22px sans-serif';
      for(var k=0;k<shown;k++){
        var cx=xs[k];
        if(k===DIFF){
          var r=Math.round(181+(11-181)*rp),gg=Math.round(52+(61-52)*rp),b=Math.round(42+(36-42)*rp);
          var tw=Math.max(ctx.measureText(draft[k]).width,ctx.measureText(fin[k]).width);
          ctx.fillStyle='rgba('+r+','+gg+','+b+',.14)';ctx.fillRect(cx-7,y-32,tw+14,46);
          ctx.fillStyle='rgb('+r+','+gg+','+b+')';
          ctx.fillText(rp>=0.5?fin[k]:draft[k],cx,y);
        }else{
          ctx.fillStyle='#1B1A17';ctx.fillText(draft[k],cx,y);
        }
      }
      // 锚点标注
      if(s>=DEEP_END){
        var ax=x0+DIFF*step+12;
        ctx.strokeStyle='rgba(181,52,42,.6)';ctx.setLineDash([3,3]);
        ctx.beginPath();ctx.moveTo(ax,y-36);ctx.lineTo(ax,y-64);ctx.stroke();ctx.setLineDash([]);
        ctx.fillStyle='#B5342A';ctx.font='600 10px ui-monospace,Consolas,monospace';
        ctx.fillText('timestamp + screen-coordinate anchor',ax-58,y-70);
      }
    }else{
      ctx.fillStyle='#6B665C';ctx.font='13px sans-serif';ctx.fillText('waiting for draft...',x0,y);
    }
    ctx.fillStyle='#6B665C';ctx.font='11px sans-serif';
    ctx.fillText('in-place: replace only the wrong word, keep everything else',60,522);
    ctx.fillStyle='#405F70';ctx.font='10px ui-monospace,Consolas,monospace';
    ctx.fillText('DONE after replacement, no perceived wait',60,544);

    // ===== 区域4：算力仪表盘 + 断网 y=572-700 =====
    box(24,572,460,128,'⑤ COMPUTE / dashboard',s>=DUAL_END&&s<DONE_END);
    var q=s<DUAL_END?0:(s<DEEP_END?3:(s<REPLACE_END?2:1));
    ctx.fillStyle='#1B1A17';ctx.font='600 12px sans-serif';
    ctx.fillText('pending slices: '+q,44,616);
    ctx.fillStyle='#6B665C';ctx.font='11px sans-serif';
    if(s<DONE_END){ctx.fillText('background refining -> show progress',44,642);}
    else{ctx.fillStyle='#0B3D24';ctx.fillText('all done, backlog cleared',44,642);}
    var cp=s<DUAL_END?0:(s<DONE_END?(s-DUAL_END)/(DONE_END-DUAL_END):1);
    bar(44,662,420,10,cp,'#0B3D24');
    ctx.fillStyle='#6B665C';ctx.font='9px ui-monospace,Consolas,monospace';
    ctx.fillText('backlog -> progress -> DONE',44,690);

    box(504,572,472,128,'⑥ NETWORK / fully offline · air-gapped',true);
    // 打叉的网络图标
    ctx.strokeStyle='#B5342A';ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(548,626,16,0,Math.PI*2);ctx.stroke();
    ctx.beginPath();ctx.moveTo(537,615);ctx.lineTo(559,637);ctx.moveTo(559,615);ctx.lineTo(537,637);ctx.stroke();
    ctx.fillStyle='#B5342A';ctx.font='700 12px ui-monospace,Consolas,monospace';
    ctx.fillText('NETWORK PORT: CLOSED',580,620);
    ctx.fillStyle='#6B665C';ctx.font='11px sans-serif';
    ctx.fillText('no WiFi · no Bluetooth · no cloud upload',580,644);
    ctx.fillText('audio and text never leave the device',580,666);
    if(s>=DONE_END){
      ctx.fillStyle='#0B3D24';ctx.font='700 26px ui-monospace,Consolas,monospace';
      ctx.fillText('DONE',900,660);
    }
  }

  var elPlay=document.getElementById('play'),elReplay=document.getElementById('replay'),
      elSpeed=document.getElementById('speed'),elProg=document.getElementById('prog'),
      elScene=document.getElementById('sceneId'),elTime=document.getElementById('hTime'),
      elNet=document.getElementById('hNet'),elTrack=document.getElementById('hTrack'),
      elScreen=document.getElementById('hScreen');
  elPlay.onclick=function(){playing=!playing;elPlay.textContent=playing?'⏸ Pause':'▶ Play';elPlay.className=playing?'on':'';};
  elReplay.onclick=function(){t=0;playing=true;elPlay.textContent='⏸ Pause';elPlay.className='on';};
  var speeds=[1,0.5,2],si=0;
  elSpeed.onclick=function(){si=(si+1)%3;speed=speeds[si];elSpeed.textContent='Speed x'+speed;};
  document.querySelectorAll('button[data-t]').forEach(function(b){
    b.onclick=function(){t=Math.max(0,Math.min(DUR-0.01,parseFloat(b.dataset.t)));playing=false;elPlay.textContent='▶ Play';elPlay.className='';};
  });

  /* ================= 手机竖版 390×560 / 手机横版 844×290 =================
   * 与桌面版同一条时间轴（AUDIO_END / SLICE_END / DUAL_END / DRAFT_END / DEEP_END / REPLACE_END），
   * 坐标系按设备重排，字号即屏幕真实像素。横版把Draft/Final左右并排，一眼对照。 */
  var MK={paper:'#F8F6F0',ink:'#1B1A17',mute:'#6B665C',red:'#B5342A',green:'#0B3D24',blue:'#405F70'};
  var CNF='"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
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
  function iLine(str,x,y,size,color,hl,hlColor){
    ctx.font='700 '+size+'px '+CNF;
    var cx=x;
    for(var i=0;i<str.length;i++){
      var ch=str[i];
      ctx.fillStyle=(hl===i)?hlColor:color;
      ctx.fillText(ch,cx,y);
      var w=ctx.measureText(ch).width;
      if(hl===i){ctx.fillStyle=hlColor; ctx.fillRect(cx,y+3,Math.max(w-1,4),2);}
      cx+=w;
    }
    return cx;
  }
  function iWave(x,y,w,h,s){
    ctx.fillStyle='rgba(27,26,23,.03)'; ctx.fillRect(x,y,w,h);
    ctx.strokeStyle='rgba(120,112,96,.35)'; ctx.lineWidth=1; ctx.strokeRect(x+.5,y+.5,w-1,h-1);
    var audible=Math.min(1,s/AUDIO_END);
    for(var b=0;b<w-8;b+=4){
      var env=Math.abs(Math.sin(b*0.21))*0.7+0.3;
      var amp=env*(h-14)*0.5*audible;
      if(amp<0.6)amp=0.6;
      var on=(b/w)<Math.min(1,s/DUR*1.6);
      ctx.fillStyle=on?MK.red:'rgba(181,52,42,.15)';
      ctx.fillRect(x+4+b,y+h/2-amp,2.4,amp*2);
    }
    var cuts=[0.22,0.52,0.78];
    for(var c2=0;c2<cuts.length;c2++){
      if(s<SLICE_END*0.4+c2*0.5)continue;
      var cx=x+w*cuts[c2];
      ctx.strokeStyle=MK.blue; ctx.lineWidth=1.6;
      ctx.beginPath();ctx.moveTo(cx,y);ctx.lineTo(cx,y+h);ctx.stroke();
    }
  }
  var W_DRAFT=['Set','the','break','pressure','to','3','bar'];
  var W_FINAL=['Set','the','brake','pressure','to','3','bar'];
  var W_ERR=2;
  /* English streams word by word: CJK is monospaced, Latin is not, so every
     word is measured. The wrong word is flagged in red, the fix in green. */
  function iWords(words,x,y,size,reveal,hl,color,hlColor){
    ctx.font='700 '+size+'px '+CNF;
    var n=Math.max(0,Math.min(words.length,Math.round(words.length*reveal)));
    var space=ctx.measureText(' ').width, cx=x;
    for(var i=0;i<n;i++){
      var isMark=(i===hl);
      ctx.fillStyle=isMark?hlColor:color;
      ctx.fillText(words[i],cx,y);
      var w=ctx.measureText(words[i]).width;
      if(isMark){ctx.fillStyle=hlColor;ctx.fillRect(cx,y+2,Math.max(w-1,4),2);}
      cx+=w+space;
    }
    return cx;
  }
  // Draft / Final逐字上屏，错字标红、修字标绿
  function iDraft(str,x,y,size,reveal,hl){
    ctx.font='700 '+size+'px '+CNF;
    var cx=x, n=Math.round(str.length*reveal);
    for(var i=0;i<n;i++){
      var ch=str[i], isErr=(i===hl);
      ctx.fillStyle=isErr?MK.red:MK.ink;
      ctx.fillText(ch,cx,y);
      var w=ctx.measureText(ch).width;
      if(isErr){ctx.fillStyle=MK.red; ctx.fillRect(cx,y+3,Math.max(w-2,6),2);}
      cx+=w;
    }
    return cx;
  }
  function iFinal(str,x,y,size,hl){
    ctx.font='700 '+size+'px '+CNF;
    var cx=x;
    for(var i=0;i<str.length;i++){
      var ch=str[i], isFix=(i===hl);
      ctx.fillStyle=isFix?MK.green:MK.ink;
      ctx.fillText(ch,cx,y);
      var w=ctx.measureText(ch).width;
      if(isFix){ctx.fillStyle=MK.green; ctx.fillRect(cx,y+3,Math.max(w-2,6),2);}
      cx+=w;
    }
    return cx;
  }

  function drawPortrait(s){
    iGrid(390,560,26);
    iTxt('VOICE',16,19,10.5,600,MK.mute);
    iTxt(stageOf(s),374,19,9.5,700,MK.red,'right');

    iWave(16,30,358,56,s);
    iTxt('pause 500-800ms -> cut · >8-10s -> hard cut',16,105,9.5,600,MK.mute);
    iTxt('slices freed after use',374,105,9.5,600,MK.mute,'right');

    ctx.strokeStyle='rgba(120,112,96,.18)'; ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(16,116);ctx.lineTo(374,116);ctx.stroke();

    // fast · draft
    ctx.fillStyle='rgba(181,52,42,.045)'; ctx.fillRect(16,126,358,104);
    ctx.strokeStyle='rgba(181,52,42,.45)'; ctx.lineWidth=1; ctx.strokeRect(16.5,126.5,357,103);
    iTxt('FAST CPU · draft first',28,146,10.5,700,MK.red);
    var reveal=Math.max(0,Math.min(1,(s-4.2)/2.0));
    if(s<DUAL_END){
      iTxt('waiting for slices...',28,178,11,600,MK.mute);
    }else{
      var cx=iWords(W_DRAFT,28,188,15,reveal,W_ERR,MK.ink,MK.red);
      iTxt(reveal>=3/7?'':'|',cx,188,15,700,MK.mute);
      if(reveal>=3/7){
        iTxt('wrong word (same sound)',28,212,9.5,600,MK.red);
        iTxt('on screen now, no waiting',374,212,9.5,600,MK.mute,'right');
      }else{
        iTxt('streaming '+Math.round(7*reveal)+' / 7',28,212,9.5,600,MK.mute);
      }
    }

    // deep · final
    var deepOn=(s>=DEEP_END);
    ctx.fillStyle='rgba(11,61,36,.04)'; ctx.fillRect(16,238,358,104);
    ctx.strokeStyle=deepOn?'rgba(11,61,36,.45)':'#D7D1C1'; ctx.lineWidth=1; ctx.strokeRect(16.5,238.5,357,103);
    iTxt('DEEP NPU · background refine',28,258,10.5,700,deepOn?MK.green:MK.mute);
    if(!deepOn){
      var p=Math.max(0,Math.min(1,(s-DRAFT_END)/(DEEP_END-DRAFT_END)));
      iTxt('refining · non-blocking',28,292,11,600,MK.mute);
      ctx.fillStyle='#E2DDD0'; ctx.fillRect(28,306,330,6);
      ctx.fillStyle=MK.green; ctx.fillRect(28,306,330*p,6);
      iTxt('progress '+Math.round(p*100)+'%',28,330,9.5,600,MK.mute);
    }else{
      iWords(W_FINAL,28,292,15,1,W_ERR,MK.ink,MK.green);
      iTxt('lexicon: break -> brake · boundary dedup',28,326,9.5,600,MK.green);
    }

    ctx.strokeStyle='rgba(120,112,96,.18)'; ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(16,350);ctx.lineTo(374,350);ctx.stroke();

    // 两行对照
    ctx.fillStyle='rgba(27,26,23,.02)'; ctx.fillRect(16,358,358,58);
    iTxt('Draft',28,382,9.5,600,MK.mute);
    iTxt('Final',28,404,9.5,600,MK.mute);
    iWords(W_DRAFT,62,382,12,1,W_ERR,MK.mute,MK.red);
    iWords(W_FINAL,62,404,12,1,W_ERR,MK.mute,MK.green);
    iTxt('in-place: replace only the wrong word, keep everything else',28,432,9.5,600,MK.mute);

    ctx.strokeStyle='rgba(120,112,96,.18)'; ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(16,446);ctx.lineTo(374,446);ctx.stroke();

    // 队列
    var q=(s<SLICE_END)?0:(s<DRAFT_END?3:(s<DEEP_END?2:(s<REPLACE_END?1:0)));
    iTxt('pending slices: '+q,16,468,10.5,600,q>0?MK.red:MK.green);
    var qp=(s>=REPLACE_END)?1:Math.max(0,(s-SLICE_END)/(REPLACE_END-SLICE_END));
    ctx.fillStyle='#E2DDD0'; ctx.fillRect(110,462,264,7);
    ctx.fillStyle=q>0?MK.red:MK.green; ctx.fillRect(110,462,264*qp,7);

    // 断网
    ctx.fillStyle='rgba(11,61,36,.05)'; ctx.fillRect(16,480,226,40);
    ctx.strokeStyle='rgba(11,61,36,.4)'; ctx.lineWidth=1; ctx.strokeRect(16.5,480.5,225,39);
    iTxt('NETWORK PORT: CLOSED',28,498,10,700,MK.green);
    iTxt('no WiFi · no Bluetooth · no cloud upload',28,514,9.5,600,MK.green);

    var done=(s>=REPLACE_END);
    iTxt(done?'DONE':'working',374,500,16,800,done?MK.green:MK.mute,'right');
    iTxt('audio and text never leave the device',374,536,9.5,600,MK.mute,'right');
  }

  function drawLandscape(s){
    iGrid(844,290,26);
    iTxt('VOICE',16,14,10,600,MK.mute);
    iTxt(stageOf(s),132,14,9.5,700,MK.red);
    iTxt(s.toFixed(1)+' s',828,14,10,700,MK.red,'right');

    iWave(16,24,578,52,s);
    iTxt('pause 500-800ms -> cut · >8-10s -> hard cut',16,90,9.5,600,MK.mute);
    iTxt('slices freed after use',594,90,9.5,600,MK.mute,'right');

    // 快轨 / 慢轨 左右并排（横屏最大的好处：Draft与Final可以同时看）
    ctx.fillStyle='rgba(181,52,42,.045)'; ctx.fillRect(16,98,284,96);
    ctx.strokeStyle='rgba(181,52,42,.45)'; ctx.lineWidth=1; ctx.strokeRect(16.5,98.5,283,95);
    iTxt('FAST CPU · draft first',28,116,9.5,700,MK.red);
    var reveal=Math.max(0,Math.min(1,(s-4.2)/2.0));
    if(s<DUAL_END){
      iTxt('waiting for slices...',28,146,10,600,MK.mute);
    }else{
      var cx=iWords(W_DRAFT,28,152,14,reveal,W_ERR,MK.ink,MK.red);
      iTxt(reveal>=3/7?'':'|',cx,152,14,700,MK.mute);
      iTxt(s>=DEEP_END?'wrong word · on screen, no waiting':'streaming '+Math.round(7*reveal)+' / 7',28,180,9,600,s>=DEEP_END?MK.red:MK.mute);
    }

    var deepOn=(s>=DEEP_END);
    ctx.fillStyle='rgba(11,61,36,.04)'; ctx.fillRect(310,98,284,96);
    ctx.strokeStyle=deepOn?'rgba(11,61,36,.45)':'#D7D1C1'; ctx.lineWidth=1; ctx.strokeRect(310.5,98.5,283,95);
    iTxt('DEEP NPU · background refine',322,116,9.5,700,deepOn?MK.green:MK.mute);
    if(!deepOn){
      var p=Math.max(0,Math.min(1,(s-DRAFT_END)/(DEEP_END-DRAFT_END)));
      iTxt('refining · non-blocking',322,142,9.5,600,MK.mute);
      ctx.fillStyle='#E2DDD0'; ctx.fillRect(322,150,260,6);
      ctx.fillStyle=MK.green; ctx.fillRect(322,150,260*p,6);
      iTxt('progress '+Math.round(p*100)+'%',322,174,9,600,MK.mute);
    }else{
      iWords(W_FINAL,322,152,14,1,W_ERR,MK.ink,MK.green);
      iTxt('lexicon: break -> brake',322,180,9,600,MK.green);
    }

    // 断网
    ctx.fillStyle='rgba(11,61,36,.05)'; ctx.fillRect(16,204,578,44);
    ctx.strokeStyle='rgba(11,61,36,.4)'; ctx.lineWidth=1; ctx.strokeRect(16.5,204.5,577,43);
    iTxt('NETWORK PORT: CLOSED',28,224,10,700,MK.green);
    iTxt('no WiFi · no Bluetooth · no cloud upload',28,240,9.5,600,MK.green);
    iTxt('in-place: replace only the wrong word, keep everything else',582,224,9,600,MK.mute,'right');

    // 右区
    ctx.strokeStyle='rgba(120,112,96,.18)'; ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(600,22);ctx.lineTo(600,272);ctx.stroke();

    var q=(s<SLICE_END)?0:(s<DRAFT_END?3:(s<DEEP_END?2:(s<REPLACE_END?1:0)));
    iTxt('pending slices: '+q,610,32,10,600,q>0?MK.red:MK.green);
    var qp=(s>=REPLACE_END)?1:Math.max(0,(s-SLICE_END)/(REPLACE_END-SLICE_END));
    ctx.fillStyle='#E2DDD0'; ctx.fillRect(610,40,218,6);
    ctx.fillStyle=q>0?MK.red:MK.green; ctx.fillRect(610,40,218*qp,6);

    var pDeep=Math.max(0,Math.min(1,(s-DRAFT_END)/(DEEP_END-DRAFT_END)));
    iTxt('progress',610,68,9.5,600,MK.mute);
    iTxt(Math.round(pDeep*100)+'%',828,68,9.5,700,deepOn?MK.green:MK.mute,'right');
    ctx.fillStyle='#E2DDD0'; ctx.fillRect(610,76,218,6);
    ctx.fillStyle=MK.green; ctx.fillRect(610,76,218*pDeep,6);

    var done=(s>=REPLACE_END);
    iTxt(done?'DIFF done':'replacing',610,110,10,600,done?MK.green:MK.mute);
    iTxt(done?'only 1 word changed':'awaiting final',828,110,9.5,600,MK.mute,'right');

    iTxt(done?'DONE':'working',828,160,18,800,done?MK.green:MK.mute,'right');
    iTxt('audio and text never leave the device',828,184,9.5,600,MK.mute,'right');
    iTxt('offline end-to-end',610,210,9.5,600,MK.mute);
  }

  function frame(now){
    if(!last)last=now;
    var dt=Math.min(0.05,(now-last)/1000);last=now;
    if(playing){t+=dt*speed;if(t>=DUR){t=DUR;playing=false;elPlay.textContent='▶ Play';elPlay.className='';}}
    if(MODE==='portrait')drawPortrait(t);
    else if(MODE==='landscape')drawLandscape(t);
    else draw(t);
    elScene.textContent=stageOf(t);elProg.style.width=(t/DUR*100)+'%';
    elTime.textContent=t.toFixed(1)+' s';
    elTrack.textContent=t<DUAL_END?'awaiting input':(t<DRAFT_END?'fast · draft':(t<DEEP_END?'dual track':(t<REPLACE_END?'deep · final':'done')));
    elTrack.className='v'+(t>=DUAL_END?(t<DEEP_END?' red':(t<REPLACE_END?' blue':' green')):'');
    elScreen.textContent=t<DUAL_END?'empty':(t<DEEP_END?'draft: ...break...':(t<REPLACE_END?'replacing...':'final: ...brake...'));
    elScreen.className='v'+(t>=REPLACE_END?' green':(t>=DUAL_END?' red':''));
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
