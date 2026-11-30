// 탭 + 패널. 선택 안 된 패널은 hidden 으로 DOM·입력 상태를 유지합니다(불필요한 unmount 방지).
// 키보드: ←/→ 이동과 동시에 선택, Home/End 처음·끝.
import { useRef, useState } from 'preact/hooks';

export function Tabs({ id, items, selected, defaultSelected, onSelect, label, className }) {
  const [inner, setInner] = useState(defaultSelected ?? items[0]?.id);
  const current = selected ?? inner;
  const listRef = useRef(null);
  const choose = (tabId) => {
    if (selected === undefined) setInner(tabId);
    onSelect?.(tabId);
  };
  const onKeyDown = (e) => {
    const i = items.findIndex((it) => it.id === current);
    let n = null;
    if (e.key === 'ArrowRight') n = (i + 1) % items.length;
    else if (e.key === 'ArrowLeft') n = (i - 1 + items.length) % items.length;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = items.length - 1;
    if (n == null) return;
    e.preventDefault();
    e.stopPropagation();
    choose(items[n].id);
    listRef.current?.querySelectorAll('[role=tab]')[n]?.focus();
  };
  return (
    <div class={['tabs', className].filter(Boolean).join(' ')} id={id}>
      <nav role="tablist" aria-orientation="horizontal" aria-label={label} ref={listRef} onKeyDown={onKeyDown}>
        {items.map((it) => (
          <button type="button" role="tab" key={it.id} id={`${id}-tab-${it.id}`} aria-controls={`${id}-panel-${it.id}`}
            aria-selected={String(it.id === current)} tabIndex={it.id === current ? 0 : -1} onClick={() => choose(it.id)}>
            {it.label}
          </button>
        ))}
      </nav>
      {items.map((it) => (
        <div role="tabpanel" key={it.id} id={`${id}-panel-${it.id}`} aria-labelledby={`${id}-tab-${it.id}`}
          hidden={it.id !== current} tabIndex={0}>
          {it.content}
        </div>
      ))}
    </div>
  );
}
