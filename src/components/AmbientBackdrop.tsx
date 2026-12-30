import React from 'react';
import formNeuralBg from '../assets/images/form_neural_bg_1798560571877.jpg';

const PARTICLES: {
  left: string;
  top: string;
  size: string;
  delay: string;
  duration: string;
  color: string;
}[] = [
  { left: '8%', top: '18%', size: '3px', delay: '0s', duration: '9s', color: '#8B5CF6' },
  { left: '19%', top: '68%', size: '2px', delay: '1.8s', duration: '11s', color: '#3B82F6' },
  { left: '31%', top: '26%', size: '2px', delay: '3.2s', duration: '10s', color: '#A78BFA' },
  { left: '44%', top: '82%', size: '3px', delay: '0.6s', duration: '12s', color: '#3B82F6' },
  { left: '58%', top: '14%', size: '2px', delay: '2.4s', duration: '9.5s', color: '#8B5CF6' },
  { left: '67%', top: '48%', size: '2px', delay: '4.1s', duration: '13s', color: '#60A5FA' },
  { left: '78%', top: '22%', size: '3px', delay: '1.1s', duration: '10.5s', color: '#8B5CF6' },
  { left: '88%', top: '64%', size: '2px', delay: '2.9s', duration: '11.5s', color: '#3B82F6' },
  { left: '93%', top: '34%', size: '2px', delay: '0.3s', duration: '12.5s', color: '#A78BFA' },
  { left: '14%', top: '88%', size: '2px', delay: '3.7s', duration: '10s', color: '#8B5CF6' },
  { left: '52%', top: '56%', size: '2px', delay: '1.5s', duration: '14s', color: '#60A5FA' },
  { left: '73%', top: '86%', size: '2px', delay: '2.1s', duration: '11s', color: '#8B5CF6' },
];

export const AmbientBackdrop: React.FC = () => {
  return (
    <div
      className="pointer-events-none fixed inset-0 overflow-hidden z-0 bg-[#080B16]"
      aria-hidden="true"
    >
      {/* Existing custom AI neural-network background extended seamlessly across the entire app */}
      <div
        className="absolute inset-0 bg-cover bg-center bg-no-repeat scale-[1.01]"
        style={{ backgroundImage: `url(${formNeuralBg})` }}
      />
      {/* Balanced dark navy readability overlay keeping Midnight Intelligence tone across all screens */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 90% 80% at 55% 42%, rgba(8,11,22,0.68) 0%, rgba(8,11,22,0.74) 58%, rgba(8,11,22,0.82) 100%)',
        }}
      />

      {/* Slow-moving restrained purple & blue ambient washes (zero blur filter cost) */}
      <div
        className="animate-ambient-a absolute -top-44 left-[14%] w-[880px] h-[580px] rounded-full"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(139,92,246,0.18) 0%, rgba(139,92,246,0.06) 38%, transparent 72%)',
        }}
      />
      <div
        className="animate-ambient-b absolute bottom-[-200px] right-[-100px] w-[780px] h-[540px] rounded-full"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(59,130,246,0.18) 0%, rgba(59,130,246,0.07) 40%, transparent 72%)',
        }}
      />
      <div
        className="absolute top-[22%] right-[18%] w-[520px] h-[380px] rounded-full opacity-55"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(99,102,241,0.11) 0%, transparent 70%)',
        }}
      />

      {/* Subtle architectural hairline grid fading softly outward */}
      <div
        className="absolute inset-0 opacity-[0.035]"
        style={{
          backgroundImage:
            'linear-gradient(to right, #8B5CF6 1px, transparent 1px), linear-gradient(to bottom, #3B82F6 1px, transparent 1px)',
          backgroundSize: '56px 56px',
          maskImage:
            'radial-gradient(ellipse 68% 58% at 50% 35%, #000 0%, transparent 75%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 68% 58% at 50% 35%, #000 0%, transparent 75%)',
        }}
      />

      {/* Lightweight CSS floating particles (transform + opacity only) */}
      {PARTICLES.map((p, idx) => (
        <span
          key={idx}
          className="animate-particle absolute rounded-full"
          style={{
            left: p.left,
            top: p.top,
            width: p.size,
            height: p.size,
            backgroundColor: p.color,
            animationDelay: p.delay,
            animationDuration: p.duration,
          }}
        />
      ))}
    </div>
  );
};
