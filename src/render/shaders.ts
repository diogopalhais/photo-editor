const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler3D;
`;

/** Draws one triangle over the whole target. v_pos is 0–1 with the origin at the photo's top left. */
export const VERTEX = `#version 300 es
uniform bool u_toScreen;
out vec2 v_pos;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  v_pos = u_toScreen ? vec2(p.x, 1.0 - p.y) : p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/** Keeps only bright light. Stored as a square root, to keep precision in 8 bits. */
export const BRIGHT = `${HEAD}
uniform sampler2D u_source;
in vec2 v_pos;
out vec4 o;
void main() {
  vec4 s = texture(u_source, v_pos);
  vec3 c = mix(vec3(1.0), s.rgb, s.a);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  o = vec4(sqrt(c * smoothstep(0.5, 0.95, l)), 1.0);
}`;

export const BLUR = `${HEAD}
uniform sampler2D u_source;
uniform vec2 u_step;
in vec2 v_pos;
out vec4 o;
void main() {
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = -15; i <= 15; i++) {
    float w = exp(-float(i * i) / 50.0);
    vec3 c = texture(u_source, v_pos + float(i) * u_step).rgb;
    sum += c * c * w;
    total += w;
  }
  o = vec4(sqrt(sum / total), 1.0);
}`;

/** The full edit, in this order: edge blur, light and colour, halation, vignette, LUT, grain. */
export const DEVELOP = `${HEAD}
uniform sampler2D u_source;
uniform sampler2D u_glow;
uniform sampler2D u_wideGlow;
uniform sampler3D u_lut;
uniform mat3 u_view;        // output position -> photo position, both 0-1
uniform vec2 u_sourceSize;
uniform float u_pixel;      // photo pixels covered by one output pixel
uniform float u_lutSize;    // 0 = no LUT
uniform vec3 u_domainMin;
uniform vec3 u_domainMax;
uniform float u_strength;
uniform float u_grain;
uniform float u_grainColour; // 0 = grey grain
uniform float u_halation;
uniform bool u_adjust;
uniform float u_brightness, u_contrast, u_highlights, u_midtones, u_shadows, u_warmth, u_tint, u_saturation, u_vignette;
uniform float u_blurRadius; // edge blur in the corners, in photo pixels
uniform vec4 u_frame;       // crop inside the output: x, y, width, height
in vec2 v_pos;
out vec4 o;

vec3 toSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

vec3 whiteBalance() {
  vec3 gain = exp2(vec3(0.45 * u_warmth + 0.12 * u_tint, -0.25 * u_tint, -0.45 * u_warmth + 0.12 * u_tint));
  return gain / dot(gain, LUMA); // keeps the brightness of greys
}

// Moves a brightness from 0 to 1. Every step only bends the curve, so tones never change order.
float tone(float x) {
  x += u_shadows * (u_shadows > 0.0 ? 1.6 : 1.0) * x * (1.0 - x) * (1.0 - x);
  // Lower highlights also lower white, which brings back detail in very bright areas.
  x += u_highlights > 0.0 ? u_highlights * x * x * (1.0 - x) : u_highlights * 0.28 * smoothstep(0.4, 1.0, x);
  x = pow(x, exp2(-u_midtones));
  float g = exp2(u_contrast);
  return x < 0.5 ? 0.5 * pow(2.0 * x, g) : 1.0 - 0.5 * pow(2.0 * (1.0 - x), g);
}

vec3 adjust(vec3 c) {
  c *= exp2(u_brightness * 2.0) * whiteBalance();
  float l = dot(c, LUMA);
  float x = toSrgb(vec3(l)).r;
  float y = clamp(tone(x), 0.0, 1.0);
  float target = y <= 0.04045 ? y / 12.92 : pow((y + 0.055) / 1.055, 2.4);
  c *= (target + 1e-5) / (l + 1e-5);
  return max(mix(vec3(dot(c, LUMA)), c, 1.0 + u_saturation), 0.0);
}

vec3 photo(vec4 s) { return mix(vec3(1.0), s.rgb, s.a); }

// Averages points in a circle, like a lens that is out of focus. Each point reads a smaller copy of
// the photo that covers the gap to the next point, so the result is smooth.
vec3 blurred(vec2 uv, float radius) {
  const int COUNT = 48;
  float level = log2(max(u_pixel, radius * sqrt(3.14159 / float(COUNT))));
  vec3 sum = vec3(0.0);
  for (int i = 0; i < COUNT; i++) {
    float angle = float(i) * 2.39996;
    vec2 offset = sqrt((float(i) + 0.5) / float(COUNT)) * vec2(cos(angle), sin(angle));
    sum += photo(textureLod(u_source, uv + offset * radius / u_sourceSize, max(0.0, level)));
  }
  return sum / float(COUNT);
}

// Integer hash, so every GPU draws the same grain.
vec3 hash(ivec2 p) {
  uvec3 v = uvec3(uint(p.x), uint(p.y), 7u) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3(v & 0xffffu) / 65535.0 - 0.5;
}

vec3 noise(vec2 p) {
  ivec2 i = ivec2(floor(p));
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + ivec2(1, 0)), f.x), mix(hash(i + ivec2(0, 1)), hash(i + ivec2(1, 1)), f.x), f.y);
}

void main() {
  vec2 uv = (u_view * vec3(v_pos, 1.0)).xy;
  // 0 in the middle of the crop, and 1 in its corners
  float edge = length((v_pos - u_frame.xy) / u_frame.zw * 2.0 - 1.0) / sqrt(2.0);
  vec3 light = photo(texture(u_source, uv, -0.5));

  float radius = u_blurRadius * smoothstep(0.35, 1.0, edge);
  // A very small blur fades in, so there is no visible line where it starts.
  if (radius > 0.0) light = mix(light, blurred(uv, radius), smoothstep(0.0, 1.5 * u_pixel, radius));

  if (u_adjust) light = adjust(light);

  if (u_halation > 0.0) {
    // The glow follows the brightness control. Above 40, it gets much stronger and spreads wider.
    float extra = smoothstep(0.4, 1.0, u_halation);
    vec3 near = texture(u_glow, uv).rgb;
    vec3 wide = texture(u_wideGlow, uv).rgb;
    vec3 glow = near * near * (u_halation * 0.5 + extra * 1.3) + wide * wide * extra * 1.1;
    if (u_adjust) glow *= exp2(u_brightness * 2.0);
    float l = dot(light, LUMA);
    light += glow * vec3(1.0, 0.26, 0.06) * (1.0 - smoothstep(0.2, 0.9, l));
  }

  light *= exp2(-1.8 * u_vignette * smoothstep(0.3, 1.05, edge));

  vec3 c = toSrgb(light);
  if (u_lutSize > 0.0) {
    vec3 t = clamp((c - u_domainMin) / (u_domainMax - u_domainMin), 0.0, 1.0);
    vec3 graded = texture(u_lut, (t * (u_lutSize - 1.0) + 0.5) / u_lutSize).rgb;
    c = mix(c, clamp(graded, 0.0, 1.0), u_strength);
  }

  if (u_grain > 0.0) {
    // Grain has a fixed size on the photo. When one output pixel covers several grains, they average out.
    float cell = max(1.0, min(u_sourceSize.x, u_sourceSize.y) / 1600.0);
    vec2 p = uv * u_sourceSize / cell;
    float size = u_pixel / cell;
    vec3 fine = noise(p) / max(1.0, size);
    vec3 coarse = noise(mat2(0.8, -0.6, 0.6, 0.8) * p * 0.45 + 91.7) / max(1.0, size * 0.45);
    vec3 n = fine * 0.65 + coarse * 0.6;
    n = mix(vec3(dot(n, vec3(1.0 / 3.0)) * 1.6), n, u_grainColour);
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    c += n * u_grain * 0.2 * (0.12 + 0.88 * smoothstep(0.0, 0.3, l) * (1.0 - 0.75 * smoothstep(0.55, 1.0, l)));
  }
  o = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;
