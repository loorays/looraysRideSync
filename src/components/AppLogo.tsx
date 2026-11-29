import { useId } from 'react';

interface AppLogoProps {
  className?: string;
}

export function AppLogo({ className = 'w-7 h-7' }: AppLogoProps) {
  const gradId = useId();

  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF6B2B" />
          <stop offset="50%" stopColor="#FC4C02" />
          <stop offset="100%" stopColor="#DD3800" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8.5" fill={`url(#${gradId})`} />
      <path
        d="M23.2 14.4A7.6 7.6 0 1 0 21.4 21.4"
        stroke="white"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <path
        d="M12.6 18.2L16 12.2L19.4 18.2"
        stroke="white"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
