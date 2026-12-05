export interface RobVoxLogoProps {
  className?: string;
  size?: number;
  variant?: 'badge' | 'mark';
  animateWaves?: boolean;
}

export function RobVoxLogo({
  className = '',
  size = 40,
  variant = 'badge',
  animateWaves,
}: RobVoxLogoProps) {
  void animateWaves;
  const bgClass = variant === 'badge' ? 'bg-[#020202]' : 'bg-transparent';

  return (
    <span
      className={`inline-flex items-center justify-center overflow-hidden ${bgClass} ${className}`.trim()}
      style={{ width: size, height: size }}
    >
      <img
        src="./logo-robvox.png"
        alt="RobVox"
        width={size}
        height={size}
        draggable={false}
        className="h-full w-full object-contain select-none"
      />
    </span>
  );
}

export default RobVoxLogo;