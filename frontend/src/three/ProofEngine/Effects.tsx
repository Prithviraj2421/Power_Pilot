import { EffectComposer, Bloom } from '@react-three/postprocessing';

/** Bloom on the glowing rings and kept particles. High tier, dark theme only. */
export default function Effects() {
  return (
    <EffectComposer multisampling={0}>
      <Bloom intensity={0.55} luminanceThreshold={0.25} luminanceSmoothing={0.2} mipmapBlur />
    </EffectComposer>
  );
}
