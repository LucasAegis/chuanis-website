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
    try{window.parent.postMessage({type:'chuanis-frame-height',h:h,id:'voice'},'*');}catch(e){}
  }
  // Report true content height so the parent can size the iframe precisely.
  fit();reportHeight();
  window.addEventListener('resize',function(){fit();reportHeight();});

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
      ctx.fillText('same sound - wrong word',150,300);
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
      ctx.fillText('lexicon hit: break -> brake',630,300);
    }else if(s>=DUAL_END){
      ctx.fillStyle='#6B665C';ctx.font='11px sans-serif';ctx.fillText('background inference...',630,278);
    }else{
      ctx.fillStyle='#6B665C';ctx.font='11px sans-serif';ctx.fillText('waiting for slices...',630,278);
    }

    // ===== 区域3：显示区域 y=342-560 =====
    // 显示区起画点对齐 stageOf 的 DUAL_END（与"草稿上屏"阶段起点一致）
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
        var ax=xs[DIFF]+12;   // 英文逐词按实测宽度排布，不再有固定 step；
                             // 留着 step 会让 s>=9.5 时整帧抛异常，底部仪表盘直接消失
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

  function frame(now){
    if(!last)last=now;
    var dt=Math.min(0.05,(now-last)/1000);last=now;
    if(playing){t+=dt*speed;if(t>=DUR){t=DUR;playing=false;elPlay.textContent='▶ Play';elPlay.className='';}}
    draw(t);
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
