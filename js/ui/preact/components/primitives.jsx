// 기본 부품: 아이콘 · 버튼 · 필드 · 스위치 · 세그먼트 · 패널 · 칩 · 표
// 마크업 class/data-* 는 css/app.css 의 기존 디자인 시스템 규칙을 그대로 사용합니다.
import { useRef } from 'preact/hooks';
import { ICONS, iconPx } from '../../icons.js';

const cx = (...parts) => parts.filter(Boolean).join(' ');

export function Icon({ name, size = 18, className }) {
  const px = iconPx(size);
  return (
    <svg class={cx('ui-icon', className)} width={px} height={px} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICONS[name] ?? '' }} />
  );
}

/**
 * 버튼. variant: outline|secondary|ghost|destructive|link, size: sm|lg|icon
 * loading: 진행 중 표시(aria-busy) — 클릭은 막지만 포커스는 유지합니다.
 */
export function Button({ variant, size, icon, loading = false, disabled = false, className, children, type = 'button', onClick, ...rest }) {
  return (
    <button type={type} class={cx('btn', className)} data-variant={variant} data-size={size}
      disabled={disabled} aria-busy={loading ? 'true' : undefined}
      onClick={loading ? undefined : onClick} {...rest}>
      {loading ? <span class="btn-spinner" aria-hidden="true" /> : icon ? <Icon name={icon} size="sm" /> : null}
      {children}
    </button>
  );
}

/** 아이콘 전용 버튼 — label 은 접근 가능한 이름(aria-label·title)으로 필수 */
export function IconButton({ icon, label, size = 'md', className, ...rest }) {
  return (
    <button type="button" class={cx('icon-btn', className)} title={label} aria-label={label} {...rest}>
      <Icon name={icon} size={size} />
    </button>
  );
}

export function Field({ label, htmlFor, hint, hintId, error, children, className }) {
  return (
    <div class={cx('field', className)} data-invalid={error ? 'true' : undefined}>
      <label class="label" for={htmlFor}>{label}</label>
      {children}
      {error ? <p class="hint field-error" role="alert">{error}</p> : hint ? <p class="hint" id={hintId}>{hint}</p> : null}
    </div>
  );
}

/** 켜고 끄는 스위치 + 설명. 제어/비제어 모두 지원(checked 또는 defaultChecked) */
export function Switch({ id, label, hint, checked, defaultChecked, disabled, onChange }) {
  return (
    <label class="switch-row" data-disabled={disabled ? 'true' : undefined}>
      <input class="input" type="checkbox" role="switch" id={id} checked={checked} defaultChecked={defaultChecked}
        disabled={disabled} onChange={onChange && ((e) => onChange(e.currentTarget.checked, e))} />
      <span><b>{label}</b>{hint ? <span class="hint">{hint}</span> : null}</span>
    </label>
  );
}

/** 단일 선택(라디오 그룹). ←/→ 로 이동하며 즉시 선택합니다. value 가 options 에 없으면 선택 없음 */
export function Segmented({ name, label, options, value, onChange }) {
  const listRef = useRef(null);
  const onKeyDown = (e) => {
    const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    if (!(e.key in keys) && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const i = Math.max(0, options.findIndex((o) => o.value === value));
    const n = e.key === 'Home' ? 0 : e.key === 'End' ? options.length - 1 : (i + keys[e.key] + options.length) % options.length;
    onChange?.(options[n].value);
    listRef.current?.querySelectorAll('[role=radio]')[n]?.focus();
  };
  const focusIndex = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div class="segmented" data-name={name}>
      <div role="radiogroup" aria-label={label} ref={listRef} onKeyDown={onKeyDown}>
        {options.map((o, i) => (
          <button type="button" role="radio" key={o.value} data-value={o.value} aria-checked={String(o.value === value)}
            tabIndex={i === focusIndex ? 0 : -1} onClick={() => onChange?.(o.value)}>{o.label}</button>
        ))}
      </div>
    </div>
  );
}

/** 패널(카드): header(h2,p) / section / footer — 비어 있는 부분은 생략 */
export function Card({ title, description, footer, id, className, children, as: Tag = 'div', headingLevel = 2 }) {
  const H = `h${headingLevel}`;
  return (
    <Tag class={cx('card', className)} id={id}>
      {title || description ? <header>{title ? <H>{title}</H> : null}{description ? <p>{description}</p> : null}</header> : null}
      <section>{children}</section>
      {footer ? <footer>{footer}</footer> : null}
    </Tag>
  );
}

export function Badge({ variant, children, ...rest }) {
  return <span class="badge" data-variant={variant} {...rest}>{children}</span>;
}

/** 장치·처리 상태 칩. state: idle|active|ok|warn|off (측정값 판정에는 쓰지 않음) */
export function DeviceChip({ id, icon, label, state = 'idle' }) {
  return (
    <span class="device-chip" id={id} data-state={state}>
      <Icon name={icon} size="sm" />
      <span>{label}</span>
    </span>
  );
}

export function KpiPill({ label, value, sub = '', coverage = '', tier }) {
  return (
    <div class="kpi-pill" data-empty={value === '측정 없음' ? 'true' : undefined} data-tier={tier} title={[coverage, sub].filter(Boolean).join(' · ') || undefined}>
      <span class="kpi-label">{label}</span>
      <b class="stat-value">{value}</b>
      {coverage ? <span class="kpi-coverage">{coverage}</span> : null}
      {sub ? <small class="kpi-meaning">{sub}</small> : null}
    </div>
  );
}

export function InfoRow({ label, value }) {
  return <div class="rd-info-row"><span>{label}</span><b>{value}</b></div>;
}

export function EmptyState({ title, text, children }) {
  return <div class="empty"><h3>{title}</h3><p>{text}</p>{children}</div>;
}

export function DataTable({ columns, rows, caption, cellClass = [] }) {
  return (
    <div class="table-container">
      <table class="table">
        {caption ? <caption class="sr-only">{caption}</caption> : null}
        <thead><tr>{columns.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={r}>{row.map((cell, c) => <td key={c} class={cellClass[c]}>{cell}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
