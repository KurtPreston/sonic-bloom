#include <common>
#include <skinning_pars_vertex>

varying vec3 vWorldNormal;
varying vec3 vViewNormal;
varying vec3 vMvPos;
varying vec2 vUv;

void main() {
  vUv = uv;

  // Compute skinned or static object-space normal and position
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>

  vec4 worldPosition = modelMatrix * vec4(transformed, 1.0);
  vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
  vViewNormal = normalize(normalMatrix * objectNormal);

  vec4 mvPosition = viewMatrix * worldPosition;
  vMvPos = mvPosition.xyz;
  gl_Position = projectionMatrix * mvPosition;
}
