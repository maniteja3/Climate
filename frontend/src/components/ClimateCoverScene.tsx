import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { ClimatePoint } from '../types';

type ClimateCoverSceneProps = {
  points: ClimatePoint[];
};

export function ClimateCoverScene({ points }: ClimateCoverSceneProps) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    } catch {
      return;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(0, 2.6, 12);
    camera.lookAt(0, 0, 0);

    const climateTrace = new THREE.Group();
    scene.add(climateTrace);

    const grid = new THREE.GridHelper(14, 28, 0x5b9b86, 0x294b44);
    grid.position.y = -2.4;
    grid.material.transparent = true;
    grid.material.opacity = 0.3;
    climateTrace.add(grid);

    const observations = points
      .filter((point) => Number.isFinite(point.temperature) && Number.isFinite(point.precipitation) && Number.isFinite(point.wind_speed))
      .slice(-150);

    if (observations.length > 1) {
      const temperatures = observations.map((point) => point.temperature);
      const precipitation = observations.map((point) => point.precipitation);
      const windSpeeds = observations.map((point) => point.wind_speed);
      const extent = (values: number[]) => [Math.min(...values), Math.max(...values)] as const;
      const [tempMin, tempMax] = extent(temperatures);
      const [precipMin, precipMax] = extent(precipitation);
      const [windMin, windMax] = extent(windSpeeds);
      const normalize = (value: number, min: number, max: number) => max > min ? (value - min) / (max - min) : 0.5;
      const positions: number[] = [];
      const colors: number[] = [];

      observations.forEach((point, index) => {
        const progress = index / (observations.length - 1);
        positions.push(
          (progress - 0.5) * 11,
          (normalize(point.precipitation, precipMin, precipMax) - 0.5) * 3.4,
          (normalize(point.temperature, tempMin, tempMax) - 0.5) * 4.8,
        );
        const windRatio = normalize(point.wind_speed, windMin, windMax);
        const color = new THREE.Color().setHSL(0.46 - windRatio * 0.2, 0.72, 0.56);
        colors.push(color.r, color.g, color.b);
      });

      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      climateTrace.add(new THREE.Line(geometry, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.72 })));
      climateTrace.add(new THREE.Points(geometry, new THREE.PointsMaterial({ vertexColors: true, size: 0.075, sizeAttenuation: true })));
    } else {
      const globeRadius = 2.15;
      const globeGeometry = new THREE.SphereGeometry(globeRadius, 28, 20);
      const wireframe = new THREE.WireframeGeometry(globeGeometry);
      globeGeometry.dispose();
      const globeMaterial = new THREE.LineBasicMaterial({ color: 0x83c9a4, transparent: true, opacity: 0.42 });
      const globe = new THREE.LineSegments(wireframe, globeMaterial);
      globe.position.set(2.5, 0.2, 0);
      climateTrace.add(globe);

      for (const latitude of [-0.9, -0.45, 0, 0.45, 0.9]) {
        const radius = globeRadius * Math.cos(latitude);
        const parallel = new THREE.Mesh(
          new THREE.TorusGeometry(radius, 0.008, 3, 96),
          new THREE.MeshBasicMaterial({ color: 0xb2e4bd, transparent: true, opacity: 0.38 }),
        );
        parallel.position.set(2.5, 0.2 + globeRadius * Math.sin(latitude), 0);
        parallel.rotation.x = Math.PI / 2;
        climateTrace.add(parallel);
      }
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x071410, 0);
    host.appendChild(renderer.domElement);

    const resize = () => {
      const { width, height } = host.getBoundingClientRect();
      if (!width || !height) return;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(host);
    resize();

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frameId = 0;
    const render = () => {
      if (!reducedMotion) climateTrace.rotation.y += 0.0014;
      renderer.render(scene, camera);
      if (!reducedMotion) frameId = window.requestAnimationFrame(render);
    };
    render();

    return () => {
      window.cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      climateTrace.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => material.dispose());
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [points]);

  return <div className="climate-cover-scene" ref={hostRef} />;
}