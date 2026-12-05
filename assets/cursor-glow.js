
/* 随光标移动的极光：完整移植 GOGOBLACK apps/web/src/components/auroraFog.vue
   - WebGL2 片元着色器画 6 条色带，pointer 只改采样域，画面本身静止（SPEED=0）
   - pointermove 归一化 → 0.1 缓动 → 只在还在动时 requestAnimationFrame，停手停帧
   - 触摸与 prefers-reduced-motion 直接跳过；画布透明（uTransparent=1），只叠一层光
   - 网页是浅底纸面，底色/点阵/hero 柔光一概不动 */
(function(){
  var canvas=document.querySelector('canvas.cursor-glow'); if(!canvas) return;
  var reduceQuery=window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  if(reduceQuery && reduceQuery.matches) return;

  // 参数取自 GOGOBLACK auroraFog.vue 运行时实际值，不要随手改动。
  var ROT=[0.342,-0.9397];
  var SCALE=1.1, FREQUENCY=0.9, WARP_STRENGTH=1, MOUSE_INFLUENCE=1.2, PARALLAX=1.7;
  var NOISE=0, ITERATIONS=2, BAND_WIDTH=5, SPEED=0, INTENSITY=1.2;
  var COLOR_DATA=new Float32Array([
    0,0.2235,0.2235,
    0.3686,0.349,0.0392,
    0.6902,0.0549,0.0549,
    0.0392,0.251,0.4941,
    0,0,0,
    0,0,0,
    0,0,0,
    0,0,0
  ]);
  var COLOR_COUNT=6;

  var VERTEX_SHADER=`#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = gl_VertexID == 0 ? vec2(-1.0, -1.0) : (gl_VertexID == 1 ? vec2(3.0, -1.0) : vec2(-1.0, 3.0));
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

  var FRAGMENT_SHADER=`#version 300 es
precision highp float;

#define MAX_COLORS 8
uniform vec2 uCanvas;
uniform float uTime;
uniform float uSpeed;
uniform vec2 uRot;
uniform int uColorCount;
uniform vec3 uColors[MAX_COLORS];
uniform int uTransparent;
uniform float uScale;
uniform float uFrequency;
uniform float uWarpStrength;
uniform vec2 uPointer;
uniform float uMouseInfluence;
uniform float uParallax;
uniform float uNoise;
uniform int uIterations;
uniform float uIntensity;
uniform float uBandWidth;
in vec2 vUv;
out vec4 outColor;

vec3 linearToSRGB(vec3 c) {
  return mix(pow(c, vec3(0.41666)) * 1.055 - vec3(0.055), c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308))));
}

void main() {
  float time = uTime * uSpeed;
  vec2 position = vUv * 2.0 - 1.0;
  position += uPointer * uParallax * 0.1;
  vec2 rotatedPosition = vec2(
    position.x * uRot.x - position.y * uRot.y,
    position.x * uRot.y + position.y * uRot.x
  );
  vec2 warpedPosition = vec2(
    rotatedPosition.x * (uCanvas.x / uCanvas.y),
    rotatedPosition.y
  );
  warpedPosition /= max(uScale, 0.0001);
  warpedPosition /= 0.5 + 0.2 * dot(warpedPosition, warpedPosition);
  warpedPosition += 0.2 * cos(time) - 7.56;
  warpedPosition += (uPointer - rotatedPosition) * uMouseInfluence * 0.2;

  for (int iteration = 0; iteration < 5; iteration++) {
    if (iteration >= uIterations - 1) break;
    vec2 bend = sin(
      1.5 * (warpedPosition.yx * uFrequency) +
      2.0 * cos(warpedPosition * uFrequency)
    );
    warpedPosition += (bend - warpedPosition) * 0.15;
  }

  vec3 color = vec3(0.0);
  float alpha = 1.0;
  if (uColorCount > 0) {
    vec2 samplePosition = warpedPosition;
    vec3 colorSum = vec3(0.0);
    float coverage = 0.0;
    for (int colorIndex = 0; colorIndex < MAX_COLORS; colorIndex++) {
      if (colorIndex >= uColorCount) break;
      samplePosition -= 0.01;
      vec2 bend = sin(
        1.5 * (samplePosition.yx * uFrequency) +
        2.0 * cos(samplePosition * uFrequency)
      );
      float baseDistance = length(
        bend + sin(
          5.0 * bend.y * uFrequency - 3.0 * time + float(colorIndex)
        ) / 4.0
      );
      float normalizedWarp = clamp(uWarpStrength, 0.0, 1.0);
      float warpMix = pow(normalizedWarp, 0.3);
      float warpGain = 1.0 + max(uWarpStrength - 1.0, 0.0);
      vec2 displacedPosition = samplePosition +
        (bend - samplePosition) * normalizedWarp * warpGain;
      float warpedDistance = length(
        displacedPosition + sin(
          5.0 * displacedPosition.y * uFrequency - 3.0 * time +
          float(colorIndex)
        ) / 4.0
      );
      float distanceField = mix(baseDistance, warpedDistance, warpMix);
      float weight = 1.0 - exp(
        -uBandWidth / exp(uBandWidth * distanceField)
      );
      colorSum += uColors[colorIndex] * weight;
      coverage = max(coverage, weight);
    }
    color = clamp(colorSum, 0.0, 1.0);
    alpha = uTransparent > 0 ? coverage : 1.0;
  }

  color *= uIntensity;
  if (uNoise > 0.0001) {
    float noiseValue = fract(
      sin(dot(gl_FragCoord.xy + vec2(time), vec2(12.9898, 78.233))) *
      43758.5453123
    );
    color = clamp(color + (noiseValue - 0.5) * uNoise, 0.0, 1.0);
  }

  vec3 outputColor = linearToSRGB(clamp(uTransparent > 0 ? color * alpha : color, 0.0, 1.0));
  outColor = vec4(outputColor, alpha);
}`;

  var gl=null, program=null, vao=null, uniforms={};
  var resizeObserver=null, animationFrame=0;
  var width=0, height=0, pixelRatio=1, startedAt=0;
  var aborter=new AbortController();
  var pointer={x:0,y:0,targetX:0,targetY:0};
  var needsDraw=true;

  function compile(type,source){
    if(!gl) return null;
    var shader=gl.createShader(type);
    if(!shader) return null;
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){ gl.deleteShader(shader); return null; }
    return shader;
  }

  function initProgram(){
    if(!gl) return false;
    var vs=compile(gl.VERTEX_SHADER,VERTEX_SHADER);
    var fs=compile(gl.FRAGMENT_SHADER,FRAGMENT_SHADER);
    if(!vs||!fs) return false;
    var created=gl.createProgram();
    if(!created) return false;
    gl.attachShader(created,vs); gl.attachShader(created,fs);
    gl.linkProgram(created);
    gl.deleteShader(vs); gl.deleteShader(fs);
    if(!gl.getProgramParameter(created,gl.LINK_STATUS)) return false;
    program=created; gl.useProgram(created);
    var names=["uCanvas","uTime","uSpeed","uRot","uColorCount","uColors[0]","uTransparent","uScale","uFrequency","uWarpStrength","uPointer","uMouseInfluence","uParallax","uNoise","uIterations","uIntensity","uBandWidth"];
    uniforms={};
    for(var i=0;i<names.length;i++) uniforms[names[i]]=gl.getUniformLocation(created,names[i]);
    gl.uniform1f(uniforms.uSpeed,SPEED);
    gl.uniform2f(uniforms.uRot,ROT[0],ROT[1]);
    gl.uniform1i(uniforms.uColorCount,COLOR_COUNT);
    gl.uniform3fv(uniforms["uColors[0]"],COLOR_DATA);
    // 网页是浅底：透明画布，只按色带覆盖度出 alpha，不能像 GGB 那样铺黑底。
    gl.uniform1i(uniforms.uTransparent,1);
    gl.uniform1f(uniforms.uScale,SCALE);
    gl.uniform1f(uniforms.uFrequency,FREQUENCY);
    gl.uniform1f(uniforms.uWarpStrength,WARP_STRENGTH);
    gl.uniform1f(uniforms.uMouseInfluence,MOUSE_INFLUENCE);
    gl.uniform1f(uniforms.uParallax,PARALLAX);
    gl.uniform1f(uniforms.uNoise,NOISE);
    gl.uniform1i(uniforms.uIterations,ITERATIONS);
    gl.uniform1f(uniforms.uIntensity,INTENSITY);
    gl.uniform1f(uniforms.uBandWidth,BAND_WIDTH);
    vao=gl.createVertexArray(); gl.bindVertexArray(vao);
    return true;
  }

  function draw(){
    if(!gl||!program||!width||!height) return;
    gl.viewport(0,0,gl.canvas.width,gl.canvas.height);
    gl.uniform1f(uniforms.uTime,(performance.now()-startedAt)/1000);
    gl.uniform2f(uniforms.uCanvas,width,height);
    gl.uniform2f(uniforms.uPointer,pointer.x,pointer.y);
    gl.drawArrays(gl.TRIANGLES,0,3);
  }

  function resize(){
    if(!gl||!program) return;
    width=canvas.clientWidth; height=canvas.clientHeight;
    if(!width||!height) return;
    pixelRatio=Math.min(window.devicePixelRatio||1,1.5);
    var nw=Math.round(width*pixelRatio), nh=Math.round(height*pixelRatio);
    if(canvas.width!==nw||canvas.height!==nh){ canvas.width=nw; canvas.height=nh; }
    draw();
  }

  function tick(){
    animationFrame=0;
    if(aborter.signal.aborted||document.hidden) return;
    if(reduceQuery&&reduceQuery.matches) return;
    var dx=pointer.targetX-pointer.x, dy=pointer.targetY-pointer.y;
    var moving=Math.abs(dx)>0.0004||Math.abs(dy)>0.0004;
    pointer.x+=dx*0.1; pointer.y+=dy*0.1;
    if(moving||needsDraw){ needsDraw=false; draw(); }
    if(moving) animationFrame=requestAnimationFrame(tick);
  }

  function requestDraw(){
    needsDraw=true;
    if(!animationFrame&&!aborter.signal.aborted&&!document.hidden&&!(reduceQuery&&reduceQuery.matches)){
      animationFrame=requestAnimationFrame(tick);
    }
  }

  gl=canvas.getContext('webgl2',{antialias:false,alpha:true,depth:false,stencil:false,powerPreference:'low-power'});
  if(!gl) return;
  if(!initProgram()){ gl=null; return; }
  startedAt=performance.now();

  var options={passive:true,signal:aborter.signal};
  // 画布不接收指针事件，从 window 取坐标再按画布范围归一化。
  window.addEventListener('pointermove',function(e){
    if(e.pointerType==='touch'||(reduceQuery&&reduceQuery.matches)) return;
    var b=canvas.getBoundingClientRect();
    if(!b.width||!b.height) return;
    pointer.targetX=((e.clientX-b.left)/b.width)*2-1;
    pointer.targetY=-(((e.clientY-b.top)/b.height)*2-1);
    requestDraw();
  },options);

  resizeObserver=new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  document.addEventListener('visibilitychange',function(){ if(!document.hidden) requestDraw(); },options);
  if(reduceQuery) reduceQuery.addEventListener('change',function(){
    pointer.x=pointer.targetX=0; pointer.y=pointer.targetY=0;
    needsDraw=true; draw();
  },options);

  resize(); draw();
  canvas.classList.add('ready');

  window.addEventListener('pagehide',function(){
    aborter.abort(); cancelAnimationFrame(animationFrame); animationFrame=0;
    if(resizeObserver) resizeObserver.disconnect();
    if(gl){ if(program) gl.deleteProgram(program); if(vao) gl.deleteVertexArray(vao); }
    program=null; vao=null; gl=null;
  },{passive:true});
})();
