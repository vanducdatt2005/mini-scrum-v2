import React, { useEffect, useRef } from 'react';

/**
 * Confetti Component (Canvas based, lightweight & zero dependency)
 * AC1: Phun pháo giấy trong đúng 2s khi đạt đồng thuận
 * AC2: Tôn trọng cấu hình tắt animation trong Cài đặt (app_disable_animations)
 */
export default function Confetti({ active = false, duration = 2000, onComplete }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    // AC2: Kiểm tra tùy chọn tắt animation trong cài đặt
    const disableAnimations = localStorage.getItem('app_disable_animations') === 'true';
    if (!active || disableAnimations) {
      if (active && onComplete) onComplete();
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const handleResize = () => {
      if (canvasRef.current) {
        width = canvasRef.current.width = window.innerWidth;
        height = canvasRef.current.height = window.innerHeight;
      }
    };
    window.addEventListener('resize', handleResize);

    // Bảng màu rực rỡ phong cách Scrum vui vẻ
    const colors = [
      '#6366F1', '#8B5CF6', '#EC4899', '#F43F5E',
      '#F59E0B', '#10B981', '#3B82F6', '#14B8A6',
      '#FCD34D', '#A78BFA'
    ];

    const particleCount = 100;
    const particles = [];

    for (let i = 0; i < particleCount; i++) {
      particles.push({
        x: width * 0.5 + (Math.random() - 0.5) * (width * 0.4),
        y: height * 0.2 + (Math.random() - 0.5) * 100,
        w: Math.random() * 9 + 6,
        h: Math.random() * 5 + 4,
        color: colors[Math.floor(Math.random() * colors.length)],
        vx: (Math.random() - 0.5) * 14,
        vy: -(Math.random() * 8 + 4),
        gravity: 0.35 + Math.random() * 0.15,
        rotation: Math.random() * 360,
        vRot: (Math.random() - 0.5) * 12,
        opacity: 1
      });
    }

    const startTime = performance.now();
    let animId;

    const render = (now) => {
      const elapsed = now - startTime;
      ctx.clearRect(0, 0, width, height);

      // Bắt đầu fade out trong 400ms cuối của chu kỳ 2s
      const remaining = duration - elapsed;
      const globalOpacity = remaining < 400 ? Math.max(0, remaining / 400) : 1;

      particles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.gravity;
        p.vx *= 0.98;
        p.rotation += p.vRot;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rotation * Math.PI) / 180);
        ctx.globalAlpha = p.opacity * globalOpacity;
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      });

      if (elapsed < duration) {
        animId = requestAnimationFrame(render);
      } else {
        ctx.clearRect(0, 0, width, height);
        if (onComplete) onComplete();
      }
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
    };
  }, [active, duration, onComplete]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 pointer-events-none z-[9999]"
      style={{ width: '100vw', height: '100vh' }}
    />
  );
}
