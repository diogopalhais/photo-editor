import type { Cube } from '../looks/cube.ts';
import { ADJUSTMENTS, type Adjust, isNeutral, NEUTRAL } from './adjust.ts';
import { BLUR, BRIGHT, DEVELOP, VERTEX } from './shaders.ts';

/** Everything the shader needs to draw the photo. Strength, grain and halation go from 0 to 1. */
export interface Develop {
  cube: Cube | null;
  strength: number;
  grain: number;
  /** Grain and halation without colour, for black and white looks. */
  mono: boolean;
  halation: number;
  /** Light, colour and edges. Omit it for no change. */
  adjust?: Adjust;
  /** Where the crop is inside the output, for the vignette and the edge blur. Omit it when the output is the crop. */
  frame?: { x: number; y: number; w: number; h: number };
  /** Column-major 3x3 matrix from output position to photo position. */
  view: readonly number[];
  /** Photo pixels across the output width. */
  viewWidth: number;
}

export const FULL_VIEW = [1, 0, 0, 0, 1, 0, 0, 0, 1] as const;
const GLOW_SIDE = 512;
const WIDE_GLOW_SIDE = 128;
/** Largest edge blur, as a part of the short side of the crop. */
const MAX_BLUR = 0.035;

interface Program {
  use(): void;
  at(name: string): WebGLUniformLocation | null;
}

interface Target {
  framebuffer: WebGLFramebuffer;
  texture: WebGLTexture;
}

/** Draws edits with WebGL2. The preview and the export use the same shader, so they match. */
export class Renderer {
  readonly maxSide: number;
  private readonly gl: WebGL2RenderingContext;
  private readonly canvas: HTMLCanvasElement;
  private readonly bright: Program;
  private readonly blur: Program;
  private readonly develop: Program;
  /** Format of the glow. 16 bits keep a wide, faint glow smooth. Some devices can only draw to 8 bits. */
  private readonly glowFormat: number;
  private readonly luts = new Map<Cube, WebGLTexture>();
  private source: WebGLTexture | null = null;
  private glow: WebGLTexture | null = null;
  private wideGlow: WebGLTexture | null = null;
  private width = 0;
  private height = 0;

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
    if (!gl) throw new Error('This browser does not support WebGL2, which the editor needs.');
    this.gl = gl;
    this.canvas = canvas;
    this.maxSide = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
    const wide = gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float');
    this.glowFormat = wide ? gl.RGBA16F : gl.RGBA8;
    this.bright = this.compile(BRIGHT);
    this.blur = this.compile(BLUR);
    this.develop = this.compile(DEVELOP);
    gl.bindVertexArray(gl.createVertexArray());
    gl.disable(gl.DITHER);
  }

  setPhoto(photo: ImageBitmap): void {
    const { gl } = this;
    if (this.source) gl.deleteTexture(this.source);
    if (this.glow) gl.deleteTexture(this.glow);
    if (this.wideGlow) gl.deleteTexture(this.wideGlow);
    this.width = photo.width;
    this.height = photo.height;

    this.source = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.source);
    while (gl.getError() !== gl.NO_ERROR); // clear old errors, so the check below is about this photo
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, photo);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.filter(gl.LINEAR_MIPMAP_LINEAR);
    if (gl.getError() !== gl.NO_ERROR) throw new Error('This photo is too large for this device.');
    this.glow = this.makeGlow(GLOW_SIDE);
    this.wideGlow = this.makeGlow(WIDE_GLOW_SIDE);
  }

  /** Draws to the visible canvas. */
  draw(edit: Develop, width: number, height: number): void {
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
    this.run(edit, width, height, true);
  }

  /** Draws off screen and returns the pixels, top row first. */
  read(edit: Develop, width: number, height: number): ImageData {
    const { gl } = this;
    const target = this.makeTarget(width, height);
    try {
      this.run(edit, width, height, false);
      const image = new ImageData(width, height);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(image.data.buffer));
      return image;
    } finally {
      this.free(target, true);
    }
  }

  private run(edit: Develop, width: number, height: number, toScreen: boolean): void {
    if (!this.source || !this.glow) return;
    const { gl, develop: p } = this;
    p.use();
    gl.viewport(0, 0, width, height);
    this.bind(0, gl.TEXTURE_2D, this.source, p.at('u_source'));
    this.bind(1, gl.TEXTURE_2D, this.glow, p.at('u_glow'));
    // The 3D sampler always needs its own texture unit, also when there is no LUT.
    this.bind(2, gl.TEXTURE_3D, edit.cube ? this.lut(edit.cube) : null, p.at('u_lut'));
    this.bind(3, gl.TEXTURE_2D, this.wideGlow, p.at('u_wideGlow'));
    const adjust = edit.adjust ?? NEUTRAL;
    gl.uniform1i(p.at('u_adjust'), isNeutral(adjust) ? 0 : 1);
    for (const [id] of ADJUSTMENTS) gl.uniform1f(p.at(`u_${id}`), adjust[id] / 100);
    const { x, y, w, h } = edit.frame ?? { x: 0, y: 0, w: 1, h: 1 };
    gl.uniform4f(p.at('u_frame'), x, y, w, h);
    const shortSide = edit.viewWidth * Math.min(w, (h * height) / width);
    gl.uniform1f(p.at('u_blurRadius'), (adjust.blur / 100) * MAX_BLUR * shortSide);
    gl.uniform1i(p.at('u_toScreen'), toScreen ? 1 : 0);
    gl.uniformMatrix3fv(p.at('u_view'), false, edit.view as number[]);
    gl.uniform2f(p.at('u_sourceSize'), this.width, this.height);
    gl.uniform1f(p.at('u_pixel'), edit.viewWidth / width);
    gl.uniform1f(p.at('u_lutSize'), edit.cube?.size ?? 0);
    gl.uniform3fv(p.at('u_domainMin'), edit.cube?.domainMin ?? [0, 0, 0]);
    gl.uniform3fv(p.at('u_domainMax'), edit.cube?.domainMax ?? [1, 1, 1]);
    gl.uniform1f(p.at('u_strength'), edit.strength);
    gl.uniform1f(p.at('u_grain'), edit.grain);
    gl.uniform1i(p.at('u_mono'), edit.mono ? 1 : 0);
    gl.uniform1f(p.at('u_halation'), edit.halation);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** The glow has a fixed small size, so it looks the same at every output size. A smaller side gives a wider glow. */
  private makeGlow(side: number): WebGLTexture {
    const { gl } = this;
    const k = side / Math.max(this.width, this.height);
    const w = Math.max(1, Math.round(this.width * k));
    const h = Math.max(1, Math.round(this.height * k));
    const pass = (program: Program, input: WebGLTexture | null, dx = 0, dy = 0) => {
      const target = this.makeTarget(w, h, this.glowFormat);
      program.use();
      gl.viewport(0, 0, w, h);
      this.bind(0, gl.TEXTURE_2D, input, program.at('u_source'));
      gl.uniform1i(program.at('u_toScreen'), 0);
      gl.uniform2f(program.at('u_step'), dx, dy);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return target;
    };
    const a = pass(this.bright, this.source);
    const b = pass(this.blur, a.texture, 1 / w, 0);
    const c = pass(this.blur, b.texture, 0, 1 / h);
    this.free(a, true);
    this.free(b, true);
    this.free(c, false);
    return c.texture;
  }

  private lut(cube: Cube): WebGLTexture {
    const { gl } = this;
    const known = this.luts.get(cube);
    if (known) return known;
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_3D, texture);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB16F, cube.size, cube.size, cube.size, 0, gl.RGB, gl.FLOAT, cube.data);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
      gl.texParameteri(gl.TEXTURE_3D, side, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.luts.set(cube, texture);
    return texture;
  }

  private makeTarget(width: number, height: number, format: number = this.gl.RGBA8): Target {
    const { gl } = this;
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
    this.filter(gl.LINEAR);
    const framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    const target = { framebuffer, texture };
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      this.free(target, true);
      throw new Error('There is not enough graphics memory for this size. Choose a smaller size.');
    }
    return target;
  }

  private free(target: Target, withTexture: boolean): void {
    this.gl.deleteFramebuffer(target.framebuffer);
    if (withTexture) this.gl.deleteTexture(target.texture);
  }

  private filter(min: number): void {
    const { gl } = this;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }

  private bind(unit: number, kind: number, texture: WebGLTexture | null, at: WebGLUniformLocation | null): void {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(kind, texture);
    this.gl.uniform1i(at, unit);
  }

  private compile(fragment: string): Program {
    const { gl } = this;
    const program = gl.createProgram();
    for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost())
        throw new Error(`Shader error: ${gl.getShaderInfoLog(shader)}`);
    }
    gl.linkProgram(program);
    const places = new Map<string, WebGLUniformLocation | null>();
    return {
      use: () => gl.useProgram(program),
      at: (name) => {
        if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
        return places.get(name) ?? null;
      },
    };
  }
}
