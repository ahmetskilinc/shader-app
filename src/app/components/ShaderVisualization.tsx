"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import * as dat from "dat.gui";

const vertexShader = `
void main() {
  gl_Position = vec4(position, 1.0);
}
`;

const fragmentShader = `
#ifdef GL_ES
precision mediump float;
#endif

uniform vec2 u_resolution;
uniform float u_time;

uniform float freq;
uniform float sharpness;
uniform float amplitude;
uniform float waveWidthMod;
uniform float offsetX;

uniform float localWarpIntensity;
uniform float localWarpFreqX;
uniform float localWarpFreqY;
uniform vec2 warpDirection;

uniform vec3 gradBlack;
uniform vec3 gradRed;
uniform vec3 gradOrange;
uniform vec3 gradCream;
uniform vec3 gradTeal;

uniform float gradBlackRed;
uniform float gradRedOrange;
uniform float gradOrangeCream;
uniform float gradCreamTeal;
uniform float gradTealOut;

float fastTanh(float x) {
    return clamp(x * (27.0 + x * x) / (27.0 + 9.0 * x * x), -1.0, 1.0);
}

float modulatedSquareWave(float x, float freq, float sharpness, float widthMod) {
    float mod = 1.0 + sin(x * freq * 0.5) * widthMod;
    return fastTanh(sin(x * freq * mod) * sharpness);
}

vec2 localWarp(vec2 uv, float intensity, float freqX, float freqY) {
    float warpX = (freqX > 0.0) ? sin(uv.y * freqX) * intensity * 0.5 : 0.0;
    float warpY = (freqY > 0.0) ? sin(uv.x * freqY) * intensity * 0.4 : 0.0;
    uv.x += warpX;
    uv.y += warpY;
    return uv;
}

vec3 gradient(float y) {
    y = -y;

    float blackRed     = smoothstep(-0.75, gradBlackRed, y);
    float redOrange    = smoothstep(gradBlackRed, gradRedOrange, y);
    float orangeCream  = smoothstep(gradRedOrange, gradOrangeCream, y);
    float creamTeal    = smoothstep(gradOrangeCream, gradCreamTeal, y);
    float tealOut      = smoothstep(gradCreamTeal, gradTealOut, y);

    vec3 c1 = mix(gradBlack, gradRed, blackRed);
    vec3 c2 = mix(c1, gradOrange, redOrange);
    vec3 c3 = mix(c2, gradCream, orangeCream);
    vec3 c4 = mix(c3, gradTeal, creamTeal);
    vec3 final = mix(c4, gradBlack, tealOut);

    return final;
}

float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}

void main() {
    vec2 fragCoord = gl_FragCoord.xy;

    vec2 uv = fragCoord / u_resolution;
    uv = uv * 2.0 - 1.0;
    uv.x *= u_resolution.x / u_resolution.y;
    uv.x += offsetX;

    float animatedWarpIntensity = localWarpIntensity + 0.12 * sin(u_time * 0.9);
    float animatedWaveWidth     = waveWidthMod + 0.25 * sin(u_time * 0.3 + 3.14);

    vec2 dir = normalize(warpDirection);
    float diag = dot(uv, dir);
    float wave = modulatedSquareWave(diag, freq, sharpness, animatedWaveWidth);
    vec2 warpedUV = uv + dir * wave * amplitude;

    warpedUV = localWarp(warpedUV, animatedWarpIntensity, localWarpFreqX, localWarpFreqY);

    vec3 color = gradient(warpedUV.y);

    float grainSeed = fract(u_time * 1000.0);
    float grain = hash12(fragCoord + grainSeed);
    grain = grain * 2.0 - 1.0;
    grain *= 0.08;
    color += grain;

    vec2 normUV = fragCoord / u_resolution;
    vec2 feather = smoothstep(0.0, 0.15, normUV) * smoothstep(0.0, 0.15, 1.0 - normUV);
    float edgeMask = feather.x * feather.y;
    color *= edgeMask;

    gl_FragColor = vec4(color, 1.0);
}
`;

export default function ShaderVisualization() {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const guiRef = useRef<dat.GUI | null>(null);
  const animationIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!containerRef.current) return;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
    });
    renderer.setClearColor(0x222222);
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    containerRef.current.innerHTML = "";
    containerRef.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const scene = new THREE.Scene();

    const uniforms = {
      u_time: { value: 0.0 },
      u_resolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
      freq: { value: 6.0 },
      sharpness: { value: 8.0 },
      amplitude: { value: 0.18 },
      waveWidthMod: { value: 0.5 },
      offsetX: { value: 0.0 },
      localWarpIntensity: { value: 0.3 },
      localWarpFreqX: { value: 0.0 },
      localWarpFreqY: { value: 1.0 },
      warpDirection: { value: new THREE.Vector2(1.0, -1.0) },

      gradBlack: { value: new THREE.Color(0x000000) },
      gradRed: { value: new THREE.Color(0x330d03) },
      gradOrange: { value: new THREE.Color(0xf35a0d) },
      gradCream: { value: new THREE.Color(0xfff2d9) },
      gradTeal: { value: new THREE.Color(0x99f2ff) },

      gradBlackRed: { value: -0.6 },
      gradRedOrange: { value: -0.3 },
      gradOrangeCream: { value: 0.2 },
      gradCreamTeal: { value: 0.8 },
      gradTealOut: { value: 1.3 },
    };

    const geometry = new THREE.PlaneGeometry(2, 2);
    const material = new THREE.ShaderMaterial({
      uniforms: uniforms,
      vertexShader: vertexShader,
      fragmentShader: fragmentShader,
    });
    const mesh = new THREE.Mesh(geometry, material);
    scene.add(mesh);

    const gui = new dat.GUI();
    guiRef.current = gui;

    gui.add(uniforms.freq, "value", 1.0, 20.0).name("Frequency");
    gui.add(uniforms.sharpness, "value", 1.0, 50.0).name("Sharpness");
    gui.add(uniforms.amplitude, "value", 0.0, 5.0).name("Amplitude");
    gui.add(uniforms.waveWidthMod, "value", 0.0, 2.0).name("Wave Width Mod");
    gui.add(uniforms.offsetX, "value", -10.0, 10.0).name("Offset X");
    gui.add(uniforms.localWarpIntensity, "value", 0.0, 20.0).name("Local Warp Intensity");
    gui.add(uniforms.localWarpFreqY, "value", 0.0, 10.0).name("Local Warp Freq Y");

    const warpDirFolder = gui.addFolder("Warp Direction");
    warpDirFolder.add(uniforms.warpDirection.value, "x", -2.0, 2.0).name("X");
    warpDirFolder.add(uniforms.warpDirection.value, "y", -2.0, 2.0).name("Y");
    warpDirFolder.open();

    const gradFolder = gui.addFolder("Gradient Colors");
    gradFolder.addColor({ Black: "#000000" }, "Black").onChange((v: string) => uniforms.gradBlack.value.set(v));
    gradFolder.addColor({ Red: "#330d03" }, "Red").onChange((v: string) => uniforms.gradRed.value.set(v));
    gradFolder.addColor({ Orange: "#f35a0d" }, "Orange").onChange((v: string) => uniforms.gradOrange.value.set(v));
    gradFolder.addColor({ Cream: "#fff2d9" }, "Cream").onChange((v: string) => uniforms.gradCream.value.set(v));
    gradFolder.addColor({ Teal: "#99f2ff" }, "Teal").onChange((v: string) => uniforms.gradTeal.value.set(v));
    gradFolder.open();

    const gradStops = gui.addFolder("Gradient Stops");
    gradStops.add(uniforms.gradBlackRed, "value", -1.0, 0.0).name("Black→Red");
    gradStops.add(uniforms.gradRedOrange, "value", -1.0, 0.5).name("Red→Orange");
    gradStops.add(uniforms.gradOrangeCream, "value", -0.5, 1.0).name("Orange→Cream");
    gradStops.add(uniforms.gradCreamTeal, "value", 0.0, 1.5).name("Cream→Teal");
    gradStops.add(uniforms.gradTealOut, "value", 0.5, 2.0).name("Teal→Out");
    gradStops.open();

    const handleResize = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      renderer.setSize(width, height);
      uniforms.u_resolution.value.set(width, height);
    };

    window.addEventListener("resize", handleResize);

    // Call handleResize immediately to ensure proper initialization
    handleResize();

    const animate = () => {
      animationIdRef.current = requestAnimationFrame(animate);
      uniforms.u_time.value = performance.now() / 1000;
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      window.removeEventListener("resize", handleResize);
      if (animationIdRef.current) {
        cancelAnimationFrame(animationIdRef.current);
      }
      if (guiRef.current) {
        guiRef.current.destroy();
      }
      if (rendererRef.current) {
        rendererRef.current.dispose();
        geometry.dispose();
        material.dispose();
      }
      if (containerRef.current && renderer.domElement) {
        containerRef.current.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      id="container"
      className="fixed inset-0 w-full h-full"
      style={{ position: "fixed", top: 0, left: 0, width: "100%", height: "100%" }}
    />
  );
}
