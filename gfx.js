/* Kilnborn: surfaces, sky, water, light and lens. Textures are computed when the page opens; nothing is downloaded. */
(function () {
'use strict';
const T3 = THREE, V = (r, g, b) => new T3.Vector3(r, g, b);
/* ---------- tiling noise: R soft clouds, G fine grain, B cells, A ridges ---------- */
const noise = (() => {
  const S = 256, d = new Uint8Array(S * S * 4), rnd = (() => { let s = 7; return () => (s = s * 16807 % 2147483647) / 2147483647; })();
  const layer = n => { const g = Array.from({ length: n * n }, rnd); return (x, y) => { x *= n / S; y *= n / S; const a = x | 0, b = y | 0; let u = x - a, w = y - b; u = u * u * (3 - 2 * u); w = w * w * (3 - 2 * w); const q = (i, j) => g[(j % n) * n + i % n]; return (q(a, b) * (1 - u) + q(a + 1, b) * u) * (1 - w) + (q(a, b + 1) * (1 - u) + q(a + 1, b + 1) * u) * w; }; };
  const L = [4, 8, 16, 32, 64, 128].map(layer), R = [8, 16, 32].map(layer), n = 14, cells = Array.from({ length: n * n }, () => [rnd(), rnd()]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4; d[i] = 255 * Math.min(1, Math.max(0, (L[0](x, y) * .5 + L[1](x, y) * .27 + L[2](x, y) * .15 + L[3](x, y) * .08 - .2) * 1.65)); d[i + 1] = 255 * (L[3](x, y) * .25 + L[4](x, y) * .35 + L[5](x, y) * .4);
    const cx = x / S * n, cy = y / S * n; let a = 9, b = 9; for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) { const u = Math.floor(cx) + k, w = Math.floor(cy) + j, c = cells[((w + n) % n) * n + (u + n) % n], q = Math.hypot(u + c[0] - cx, w + c[1] - cy); if (q < a) { b = a; a = q; } else if (q < b) b = q; } d[i + 2] = 255 * Math.min(1, (b - a) * 1.7);
    d[i + 3] = 255 * (1 - Math.min(1, Math.abs(R[0](x, y) - .5) * 2.6 + Math.abs(R[1](x, y) - .5) * 1.1 + Math.abs(R[2](x, y) - .5) * .5));
  }
  const t = new T3.DataTexture(d, S, S, T3.RGBAFormat); t.wrapS = t.wrapT = T3.RepeatWrapping; t.magFilter = T3.LinearFilter; t.minFilter = T3.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
})();
/* shared by every surface: fog of war, drifting cloud shade, time of day */
const U = { noiT: { value: noise }, fogT: { value: null }, wearT: { value: null }, fogN: { value: 72 }, time: { value: 0 }, night: { value: 0 }, sunD: { value: V(-.5, .8, .3) }, sunC: { value: V(1, .9, .75) }, skyC: { value: V(.55, .75, .95) }, wind: { value: 1 } };
const HEAD = 'uniform sampler2D noiT, fogT, wearT; uniform float fogN, time, night, wind; uniform vec3 sunD, sunC, skyC;';
const VEIL = `if (!(dot(gl_FragColor.rgb, vec3(1.)) < 1e4)) gl_FragColor.rgb = vec3(.2); gl_FragColor.rgb = max(gl_FragColor.rgb, 0.); float fv = texture2D(fogT, vWp.xz / fogN).r; 
#ifndef LITE
float cloud = smoothstep(.5, .72, texture2D(noiT, vWp.xz * .011 + vec2(time * .0035, time * .002)).r); gl_FragColor.rgb *= mix(vec3(1.), vec3(.66, .74, .86), cloud * (1. - night * .7));
#endif

 float gy = dot(gl_FragColor.rgb, vec3(.3, .59, .11)); gl_FragColor.rgb = mix(mix(vec3(gy), gl_FragColor.rgb, .55) * vec3(.34, .42, .5), gl_FragColor.rgb, smoothstep(.5, 1., fv)); 
#ifdef LITE
float edge = .1;
#else
float edge = texture2D(noiT, vWp.xz * .05 + time * .004).r * .22;
#endif
 gl_FragColor.rgb = mix(vec3(.006, .034, .045) * (1. + edge * 3.), gl_FragColor.rgb, smoothstep(.04, .5, fv - edge * (1. - fv)));`;
/* no two people alike: vr picks a clay tone and a dye for the clothes */
const BUMP = `#define TONE(c) (c * mix(vec3(1.18, 1.16, 1.14), vec3(.36, .28, .25), vVr * vVr))
 vec3 DYE(vec3 c) { float d = fract(vVr * 7.31); return c * (d < .34 ? vec3(1.) : d < .56 ? vec3(.95, .74, .2) : d < .78 ? vec3(.5, .14, .12) : vec3(.36, .44, .24)); }
 vec3 bump(vec3 sp, vec3 n, float h, float k, float face) { vec3 sx = dFdx(sp), sy = dFdy(sp); vec3 r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1) * face; vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2) * k; vec3 o = abs(det) * n - g; float l = dot(o, o); return l > 1e-20 ? o * inversesqrt(l) : n; }`;
const mats = []; let LITE = false; const plain = m => { if (LITE) m.defines.LITE = 1; else delete m.defines.LITE; m.needsUpdate = true; };
function material(o = {}) {
  const { fog = true, ground = false, ...rest } = o, m = new T3.MeshStandardMaterial({ vertexColors: true, side: ground ? T3.FrontSide : T3.DoubleSide, roughness: .85, metalness: 0, ...rest }); m.extensions = { derivatives: true };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${HEAD}\nattribute vec3 mt; attribute float vr; varying float vVr; varying vec3 vMt; varying vec3 vWp; varying vec3 vLp; varying vec3 vLn;`)
      .replace('#include <color_vertex>', 'vColor = color;\n#ifdef USE_INSTANCING_COLOR\nvColor = mix(color, instanceColor * color, mt.y);\n#endif\nvMt = mt; vVr = vr;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vLp = position; vLn = normal; vec3 org = vec3(0.);
        #ifdef USE_INSTANCING
        org = instanceMatrix[3].xyz;
        #endif
        if (mt.x == 3.) { float g = sin(time * 1.6 + org.x * .55 + org.z * .4) * .6 + sin(time * 3.7 + org.x * 1.7 + position.x * 3.) * .25; float b = min(position.y * position.y, 2.2) * .075 * wind; transformed.x += g * b; transformed.z += g * b * .5; }
        if (mt.x == 7.) { float f = time * 5.5 - position.x * 8. + org.x; transformed.z += sin(f) * .055 * wind; transformed.y += cos(f * .8) * .018 * wind; }`)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvec4 wq = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\nwq = instanceMatrix * wq;\n#endif\nvWp = (modelMatrix * wq).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${HEAD}\nvarying float vVr; varying vec3 vMt; varying vec3 vWp; varying vec3 vLp; varying vec3 vLn;\n${BUMP}`)
      .replace('#include <color_fragment>', ground ? GROUND : SURFACE).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rgh;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = met;')
      .replace('#include <normal_fragment_maps>', '#ifndef LITE\nnormal = bump(-vViewPosition, normal, hgt, 1., faceDirection);\n#endif')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += glo;')
      .replace('#include <aomap_fragment>', `float ao = ${ground ? '1.' : 'vMt.z'} * cav; reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= ao * ao; reflectedLight.directDiffuse *= mix(1., ao, .38); reflectedLight.directSpecular *= ao;
        ${ground ? '' : 'float rim = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 3.); reflectedLight.indirectDiffuse += (diffuseColor.rgb * .8 + .06) * skyC * rim * .5 * ao;'}`)
      .replace('#include <tonemapping_fragment>', `${fog ? VEIL : ''}\n#include <tonemapping_fragment>`);
  };
  if (LITE) m.defines.LITE = 1; if (fog) mats.push(m); return m;
}
/* each kind of stuff gets its own colour variation, relief, roughness and glow */
const SURFACE = `diffuseColor.rgb *= vColor; float hgt = 0., rgh = .86, met = 0., cav = 1.; vec3 glo = vec3(0.);
#ifdef LITE
{ float K = floor(vMt.x + .5); vec3 an = abs(vLn); vec4 a = texture2D(noiT, (an.y > .7 ? vLp.xz : vec2(vLp.x + vLp.z, vLp.y)) * 1.1); float v = K == 5. ? texture2D(noiT, vec2(atan(vLp.x, vLp.z) * 1.9, vLp.y * .22)).g * 1.3 : a.g * .5 + a.r * .45; diffuseColor.rgb *= .62 + v * .8; if (K == 1.) rgh = .3; if (K == 2.) { diffuseColor.rgb = vec3(.04); glo = vec3(2.6, .9, .14); } if (K == 3.) glo = diffuseColor.rgb * sunC * .13 * vMt.z; if (K == 13.) diffuseColor.rgb = TONE(diffuseColor.rgb); if (K == 14.) diffuseColor.rgb = DYE(diffuseColor.rgb); if (K == 8.) glo = vec3(1.6, .7, .16) * (.15 + night); }
#else
{ float K = floor(vMt.x + .5); vec3 an = abs(vLn); vec2 q = an.y > max(an.x, an.z) ? vLp.xz : (an.x > an.z ? vLp.zy : vLp.xy); vec4 a = texture2D(noiT, q * .9), b = texture2D(noiT, q * 3.7 + .3); float near = 1. - smoothstep(.012, .05, fwidth(vLp.y) + fwidth(q.x)); vec3 c = diffuseColor.rgb;
 if (K < .5) { float ring = sin(vLp.y * 46. + a.r * 5.) * .5 + .5; hgt = (b.g * .016 + a.r * .02 + ring * .0045 * near * (1. - an.y)); c *= .72 + a.r * .34 + b.g * .22; c = mix(c, c * vec3(.62, .45, .42), smoothstep(.62, .95, b.a) * .4); c = mix(c, c * 1.22 + .02, smoothstep(.62, .85, a.g) * .4); rgh = .74 + b.g * .22; cav = .82 + b.g * .3; }
 else if (K < 1.5) { float crack = smoothstep(0., .07, texture2D(noiT, q * 1.9).b); float pool = a.r; c *= .62 + pool * .72; c = mix(c, c * 1.7 + .05, smoothstep(.72, 1., b.r) * .3); c *= mix(.72, 1., mix(1., crack, near)); rgh = .13 + b.g * .1; hgt = a.r * .012; }
 else if (K < 2.5) { float f = texture2D(noiT, vLp.xz * 1.2 + vec2(time * .05, -time * .08)).r * .8 + sin(time * 6. + vWp.x * 3.) * .08; glo = mix(vec3(1.4, .12, .01), vec3(7., 2.6, .5), smoothstep(.25, .85, f)); c = vec3(.04); }
 else if (K < 3.5) { c *= .68 + b.r * .5 + clamp(vLp.y, 0., 1.) * .22; rgh = .62; glo = c * sunC * .13 * vMt.z; hgt = b.g * .006; }
 else if (K < 4.5) { float ver = smoothstep(.55, .8, a.r) * .75; c = mix(c * (.75 + b.g * .5), vec3(.1, .42, .34), ver); met = .85 * (1. - ver); rgh = .28 + b.g * .3 + ver * .4; hgt = b.g * .008; }
 else if (K < 5.5) { float st = texture2D(noiT, vec2(atan(vLp.x, vLp.z) * 1.9 + q.x * .4, vLp.y * .22)).g; c *= .5 + st * 1.0; hgt = st * .03 * near; cav = .7 + st * .5; rgh = .9; }
 else if (K < 6.5) { float gr = texture2D(noiT, vec2((q.x + vLp.z) * 3.2, q.y * .35)).g; c *= .58 + gr * .85; hgt = gr * .016; rgh = .8; }
 else if (K < 7.5) { float wv = sin(vLp.x * 90.) * sin(vLp.y * 90.); c *= .92 + wv * .06 * near; float bd = step(.42, fract(vLp.y * 3.1)); c = mix(c, c * 1.25 + .06, bd * .35); rgh = .92; glo = c * sunC * .06; }
 else if (K < 8.5) { float on = .1 + night * 1.; glo = vec3(3.6, 1.55, .35) * on * (.88 + .12 * sin(time * 7. + vWp.x * 9.)); c = mix(vec3(.12, .06, .03), c, .25); rgh = .3; }
 else if (K < 9.5) { float u = an.y > .7 ? vLp.x : vLp.x + vLp.z * 1.0; float row = floor(vLp.y / .125); vec2 g = vec2(fract(u / .27 + mod(row, 2.) * .5), fract(vLp.y / .125)); float m = smoothstep(0., .07, g.x) * smoothstep(1., .93, g.x) * smoothstep(0., .12, g.y) * smoothstep(1., .88, g.y); if (an.y > .7) m = 1.; float tone = fract(sin(dot(vec2(floor(u / .27 + mod(row, 2.) * .5), row), vec2(12.9, 78.2))) * 437.5); c = mix(vec3(.62, .46, .3), c * (.66 + tone * .55) * (.8 + b.g * .4), mix(.82, m, near)); hgt = m * .018 * near + b.g * .012; cav = mix(.72, 1., mix(.9, m, near)); rgh = .9; }
 else if (K < 10.5) { c *= .55 + a.r * .5 + b.g * .3; hgt = (1. - a.b) * -.018 + b.g * .035 + a.r * .03; cav = .74 + b.g * .4; rgh = .8; c = mix(c, vec3(.2, .27, .08), smoothstep(.6, .85, a.r) * max(vLn.y, 0.) * .55); }
 else if (K < 11.5) { c *= .55 + b.g * .8; hgt = b.g * .05; rgh = .98; } else if (K < 12.5) { c *= .82 + b.g * .3; rgh = .38; }
 else if (K < 13.5) { c = TONE(c); c *= .86 + a.r * .16 + b.g * .1; hgt = b.g * .004 + a.r * .006; rgh = .5; }
 else { if (K < 14.5) c = DYE(c); float wv = sin(vLp.x * 210.) * sin(vLp.y * 210.); c *= .8 + a.r * .3 + wv * .07 * near; hgt = wv * .0012 * near + a.r * .01; rgh = .93; } diffuseColor.rgb = c; }
#endif
`;
/* ground: colour attribute holds weights (dry, sand, wet); worn paths come from wearT */
const GROUND = `float hgt = 0., rgh = .96, met = 0., cav = 1.; vec3 glo = vec3(0.);
#ifdef LITE
{ vec2 p = vWp.xz; vec4 b = texture2D(noiT, p * .13 + .4), c = texture2D(noiT, p * .61); float wear = texture2D(wearT, p / fogN).r; vec3 w = vColor, gr = mix(vec3(.062, .135, .03), vec3(.17, .25, .06), b.r) * (.75 + c.g * .5), dr = mix(vec3(.5, .27, .115), vec3(.72, .45, .2), b.r) * (.75 + c.g * .5); float ks = smoothstep(.35, .65, w.g + (b.r - .5) * .3); vec3 col = mix(mix(gr, dr, smoothstep(.32, .68, w.r + (c.r - .5) * .55)), vec3(.62, .38, .185) * (.75 + c.g * .5), smoothstep(.3, .62, wear + (c.g - .5) * .42) * (1. - ks * .5)); col = mix(col, vec3(.86, .66, .4) * (.8 + c.g * .4), ks); diffuseColor.rgb = col * mix(1., .55, smoothstep(0., .55, w.b)); }
#else
{ vec2 p = vWp.xz; vec4 a = texture2D(noiT, p * .021), b = texture2D(noiT, p * .13 + .4), c = texture2D(noiT, p * .61), e = texture2D(noiT, p * 1.9 + .17); float wear = texture2D(wearT, p / fogN).r; vec3 w = vColor;
 vec3 gr = mix(vec3(.062, .135, .03), vec3(.17, .25, .06), clamp(b.r * .8 + a.r * .5 - .2, 0., 1.)); gr *= .72 + c.g * .4 + e.g * .2; gr = mix(gr, vec3(.3, .27, .1), smoothstep(.62, .9, a.r) * .5);
 float cr = smoothstep(.02, .14, c.b); vec3 dr = mix(vec3(.5, .27, .115), vec3(.72, .45, .2), b.r) * (.82 + e.g * .32) * mix(.92, 1., cr); vec3 sd = mix(vec3(.74, .53, .29), vec3(.93, .74, .46), b.r) * (.84 + e.g * .3) * (.94 + .1 * sin((p.x + b.r * 3.) * 5. + p.y * 9.)); vec3 pa = vec3(.62, .38, .185) * (.74 + c.g * .36 + e.g * .18);
 float kd = smoothstep(.32, .68, w.r + (c.r - .5) * .55), kp = smoothstep(.3, .62, wear + (c.g - .5) * .42), ks = smoothstep(.35, .65, w.g + (b.r - .5) * .3);
 vec3 col = mix(mix(gr, dr, kd), pa, kp * (1. - ks * .5)); col = mix(col, sd, ks); float stone = smoothstep(.74, .9, c.r) * (1. - ks); col = mix(col, vec3(.42, .36, .3), stone * .5 * max(kd, kp));
 float fd = 1. - smoothstep(.015, .06, fwidth(p.x) + fwidth(p.y)); hgt = b.g * .09 + c.g * .035 * fd + mix(0., (1. - cr) * -.005, kd * (1. - ks)) * fd; cav = .88 + c.g * .2; float wet = smoothstep(.0, .55, w.b); float cz = texture2D(noiT, p * .34 + vec2(time * .02, time * .013)).a * texture2D(noiT, p * .29 - vec2(time * .016, time * .021)).a; col = mix(col, col * vec3(.5, .56, .5), wet); glo = vec3(.5, .9, .75) * pow(cz, 5.) * smoothstep(.45, .8, w.b) * .9 * (1. - night); rgh = mix(.97, .5, wet); diffuseColor.rgb = col; }
#endif
`;

/* ---------- sky for reflections ---------- */
function sky(ren) {
  const s = new T3.Scene(), g = new T3.SphereGeometry(50, 32, 20), m = new T3.ShaderMaterial({ side: T3.BackSide, vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec3 d; void main(){ float y = d.y; vec3 c = y > 0. ? mix(vec3(1.05, .86, .66), vec3(.26, .52, .86), pow(y, .5)) : mix(vec3(.72, .5, .3), vec3(.32, .2, .11), pow(-y, .4)); float s = max(dot(d, normalize(vec3(-.52, .66, .42))), 0.); c += vec3(1., .82, .55) * (pow(s, 90.) * 14. + pow(s, 7.) * .7); float b = smoothstep(.5, .9, sin(d.x * 5. + 1.) * sin(d.z * 4.) + y); c += b * .22 * step(0., y); gl_FragColor = vec4(c, 1.);\n#include <encodings_fragment>\n }' });
  s.add(new T3.Mesh(g, m)); const p = new T3.PMREMGenerator(ren), t = p.fromScene(s, .015).texture; p.dispose(); g.dispose(); m.dispose(); return t;
}
/* ---------- the sea ---------- */
const sea = hT => new T3.ShaderMaterial({ defines: LITE ? { LITE: 1 } : {}, transparent: true, depthWrite: false, uniforms: { ...U, hT: { value: hT } }, vertexShader: 'varying vec3 vWp; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vWp = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: `uniform sampler2D hT; varying vec3 vWp; ${HEAD}
  float land(vec2 q) { float i = step(0., q.x) * step(q.x, 1.) * step(0., q.y) * step(q.y, 1.); return texture2D(hT, q).r * i; }
  #ifdef LITE
  vec2 slope(vec2 p) { vec2 a = p * .1 + vec2(time * .011, time * .007); float h = texture2D(noiT, a).r; return vec2(texture2D(noiT, a + vec2(.012, 0.)).r - h, texture2D(noiT, a + vec2(0., .012)).r - h) * 1.6; }
  #else
  vec2 slope(vec2 p) { vec2 e = vec2(.012, 0.); vec2 a = p * .1 + vec2(time * .011, time * .007), b = p * .19 - vec2(time * .013, -time * .016), c = p * .031 + time * .003; float h = texture2D(noiT, a).r + texture2D(noiT, b).r * .55 + texture2D(noiT, c).r * 1.4; float hx = texture2D(noiT, a + e).r + texture2D(noiT, b + e).r * .55 + texture2D(noiT, c + e * .4).r * 1.4, hz = texture2D(noiT, a + e.yx).r + texture2D(noiT, b + e.yx).r * .55 + texture2D(noiT, c + e.yx * .4).r * 1.4; return vec2(hx - h, hz - h); }
  #endif
  void main(){ vec2 p = vWp.xz, s = slope(p); float l = land(p / fogN + s * .012); vec3 n = normalize(vec3(-s.x * 1.9, 1., -s.y * 1.9)), v = normalize(cameraPosition - vWp); float fr = .03 + .97 * pow(1. - max(dot(n, v), 0.), 4.); float depth = 1. - smoothstep(.05, .56, l);
   vec3 deep = vec3(.004, .075, .105), mid = vec3(.012, .26, .27), sh = vec3(.09, .52, .44); vec3 c = mix(mix(sh, mid, smoothstep(0., .55, depth)), deep, smoothstep(.5, 1., depth)); c *= mix(.45, 1.15, max(dot(n, sunD), 0.)) * (sunC * .75 + .25);
   vec3 r = reflect(-v, n); vec3 sk = mix(vec3(.75, .72, .62), skyC, pow(max(r.y, 0.), .5)); c = mix(c, sk, fr * .62); float sp = pow(max(dot(r, sunD), 0.), 420.) * 26. + pow(max(dot(r, sunD), 0.), 60.) * .5; c += sunC * sp * (1. - night * .6);
   float wv = texture2D(noiT, p * .17 + s * .5).r; float band = sin(l * 34. - time * 1.1 + wv * 5.) * .5 + .5; float foam = smoothstep(.4, .54, l) * smoothstep(.86, 1.1, band * .8 + texture2D(noiT, p * .45 + s * 1.5 + time * .01).b * .42) * .7; foam += smoothstep(.525, .555, l + (wv - .5) * .035 + sin(time * .9 + wv * 6.) * .006) * .9; foam += smoothstep(.93, 1., texture2D(noiT, p * .09 + vec2(time * .006, 0.)).a) * .16 * depth; foam = clamp(foam, 0., 1.); c = mix(c, vec3(.9, .96, .93) * (sunC * .6 + .3), foam * .82);
   float al = max(mix(.34, .985, smoothstep(0., .72, depth)), max(foam * .85, fr)); gl_FragColor = vec4(c, al); ${VEIL} gl_FragColor.a = max(gl_FragColor.a, 1. - smoothstep(.1, .5, fv));
   #include <tonemapping_fragment>
   #include <encodings_fragment>
  }` });
/* ---------- soft sprites: smoke, fire, sparks, shade under feet, firelight ---------- */
function puffTex() { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); let s = 5; const r = () => (s = s * 16807 % 2147483647) / 2147483647; for (let i = 0; i < 46; i++) { const a = r() * 6.283, d = r() * 30, q = 12 + r() * 22, X = 64 + Math.cos(a) * d, Y = 64 + Math.sin(a) * d, g = x.createRadialGradient(X, Y, 0, X, Y, q); g.addColorStop(0, 'rgba(255,255,255,.17)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); } return new T3.CanvasTexture(c); }
class Sprites {
  constructor(scene, cap, add, flat) {
    const g = new T3.InstancedBufferGeometry(), q = new T3.PlaneGeometry(1, 1); g.index = q.index; g.attributes.position = q.attributes.position; g.attributes.uv = q.attributes.uv; this.p = new T3.InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.c = new T3.InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.p.setUsage(T3.DynamicDrawUsage); this.c.setUsage(T3.DynamicDrawUsage); g.setAttribute('ip', this.p); g.setAttribute('ic', this.c);
    this.m = new T3.Mesh(g, new T3.ShaderMaterial({ transparent: true, depthWrite: false, blending: add ? T3.AdditiveBlending : T3.NormalBlending, uniforms: { ...U, tx: { value: Sprites.tex || (Sprites.tex = puffTex()) } }, polygonOffset: !!flat, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: `attribute vec4 ip, ic; varying vec2 vU; varying vec4 vC; varying vec3 vWp; void main(){ vU = uv; vC = ic; vWp = ip.xyz; ${flat ? 'gl_Position = projectionMatrix * viewMatrix * vec4(ip.xyz + vec3(position.x, 0., -position.y) * ip.w, 1.);' : 'vec4 v = viewMatrix * vec4(ip.xyz, 1.); float a = ip.x * 7. + ip.z * 5.; v.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * ip.w; gl_Position = projectionMatrix * v;'} }`,
      fragmentShader: `uniform sampler2D tx, fogT; uniform float fogN; varying vec2 vU; varying vec4 vC; varying vec3 vWp; void main(){ float a = ${flat ? 'pow(max(0., 1. - length(vU - .5) * 2.), 1.4)' : 'texture2D(tx, vU).a'} * vC.a * smoothstep(.45, .9, texture2D(fogT, vWp.xz / fogN).r); gl_FragColor = vec4(vC.rgb, a);\n#include <tonemapping_fragment>\n#include <encodings_fragment>\n }` })); this.m.frustumCulled = false; this.m.renderOrder = flat ? 1 : 5; this.cap = cap; this.n = 0; scene.add(this.m);
  }
  add(x, y, z, s, r, g, b, a) { if (this.n >= this.cap) return; this.p.setXYZW(this.n, x, y, z, s); this.c.setXYZW(this.n, r, g, b, a); this.n++; }
  flush() { this.m.geometry.instanceCount = this.n; this.m.visible = this.n > 0; this.p.needsUpdate = this.c.needsUpdate = true; this.n = 0; }
}
/* ---------- the lens: bloom, soft edges, filmic colour ---------- */
class Lens {
  constructor(ren) { this.ren = ren; const gl = ren.getContext(); this.ok = ren.capabilities.isWebGL2 && !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')); this.cam = new T3.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.sc = new T3.Scene(); this.q = new T3.Mesh(new T3.PlaneGeometry(2, 2)); this.q.frustumCulled = false; this.sc.add(this.q); this.rt = [];
    const vs = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }', mk = (un, fs) => new T3.ShaderMaterial({ uniforms: un, vertexShader: vs, fragmentShader: 'varying vec2 u;' + fs, depthTest: false, depthWrite: false, toneMapped: false });
    this.blur = mk({ t: { value: null }, d: { value: new T3.Vector2() }, k: { value: 0 } }, 'uniform sampler2D t; uniform vec2 d; uniform float k; vec3 s(vec2 o){ vec3 c = texture2D(t, u + o).rgb; if (!(dot(c, vec3(1.)) < 1e4)) c = vec3(0.); c = min(c, vec3(12.)); return k > 0. ? max(c - k, 0.) : c; } void main(){ gl_FragColor = vec4(s(vec2(0.)) * .227 + (s(d * 1.385) + s(-d * 1.385)) * .3162 + (s(d * 3.231) + s(-d * 3.231)) * .0703, 1.); }');
    this.mix = mk({ t: { value: null }, b0: { value: null }, b1: { value: null }, b2: { value: null }, b3: { value: null }, expo: { value: 1 }, tilt: { value: 0 }, night: U.night, time: U.time, asp: { value: 1 } }, `uniform sampler2D t, b0, b1, b2, b3; uniform float expo, tilt, night, time, asp;
      vec3 aces(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
      void main(){ vec3 c = texture2D(t, u).rgb; float e = smoothstep(.2, .52, abs(u.y - .47)) * tilt; c = mix(c, texture2D(b0, u).rgb, e); c += texture2D(b1, u).rgb * .34 + texture2D(b2, u).rgb * .26 + texture2D(b3, u).rgb * .2; c *= expo; vec2 v = (u - .5) * vec2(min(asp, 1.4), 1.); c *= 1. - dot(v, v) * .42;
      c = aces(c * .92); float l = dot(c, vec3(.3, .59, .11)); c = mix(vec3(l), c, 1.1); c = mix(c, c * c * (3. - 2. * c), .1); c = mix(c, c * vec3(1.03, 1., .97), .6); c = max(c, 0.); c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.98, 78.23))) * 43758.5) - .5) / 255.; gl_FragColor = vec4(c, 1.); }`);
  }
  size(w, h) { this.rt.forEach(r => r.dispose()); const o = { type: T3.HalfFloatType, format: T3.RGBAFormat, minFilter: T3.LinearFilter, magFilter: T3.LinearFilter }; this.main = new T3.WebGLMultisampleRenderTarget(w, h, o); this.main.samples = Math.min(4, this.ren.capabilities.maxSamples || 4); const t = k => [0, 1].map(() => new T3.WebGLRenderTarget(Math.max(2, w / k | 0), Math.max(2, h / k | 0), { ...o, depthBuffer: false })); this.lv = [t(3), t(6), t(12), t(24)]; this.rt = [this.main, ...this.lv.flat()]; this.w = w; this.h = h; this.mix.uniforms.asp.value = w / h; }
  pass(m, to) { this.q.material = m; this.ren.setRenderTarget(to); this.ren.render(this.sc, this.cam); }
  render(scene, cam) {
    const r = this.ren, b = this.blur.uniforms; r.setRenderTarget(this.main); r.render(scene, cam); let src = this.main.texture; const sh = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    this.lv.forEach(([a, c], i) => { b.k.value = i === 1 ? 1.35 : 0; b.t.value = src; b.d.value.set(1.2 / a.width, 0); this.pass(this.blur, a); b.k.value = 0; b.t.value = a.texture; b.d.value.set(0, 1.2 / a.height); this.pass(this.blur, c); src = c.texture; });
    const m = this.mix.uniforms; m.t.value = this.main.texture; [m.b0, m.b1, m.b2, m.b3].forEach((q, i) => { q.value = this.lv[i][1].texture; }); this.pass(this.mix, null); r.shadowMap.autoUpdate = sh;
  }
}
/* ---------- time of day: morning, noon, golden hour, blue dusk with the fires lit ---------- */
const KEYS = [[0, [1, .78, .52], 1.75, [.62, .72, .86], .4, 0, [-19, 21, 12]], [.18, [1, .91, .77], 2.05, [.6, .8, 1], .46, 0, [-15, 30, 11]], [.5, [1, .87, .69], 2.05, [.6, .78, .98], .45, 0, [-17, 27, 9]], [.66, [1, .6, .31], 2.1, [.74, .66, .72], .36, .32, [-23, 15, 9]], [.78, [.6, .56, .82], .95, [.3, .42, .78], .34, 1, [-16, 24, 12]], [.92, [.58, .62, .9], .95, [.28, .42, .78], .34, 1, [-16, 26, 12]], [1, [1, .78, .52], 1.75, [.62, .72, .86], .4, 0, [-19, 21, 12]]];
function daylight(t) { t = ((t % 1) + 1) % 1; let i = 0; while (KEYS[i + 1][0] < t) i++; const a = KEYS[i], b = KEYS[i + 1]; let k = (t - a[0]) / (b[0] - a[0]); k = k * k * (3 - 2 * k); const m = (x, y) => Array.isArray(x) ? x.map((v, j) => v + (y[j] - v) * k) : x + (y - x) * k; return { sun: m(a[1], b[1]), pow: m(a[2], b[2]), sky: m(a[3], b[3]), amb: m(a[4], b[4]), night: m(a[5], b[5]), dir: m(a[6], b[6]) }; }
window.Gfx = { lite(on, list) { LITE = on; for (const m of [...mats, ...list]) plain(m); }, get isLite() { return LITE; }, U, material, sky, sea, Sprites, Lens, daylight, mats, noise };
})();
