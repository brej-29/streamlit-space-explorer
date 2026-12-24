// GLSL shared by the scene objects.

export const NOISE = /* glsl */ `
vec4 permute(vec4 x){return mod(((x*34.0)+1.0)*x,289.0);}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0);const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy));vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);vec3 l=1.0-g;
  vec3 i1=min(g.xyz,l.zxy);vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;vec3 x2=x0-i2+2.0*C.xxx;vec3 x3=x0-1.0+3.0*C.xxx;
  i=mod(i,289.0);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  vec3 ns=(1.0/7.0)*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z);
  vec4 x_=floor(j*ns.z);vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy;vec4 y=y_*ns.x+ns.yyyy;vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0;vec4 s1=floor(b1)*2.0+1.0;vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);vec3 p1=vec3(a0.zw,h.y);vec3 p2=vec3(a1.xy,h.z);vec3 p3=vec3(a1.zw,h.w);
  vec4 n=1.79284291400159-0.85373472095314*vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3));
  p0*=n.x;p1*=n.y;p2*=n.z;p3*=n.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
float fbm(vec3 p){float a=0.5,s=0.0;for(int i=0;i<5;i++){s+=a*snoise(p);p*=2.03;a*=0.5;}return s;}
`

const BODY_VERTEX = /* glsl */ `
varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying vec3 vL;
void main(){
  vUv=uv; vL=position;
  vN=normalize(mat3(modelMatrix)*normal);
  vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz;
  gl_Position=projectionMatrix*viewMatrix*w;
}`

export const planetShader = {
  vertexShader: BODY_VERTEX,
  fragmentShader: /* glsl */ `
uniform sampler2D map; uniform vec3 uSun, uRim, uPole, uCenter; uniform float uSoft, uRimPow, uGain, uRadius, uRings;
uniform sampler2D ringMap;
varying vec2 vUv; varying vec3 vN; varying vec3 vW;
void main(){
  vec3 N=normalize(vN), V=normalize(cameraPosition-vW);
  float nl=dot(N,uSun);
  float day=smoothstep(-uSoft,uSoft*1.6+0.02,nl)*mix(1.0,max(nl,0.0),0.78);
  if(uRings>0.5){
    // Shadow of the rings on the cloud tops: walk toward the Sun to the ring plane.
    vec3 p=(vW-uCenter)/uRadius; float t=-dot(p,uPole)/dot(uSun,uPole);
    if(t>0.0){float r=length(p+uSun*t); if(r>1.0&&r<2.3) day*=1.0-0.82*texture2D(ringMap,vec2((r-1.0)/1.4,0.5)).a;}
  }
  vec3 col=texture2D(map,vUv).rgb*(day*uGain+0.0025);
  float f=pow(1.0-max(dot(N,V),0.0),uRimPow);
  col+=uRim*f*smoothstep(-0.25,0.5,nl);
  gl_FragColor=vec4(col,1.0);
  #include <colorspace_fragment>
}`,
}

export const earthShader = {
  vertexShader: BODY_VERTEX,
  fragmentShader: /* glsl */ `
uniform sampler2D map, uNight, uClouds, uWater; uniform vec3 uSun; uniform float uDrift, uCity;
varying vec2 vUv; varying vec3 vN; varying vec3 vW;
void main(){
  vec3 N=normalize(vN), V=normalize(cameraPosition-vW);
  float nl=dot(N,uSun), nv=max(dot(N,V),0.0);
  vec3 ground=texture2D(map,vUv).rgb;
  float water=smoothstep(0.35,0.75,texture2D(uWater,vUv).r);
  vec2 cuv=vec2(vUv.x+uDrift,vUv.y);
  float cloud=texture2D(uClouds,cuv).r; cloud=smoothstep(0.03,0.85,cloud);
  float shade=smoothstep(0.05,0.8,texture2D(uClouds,cuv+vec2(0.0012,0.0008)).r);
  float day=smoothstep(-0.12,0.22,nl);
  vec3 light=mix(vec3(1.0,0.58,0.34),vec3(1.0,0.97,0.92),smoothstep(-0.02,0.2,nl))*max(nl+0.03,0.0)*1.55;
  ground=mix(ground,ground*vec3(0.55,0.8,1.15)+vec3(0.0,0.004,0.014),water*0.6);
  vec3 col=ground*light*(1.0-0.55*shade*(1.0-cloud));
  vec3 H=normalize(uSun+V);
  col+=water*(1.0-cloud)*vec3(1.0,0.82,0.6)*(pow(max(dot(N,H),0.0),260.0)*0.13+pow(max(dot(N,H),0.0),40.0)*0.03)*day;
  col=mix(col,light*0.92,cloud*0.93);
  float city=texture2D(uNight,vUv).r;
  float dark=1.0-smoothstep(-0.14,0.04,nl);
  vec3 glow=vec3(1.0,0.62,0.28)*pow(city,1.1)*3.2+vec3(1.0,0.85,0.6)*pow(city,3.0)*4.0;
  col+=glow*dark*uCity*(1.0-cloud*0.75);
  col+=(vec3(0.0016,0.003,0.0065)*(0.6+min(ground,vec3(0.25))*2.0)+cloud*vec3(0.0025,0.0035,0.006))*dark;
  float f=pow(1.0-nv,2.6);
  col+=mix(vec3(0.55,0.26,0.14),vec3(0.16,0.42,1.0),smoothstep(-0.08,0.16,nl))*f*smoothstep(-0.12,0.4,nl)*0.95;
  gl_FragColor=vec4(col,1.0);
  #include <colorspace_fragment>
}`,
}

// Air seen edge-on. The brightness of each pixel depends on how close its line
// of sight passes to the ground, and on how much sunlight reaches that point.
export const airShader = {
  vertexShader: BODY_VERTEX,
  fragmentShader: /* glsl */ `
uniform vec3 uSun, uCenter, uDay, uDusk; uniform float uRadius, uTop, uPower;
varying vec3 vW;
void main(){
  vec3 D=normalize(vW-cameraPosition); vec3 L=uCenter-cameraPosition;
  float tca=dot(L,D); vec3 p=cameraPosition+D*tca-uCenter; float r=length(p);
  float h=(r-uRadius)/(uTop-uRadius);
  if(h<-0.02||h>1.0) discard;
  float s=dot(p/r,uSun); float toward=max(dot(D,uSun),0.0);
  float dens=exp(-max(h,0.0)*8.0)*(1.0-smoothstep(0.5,1.0,h))*smoothstep(-0.02,0.0,h);
  float lit=smoothstep(-0.32,0.18,s);
  float low=exp(-max(h,0.0)*16.0);
  vec3 col=mix(uDay,uDusk,low*(1.0-smoothstep(-0.05,0.42,s))*0.95);
  col+=uDusk*pow(toward,40.0)*low*2.6+vec3(1.0,0.86,0.7)*pow(toward,900.0)*low*9.0;
  float a=dens*lit*uPower*(0.55+pow(toward,10.0)*1.1);
  gl_FragColor=vec4(col*a,1.0);
  #include <colorspace_fragment>
}`,
}

export const ringShader = {
  vertexShader: /* glsl */ `
varying float vR; varying vec3 vW;
void main(){vR=length(position.xy); vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragmentShader: /* glsl */ `
uniform sampler2D ringMap; uniform vec3 uSun,uCenter,uPole; uniform float uRadius,uAlpha;
varying float vR; varying vec3 vW;
void main(){
  vec4 t=texture2D(ringMap,vec2((vR-1.0)/1.4,0.5)); if(t.a<0.004) discard;
  vec3 p=(vW-uCenter)/uRadius; float b=dot(p,uSun); float off=length(p-uSun*b);
  float shadow=b<0.0?smoothstep(0.985,1.02,off):1.0;
  vec3 V=normalize(cameraPosition-vW);
  float same=sign(dot(uSun,uPole))*sign(dot(V,uPole));
  float light=same>0.0?1.0:0.32*(1.25-t.a);
  gl_FragColor=vec4(t.rgb*(0.012+light*shadow),t.a*uAlpha);
  #include <colorspace_fragment>
}`,
}

export const sunShader = {
  vertexShader: BODY_VERTEX,
  fragmentShader: /* glsl */ `
uniform sampler2D map; uniform float uTime,uWhite; uniform vec3 uTint;
varying vec2 vUv; varying vec3 vN; varying vec3 vW; varying vec3 vL;
${NOISE}
void main(){
  float mu=max(dot(normalize(vN),normalize(cameraPosition-vW)),0.0);
  vec3 p=vL*5.0; float w=fbm(p+vec3(0.0,uTime*0.05,0.0));
  float g=fbm(vL*16.0+w*1.4+vec3(uTime*0.06));
  float fil=1.0-abs(snoise(vL*3.2+w+uTime*0.02));
  vec3 base=pow(texture2D(map,vUv).rgb,vec3(1.1));
  vec3 col=mix(base*1.25,vec3(1.0,0.44,0.09),0.42);
  col*=0.78+0.5*g+0.55*pow(fil,7.0);
  col*=mix(0.38,1.22,pow(mu,0.55));
  col+=vec3(1.0,0.5,0.14)*pow(1.0-mu,3.0)*0.85;
  col=mix(col,vec3(1.3,1.22,1.1),uWhite);
  gl_FragColor=vec4(col*uTint*0.92,1.0);
  #include <colorspace_fragment>
}`,
}

export const coronaShader = {
  vertexShader: /* glsl */ `
varying vec2 vP; uniform float uSize;
void main(){vP=position.xy*2.0; vec4 c=modelViewMatrix*vec4(0.0,0.0,0.0,1.0); c.xy+=position.xy*uSize; gl_Position=projectionMatrix*c;}`,
  fragmentShader: /* glsl */ `
varying vec2 vP; uniform float uTime,uDisc,uAlpha,uDetail; uniform vec3 uColor;
${NOISE}
void main(){
  float r=length(vP); if(r>1.0) discard;
  float a=atan(vP.y,vP.x);
  float x=max(r-uDisc*0.9,0.0)/(1.0-uDisc*0.9);
  float rays=0.0;
  if(uDetail>0.01) rays=uDetail*(0.55*snoise(vec3(cos(a)*2.2,sin(a)*2.2,uTime*0.04))+0.35*snoise(vec3(cos(a)*6.0,sin(a)*6.0,uTime*0.07-r*1.5)));
  float core=exp(-x*13.0)*1.15;
  float halo=pow(1.0-r,2.0)*exp(-x*4.6)*(0.30+0.24*rays);
  float g=(core+max(halo,0.0))*(1.0-r)*(1.0-r*0.4);
  vec3 col=mix(uColor,vec3(1.0),clamp(core*0.75,0.0,1.0)*(1.0-0.7*uDetail));
  gl_FragColor=vec4(col*g*uAlpha,1.0);
  #include <colorspace_fragment>
}`,
}

// Stars are placed by direction from the camera and sized by apparent magnitude,
// so parallax and brightness are both right wherever the camera goes.
export const starShader = {
  vertexShader: /* glsl */ `
attribute float aMag; attribute vec3 aColor;
uniform vec3 uCam; uniform float uExposure,uScale,uFade; varying vec3 vC; varying float vA; varying float vS;
void main(){
  vec3 rel=position-uCam; float L=max(length(rel),1e-7);
  float m=aMag+5.0*(log(L)/2.302585-1.0);
  float flux=pow(10.0,-0.4*(m-uExposure));
  float size=clamp(1.25*pow(flux,0.30),0.9,15.0);
  vA=clamp(pow(flux,0.52),0.0,1.0)*uFade; vC=aColor; vS=size;
  gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*(rel/L)*900.0,1.0);
  gl_PointSize=(size*2.2+0.6)*uScale;
  if(vA<0.006) gl_Position=vec4(2.0,2.0,2.0,1.0);
}`,
  fragmentShader: /* glsl */ `
varying vec3 vC; varying float vA; varying float vS;
void main(){
  float r=length(gl_PointCoord-0.5)*2.0; if(r>1.0) discard;
  float core=exp(-r*r*9.0); float halo=pow(1.0-r,3.0)*0.35*smoothstep(3.0,9.0,vS);
  vec3 c=mix(vC,vec3(1.0),core*0.55);
  gl_FragColor=vec4(c*(core+halo)*vA*1.5,1.0);
  #include <colorspace_fragment>
}`,
}

export const milkyWayShader = {
  vertexShader: /* glsl */ `
varying vec3 vD; void main(){vD=position; gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position*950.0,1.0);}`,
  fragmentShader: /* glsl */ `
uniform sampler2D map; uniform vec3 gx,gy,gz; uniform float uAlpha; varying vec3 vD;
void main(){
  vec3 d=normalize(vD); float l=atan(dot(d,gy),dot(d,gx)); float b=asin(clamp(dot(d,gz),-1.0,1.0));
  vec3 c=texture2D(map,vec2(fract(0.5-l/6.2831853),0.5+b/3.14159265)).rgb;
  gl_FragColor=vec4(pow(c,vec3(1.12))*uAlpha,1.0);
  #include <colorspace_fragment>
}`,
}

/** Soft additive points positioned in scene units; size in world units with pixel limits. */
export const dustShader = {
  vertexShader: /* glsl */ `
attribute float aSize; attribute vec3 aColor; uniform float uPx,uGain,uMin,uMax; uniform mat4 uXf; varying vec3 vC;
void main(){
  vec4 v=viewMatrix*uXf*vec4(position,1.0); float k=length(uXf[0].xyz);
  float px=aSize*k*uPx/max(-v.z,1e-4); float s=clamp(px,uMin,uMax);
  float near=smoothstep(uMax*7.0,uMax,px);
  vC=aColor*uGain*clamp(pow(px/s,1.4),0.05,1.0)*near;
  gl_Position=projectionMatrix*v; gl_PointSize=s;
  if(near<=0.0) gl_Position=vec4(2.0,2.0,2.0,1.0);
}`,
  fragmentShader: /* glsl */ `
varying vec3 vC; void main(){float r=length(gl_PointCoord-0.5)*2.0; if(r>1.0) discard; float a=1.0-r; gl_FragColor=vec4(vC*a*a,1.0);}`,
}

export const relicShader = {
  vertexShader: BODY_VERTEX,
  fragmentShader: /* glsl */ `
uniform float uAlpha; varying vec3 vN; varying vec3 vW; varying vec3 vL;
${NOISE}
void main(){
  float t=fbm(vL*5.0)*0.75+fbm(vL*17.0)*0.45;
  vec3 cold=vec3(0.03,0.09,0.26), mid=vec3(0.52,0.42,0.30), hot=vec3(0.85,0.26,0.05);
  vec3 c=t<0.0?mix(mid,cold,clamp(-t*2.2,0.0,1.0)):mix(mid,hot,clamp(t*2.2,0.0,1.0));
  float f=1.0-abs(dot(normalize(vN),normalize(cameraPosition-vW)));
  gl_FragColor=vec4(c*uAlpha*(0.14+1.1*pow(f,2.4)),1.0);
  
}`,
}
