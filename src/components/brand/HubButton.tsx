import { Link } from 'react-router-dom';
import { ArrowRight, type LucideIcon } from 'lucide-react';

interface HubButtonProps {
  to: string;
  icon: LucideIcon;
  tone: 'blue' | 'yellow' | 'red';
  children: string;
  className?: string;
}

/** Big pill in a logo colour. On hover the icon's circle grows to fill the
 *  whole button (styles: .hub-btn in index.css). */
export default function HubButton({ to, icon: Icon, tone, children, className = '' }: HubButtonProps): JSX.Element {
  return (
    <Link to={to} className={`hub-btn hub-btn-${tone} ${className}`}>
      <span className="hub-btn-dot"><Icon aria-hidden="true" /></span>
      <span className="flex-1">{children}</span>
      <ArrowRight className="hub-btn-arrow" aria-hidden="true" />
    </Link>
  );
}
