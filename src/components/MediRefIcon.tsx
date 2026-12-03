import React from 'react';

interface MediRefIconProps {
  size?: number;
  animate?: boolean;
  className?: string;
}

export const MediRefIcon: React.FC<MediRefIconProps> = ({
  size = 48,
  animate = false,
  className = '',
}) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 100 100"
      width={size}
      height={size}
      role="img"
      aria-label="أيقونة MediRef AR"
      className={`shrink-0 block ${className}`}
    >
      <rect width="100" height="100" rx="22" fill="#00695C" />
      <path
        d="M15 15 H29 L50 44 L71 15 H85 V67 H72 V34 L50 62 L28 34 V67 H15 Z"
        fill="#FFFFFF"
      />
      {animate ? (
        <>
          <path
            d="M0 82 L26 82 L31 78 L36 82 L42 82 L45 86 L50 71 L55 90 L59 82 L66 82 L71 77 L76 82 L100 82"
            fill="none"
            stroke="#FFFFFF"
            strokeOpacity="0.3"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M0 82 L26 82 L31 78 L36 82 L42 82 L45 86 L50 71 L55 90 L59 82 L66 82 L71 77 L76 82 L100 82"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="ecg-animate-path"
          />
        </>
      ) : (
        <path
          d="M0 82 L26 82 L31 78 L36 82 L42 82 L45 86 L50 71 L55 90 L59 82 L66 82 L71 77 L76 82 L100 82"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
};
