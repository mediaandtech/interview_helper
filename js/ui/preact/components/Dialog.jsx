// 네이티브 <dialog> 모달: Esc·배경 클릭·닫기 버튼으로 닫고, 닫으면 연 요소로 포커스를 돌려줍니다.
import { render } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { Button, IconButton } from './primitives.jsx';
import { play, DURATION } from '../motion.js';

export function Dialog({ id, open, onClose, title, children, footer, initialFocus, className }) {
  const ref = useRef(null);
  const opener = useRef(null);
  useLayoutEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dlg.showModal();
      const target = initialFocus ? dlg.querySelector(initialFocus) : null;
      target?.focus();
      play(dlg.querySelector('.dialog-shell'), { opacity: [0, 1], transform: ['translateY(6px) scale(0.985)', 'translateY(0px) scale(1)'] }, { duration: DURATION.dialog });
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);
  // 닫힐 때(Esc 포함) 포커스 복원. 연 요소가 사라졌으면 복원하지 않습니다.
  const onNativeClose = () => {
    const back = opener.current;
    opener.current = null;
    if (back?.isConnected) back.focus();
    if (open) onClose?.();
  };
  return (
    <dialog ref={ref} class={['studio-dialog', className].filter(Boolean).join(' ')} id={id} aria-labelledby={`${id}-title`}
      onClose={onNativeClose}
      onCancel={(e) => { e.preventDefault(); onClose?.(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div class="dialog-shell">
        <header class="dialog-head">
          <h2 id={`${id}-title`}>{title}</h2>
          <IconButton icon="close" label="닫기" data-close-dialog onClick={() => onClose?.()} />
        </header>
        <div class="dialog-body">{children}</div>
        {footer ? <footer class="dialog-foot">{footer}</footer> : null}
      </div>
    </dialog>
  );
}

/** 파괴적 동작 전 확인. Esc·배경 클릭·취소는 false. 문서 끝에 임시 루트를 만들어 렌더링하고 닫으면 제거합니다. */
export function confirmDialog({ title, message, confirmLabel = '확인', cancelLabel = '취소', variant = 'destructive' }) {
  return new Promise((resolve) => {
    const host = document.createElement('div');
    document.body.append(host);
    const id = `confirm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      const dlg = host.querySelector('dialog');
      if (dlg?.open) dlg.close();
      render(null, host);
      host.remove();
      resolve(ok);
    };
    render(
      <Dialog id={id} open title={title} onClose={() => finish(false)} initialFocus="[data-confirm-cancel]"
        footer={<>
          <Button variant="outline" size="sm" data-confirm-cancel onClick={() => finish(false)}>{cancelLabel}</Button>
          <Button variant={variant} size="sm" data-confirm-ok onClick={() => finish(true)}>{confirmLabel}</Button>
        </>}>
        <p class="confirm-message">{message}</p>
      </Dialog>,
      host,
    );
  });
}
