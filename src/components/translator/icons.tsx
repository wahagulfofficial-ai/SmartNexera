const Icon = ({ d, size = 20 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
export const Mic = () => <Icon size={34} d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11a7 7 0 0 0 14 0M12 18v3" />;
export const Play = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" /></svg>;
export const Pause = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z" /></svg>;
export const Stop = ({ size = 20 }: { size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2.5" /></svg>;
export const Copy = () => <Icon d="M9 9h11v11H9zM5 15H4V4h11v1" />;
export const Check = () => <Icon d="M5 12.5l4.5 4.5L19 7.5" />;
export const Share = () => <Icon d="M12 15V3M8 7l4-4 4 4M5 12v8h14v-8" />;
export const Sound = ({ on }: { on: boolean }) => <Icon d={on ? "M4 9v6h4l5 4V5L8 9H4ZM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" : "M4 9v6h4l5 4V5L8 9H4ZM17 9.5l5 5M22 9.5l-5 5"} />;
export const Chat = () => <Icon d="M4 5h16v11H9l-5 4z" />;
export const Trash = () => <Icon d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />;
export const Down = () => <Icon size={16} d="M6 9l6 6 6-6" />;
