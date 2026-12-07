#include <common>
#include <skinning_pars_vertex>

uniform float uOutlineWidth;

void main() {
  // Compute skinned or static object-space normal and position
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>

  // Extrude outward along the smoothed normal for uniform pen-like silhouette thickness
  vec3 extruded = transformed + normalize(objectNormal) * uOutlineWidth;
  vec4 mvPosition = modelViewMatrix * vec4(extruded, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}
