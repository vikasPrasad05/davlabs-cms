import { useEffect, useRef, type ReactNode } from 'react';

interface WinDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  maxWidth?: string;
  children: ReactNode;
}

export function WinDialog({ open, onClose, title, maxWidth = 'max-w-[440px]', children }: WinDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      className={`win-dialog w-full ${maxWidth} m-auto`}
    >
      <div className="flex flex-col gap-[2px]">
        <div className="win-titlebar">
          <span>{title}</span>
          <button type="button" onClick={onClose} className="win-title-btn" aria-label="Close">
            x
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

