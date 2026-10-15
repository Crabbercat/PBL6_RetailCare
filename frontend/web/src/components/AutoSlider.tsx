import { Children, useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import './AutoSlider.css';

type AutoSliderProps = {
  children: ReactNode;
  label: string; // mô tả cho trình đọc màn hình, ví dụ "Best sellers"
  itemWidth?: string; // chiều rộng mỗi mục, ví dụ "250px" hoặc "min(250px, 72vw)"
  interval?: number; // thời gian giữa 2 lần trượt (ms)
};

export default function AutoSlider({
  children,
  label,
  itemWidth = '240px',
  interval = 3000,
}: AutoSliderProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const paused = useRef(false);
  const inView = useRef(true);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    // Người dùng bật "giảm chuyển động" thì không tự trượt
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    // Chỉ trượt khi slider đang nằm trong màn hình
    const observer = new IntersectionObserver(
      ([entry]) => {
        inView.current = entry.isIntersecting;
      },
      { threshold: 0.2 },
    );
    observer.observe(track);

    const timer = window.setInterval(() => {
      if (paused.current || !inView.current || document.hidden) return;

      const first = track.firstElementChild as HTMLElement | null;
      if (!first) return;

      const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
      const step = first.offsetWidth + gap; // trượt đúng 1 mục
      const atEnd = track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;

      if (atEnd) track.scrollTo({ left: 0, behavior: 'smooth' }); // hết dòng thì quay về đầu
      else track.scrollBy({ left: step, behavior: 'smooth' });
    }, interval);

    return () => {
      window.clearInterval(timer);
      observer.disconnect();
    };
  }, [interval]);

  const pause = () => {
    paused.current = true;
  };
  const resume = () => {
    paused.current = false;
  };
  // Trên điện thoại: chờ một nhịp sau khi người dùng vuốt xong mới tiếp tục
  const resumeLater = () => {
    window.setTimeout(resume, interval);
  };

  return (
    <div
      className="slider"
      role="region"
      aria-roledescription="carousel"
      aria-label={label}
      style={{ '--slide-w': itemWidth } as CSSProperties}
      onMouseEnter={pause}
      onMouseLeave={resume}
      onFocus={pause}
      onBlur={resume}
      onTouchStart={pause}
      onTouchEnd={resumeLater}
    >
      <div className="slider__track" ref={trackRef} tabIndex={0}>
        {Children.map(children, (child) => (
          <div className="slider__item">{child}</div>
        ))}
      </div>
    </div>
  );
}
