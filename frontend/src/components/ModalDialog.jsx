import React, { useEffect, useRef } from 'react';

export default function ModalDialog({ onClose, ariaLabel, maxWidth = '600px', width = '92%', height, children }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) {
      dialog.showModal();
    }
    const handleCancel = (e) => {
      e.preventDefault();
      onClose?.();
    };
    const handleBackdropClick = (e) => {
      if (e.target === dialog) {
        onClose?.();
      }
    };
    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('click', handleBackdropClick);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('click', handleBackdropClick);
      if (dialog.open) {
        dialog.close();
      }
    };
  }, [onClose]);

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-label={ariaLabel}
      className="app-dialog"
      style={{ width, maxWidth, ...(height ? { height } : {}) }}
    >
      {children}
    </dialog>
  );
}
