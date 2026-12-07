uniform vec3 uLitColor;
uniform vec3 uMidColor;
uniform vec3 uShadowColor;
uniform vec3 uInkColor;
uniform vec3 uLightDir;
uniform float uHatchScale;
uniform float uHatchStrength;
uniform float uRimInk;
uniform float uMidThreshold;
uniform float uShadowThreshold;

varying vec3 vWorldNormal;
varying vec3 vViewNormal;
varying vec3 vMvPos;
varying vec2 vUv;

// Anti-aliased pen stroke line function from a scalar coordinate
float penLine(float coord, float width) {
  float dist = abs(fract(coord - 0.5) - 0.5);
  float aa = max(fwidth(coord), 0.001);
  return 1.0 - smoothstep(width - aa, width + aa, dist);
}

void main() {
  vec3 Nw = normalize(vWorldNormal);
  vec3 Nv = normalize(vViewNormal);
  vec3 L = normalize(uLightDir);
  vec3 V = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(-vMvPos);

  // Diffuse cel bands with crisp, pen-ink step transitions
  float ndotl = dot(Nw, L);
  float litBand = smoothstep(uMidThreshold - 0.03, uMidThreshold + 0.03, ndotl);
  float midBand = smoothstep(uShadowThreshold - 0.03, uShadowThreshold + 0.03, ndotl);

  vec3 baseColor = mix(uShadowColor, uMidColor, midBand);
  baseColor = mix(baseColor, uLitColor, litBand);

  // Subtle screen-space diagonal pen hatching in shadow bands (matches hand-inked sketch shading)
  vec2 screenCoord = gl_FragCoord.xy / max(uHatchScale, 1.0);
  float diagA = screenCoord.x * 0.78 + screenCoord.y * 0.62;
  float diagB = screenCoord.x * 0.62 - screenCoord.y * 0.78;

  float primaryHatch = penLine(diagA, 0.12);
  float crossHatch = penLine(diagB, 0.10);

  float midShadowMask = (1.0 - litBand) * smoothstep(uMidThreshold + 0.02, uShadowThreshold - 0.12, ndotl);
  float deepShadowMask = 1.0 - smoothstep(uShadowThreshold - 0.34, uShadowThreshold - 0.05, ndotl);

  float hatchInk = clamp(
    primaryHatch * midShadowMask * 0.52 + crossHatch * deepShadowMask * 0.65,
    0.0,
    1.0
  ) * uHatchStrength;

  vec3 color = mix(baseColor, uInkColor, hatchInk);

  // Crisp grazing-angle ink rim for sharp pen-drawn contour definition
  if (uRimInk > 0.001) {
    float ndotv = clamp(dot(Nv, V), 0.0, 1.0);
    float rim = 1.0 - smoothstep(0.12, 0.21, ndotv);
    color = mix(color, uInkColor, rim * uRimInk);
  }

  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
}
