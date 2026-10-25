import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import { engineState } from './engineState';

gsap.registerPlugin(ScrollTrigger, useGSAP);

/**
 * Connects the page to the scene without pinning anything: each `[data-scene]` section tells the scene which scene is on screen, the whole
 * page drives a 0-1 progress, and the scene stops drawing once `[data-scenes-end]` is reached. Only mounted on the 3D tiers (never under
 * reduced motion), and it changes no layout, so removing it leaves a normal scrolling page.
 */
export default function ScrollDriver() {
  useGSAP(() => {
    const sections = gsap.utils.toArray<HTMLElement>('[data-scene]');
    for (const section of sections) {
      ScrollTrigger.create({
        trigger: section,
        start: 'top 55%',
        end: 'bottom 45%',
        onToggle: (self) => {
          if (self.isActive) {
            engineState.scene = Number(section.dataset.scene);
            sections.forEach((s) => s.toggleAttribute('data-active', s === section));
          }
        },
      });
    }

    ScrollTrigger.create({
      trigger: document.body,
      start: 'top top',
      end: 'bottom bottom',
      onUpdate: (self) => {
        engineState.progress = self.progress;
      },
    });

    const end = document.querySelector<HTMLElement>('[data-scenes-end]');
    if (end) {
      ScrollTrigger.create({
        trigger: end,
        start: 'top 80%',
        onToggle: (self) => {
          engineState.active = !self.isActive;
        },
      });
    }

    return () => {
      engineState.scene = 0;
      engineState.active = true;
    };
  }, []);

  return null;
}
