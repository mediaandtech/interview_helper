// ① 연습 준비 화면(Preact). 상태·장치는 js/ui/setup.js 컨트롤러가 소유하고, 이 파일은 표시와 입력만 담당합니다.
// 텍스트 입력은 비제어(defaultValue)로 두어 한글 IME 조합·커서 위치가 재렌더링에 흔들리지 않게 합니다.
import { useLayoutEffect, useRef } from 'preact/hooks';
import { useStore } from '../store.js';
import { enterRise } from '../motion.js';
import { Button, IconButton, Icon, Field, Switch, Segmented, DeviceChip } from '../components/primitives.jsx';
import { MiniGazeMap, Checklist } from '../components/meters.jsx';
import { Dialog } from '../components/Dialog.jsx';
import { CALIB, SCRIPT, STORAGE } from '../../../config.js';
import { splitScript, decodeTextFile } from '../../../analysis/script-follow.js';
import { speechSupported } from '../../../sensors/speech.js';
import { showToast } from '../../toast.js';

const DURATIONS = ['1', '2', '3', '5'].map((v) => ({ value: v, label: `${v}분` }));

export function SetupActions({ store, actions }) {
  const st = useStore(store);
  return (
    <>
      <Button id="open-settings" data-open-settings variant="ghost" size="sm" icon="settings" onClick={actions.openSettings}>세부 기준</Button>
      <Button id="test-mode-toggle" variant="outline" size="sm" aria-pressed={String(st.testMode)} data-active={String(st.testMode)}
        title="카메라·마이크 없이 준비→개인화→모니터링→리포트 전체 흐름을 테스트합니다" onClick={actions.toggleTestMode}>
        {st.testMode ? '테스트 모드 ON' : '테스트 모드'}
      </Button>
      <IconButton id="open-privacy" icon="info" label="로컬 처리 및 보관 안내" onClick={actions.openPrivacy} />
    </>
  );
}

function CalibProgress({ live }) {
  const { progress } = useStore(live);
  const pct = Math.round(progress * 100);
  return (
    <div class="progress" role="progressbar" aria-label="준비 확인 진행" aria-valuemin="0" aria-valuemax="100" aria-valuenow={pct}>
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

function MicMeter({ live, active }) {
  const { micDb } = useStore(live);
  const on = active && micDb != null && Number.isFinite(micDb);
  // -60 dBFS ~ -12 dBFS 범위를 4% ~ 100%로 정규화
  const pct = on ? Math.max(4, Math.min(100, Math.round(((micDb + 60) / 48) * 100))) : 0;
  return (
    <div class="mic-meter" id="mic-meter" aria-label="마이크 입력 크기" hidden={!on}>
      <span class="mic-meter-fill" id="mic-meter-fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

function VerifyMap({ live, hidden }) {
  const { verify } = useStore(live);
  const screen = verify?.screen ?? null;
  return (
    <MiniGazeMap id="setup-gaze-verify" className="verify-map" hidden={hidden} metaLabel="실시간 시선 확인"
      ids={{ lens: 'setup-mini-lens', grid: 'setup-mini-grid', dot: 'setup-gaze-dot', zone: 'setup-gaze-zone' }}
      screen={screen}
      zoneText={!verify ? '화면을 둘러보며 확인하세요' : screen ? `${screen.zoneLabel} · 눈 이동 ${screen.irisDist.toFixed(2)}` : '시선 표본 대기 중'} />
  );
}

function Stepper({ step, vm, goStep }) {
  const item = (num, label) => (
    <button type="button" class="stepper-item" data-step-jump={num} aria-current={num === step ? 'step' : 'false'}
      data-done={String(num < step || (num === 2 && vm.ready))} disabled={(num === 3 && !vm.ready) || vm.running}
      onClick={() => goStep(num)}>
      <span class="stepper-num">{num < step || (num === 2 && vm.ready) ? <Icon name="check" size="sm" /> : num}</span>
      <span>{label}</span>
    </button>
  );
  return (
    <nav class="wizard-stepper" aria-label="준비 단계">
      {item(1, '연습 설정')}
      <span class="stepper-line" aria-hidden="true" />
      {item(2, '장치 확인')}
      <span class="stepper-line" aria-hidden="true" />
      {item(3, '시선 개인화 · 시작')}
    </nav>
  );
}

const RANGE_SOURCE = {
  preset: '기본값(연구 범위)',
  voice: '내 목소리 기준',
  default: '기본값(연구 범위)',
  custom: '직접 수정함',
  loaded: '이전 기록에서 불러옴',
};

/** 속도·음량 참고 범위 편집. 장치 확인 화면과 세부 기준 창에서 같이 씁니다(id 는 prefix 로 구분). */
function RangeEditor({ f, st, actions, prefix = '' }) {
  const pair = (key, label, unit, step) => (
    <Field label={`${label} (${unit})`}>
      <div class="number-pair">
        <input class="input num" id={`${prefix}${key}-min`} type="number" step={step} aria-label={`${label} 최소`} value={f[`${key}Min`]}
          onInput={(e) => actions.setRange({ [`${key}Min`]: e.currentTarget.value })} />
        <span>–</span>
        <input class="input num" id={`${prefix}${key}-max`} type="number" step={step} aria-label={`${label} 최대`} value={f[`${key}Max`]}
          onInput={(e) => actions.setRange({ [`${key}Max`]: e.currentTarget.value })} />
      </div>
    </Field>
  );
  return (
    <div class="range-editor">
      <p class="hint">지금 범위: <b>{RANGE_SOURCE[st.rangeSource]}</b>{st.voiceInfo?.readRate ? ` · 준비 확인 때 읽기 속도 약 ${Math.round(st.voiceInfo.readRate)}음절/분` : ''}</p>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {pair('rate', '말하기 속도', '음절/분', 10)}
        {pair('vol', '목소리 크기', 'dB, 내 목소리 대비', 1)}
      </div>
      <div class="flex flex-wrap gap-2">
        <Button id={`${prefix}use-voice-ranges`} variant="outline" size="sm" icon="mic" disabled={!st.voiceInfo?.readRate} onClick={actions.useVoiceRanges}>내 목소리 기준으로</Button>
        <Button id={`${prefix}use-default-ranges`} variant="ghost" size="sm" icon="refresh" onClick={actions.useDefaultRanges}>기본값으로 설정</Button>
      </div>
    </div>
  );
}

export function SetupScreen({ store, live, actions, vm: getVm }) {
  const st = useStore(store);
  const vm = getVm();
  const f = st.form;
  const step = st.wizardStep;
  const panels = useRef({});
  const lastStep = useRef(step);
  const fileRef = useRef(null);
  // 원고 자막 펼침은 진입 시 한 번만 정하고 이후에는 사용자가 연 상태를 유지합니다(입력을 지워도 접히지 않음).
  const scriptInitiallyOpen = useRef(!!f.script).current;
  const scriptRef = useRef(null);
  const scriptFileRef = useRef(null);
  const scriptLines = splitScript(f.script).length;
  const canListen = speechSupported();
  const loadScriptFile = async (file) => {
    if (!file) return;
    if (file.size > SCRIPT.maxFileBytes) { showToast(`원고 파일이 너무 큽니다 (최대 ${SCRIPT.maxFileBytes / (1024 * 1024)}MB).`, 3200); return; }
    const buffer = await file.arrayBuffer().catch(() => null);
    if (!buffer) { showToast('원고 파일을 읽지 못했습니다.', 3200); return; }
    const full = decodeTextFile(buffer);
    const text = full.slice(0, SCRIPT.maxChars);
    if (full.length > text.length) showToast(`원고가 길어 앞쪽 ${SCRIPT.maxChars.toLocaleString()}자만 불러왔습니다.`, 3200);
    if (scriptRef.current) scriptRef.current.value = text;
    actions.setForm({ script: text });
  };
  useLayoutEffect(() => {
    if (lastStep.current === step) return;
    lastStep.current = step;
    enterRise(panels.current[step]);
  }, [step]);
  const { cams, mics } = st.devices;
  const showCam = cams.length >= 2, showMic = mics.length >= 2;
  const ambient = step === 1 && !vm.running;

  return (
    <div class="setup studio-screen" data-wizard-step={String(step)} data-ambient={ambient ? 'on' : 'off'}>
      <div class="setup-ambient" aria-hidden="true" />
      <Stepper step={step} vm={vm} goStep={actions.goStep} />

      <div class="wizard-viewport">
        {/* 1단계: 연습 설정 */}
        <section class="wizard-card wizard-step-1" data-panel="1" aria-label="1단계: 연습 설정" hidden={step !== 1} ref={(el) => { panels.current[1] = el; }}>
          <div class="wizard-head">
            <div class="wizard-head-row">
              <div>
                <h1 class="text-balance setup-title">면접 연습 준비</h1>
                <p class="hint">질문과 목표 시간만 정하고 바로 카메라·마이크를 확인합니다.</p>
              </div>
              <Button id="import-json-setup" variant="ghost" size="sm" icon="upload" title="내려받은 리포트 JSON 파일을 다시 열어 봅니다" onClick={() => fileRef.current?.click()}>JSON 열기</Button>
              <input type="file" id="setup-import-file" accept="application/json,.json" hidden ref={fileRef}
                onChange={(e) => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ''; actions.importJson(file); }} />
            </div>
          </div>
          <div class="flex flex-col gap-3">
            {st.pastSettings.length ? (
              <Field label="이전 설정 불러오기 (선택)" htmlFor="load-previous" hint="고른 기록의 질문·목표 시간·속도·음량 범위·시선 기준을 그대로 가져옵니다.">
                <select class="select" id="load-previous" value="" onChange={(e) => { const id = e.currentTarget.value; e.currentTarget.value = ''; actions.loadPrevious(id); }}>
                  <option value="">기록을 고르세요</option>
                  {st.pastSettings.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                </select>
              </Field>
            ) : null}
            <Field label="면접 질문 (선택)" htmlFor="question" hint="같은 질문으로 다시 연습하면 리포트에서 이전 답변과 나란히 비교할 수 있어요.">
              <input key={`q${st.formRev}`} class="input" id="question" type="text" maxLength={1000} list="recent-questions" placeholder="예: 지원 동기를 말씀해 주세요"
                defaultValue={f.question} onInput={(e) => actions.setForm({ question: e.currentTarget.value })} />
              <datalist id="recent-questions">{st.recentQuestions.map((q) => <option key={q} value={q} />)}</datalist>
            </Field>
            <details class="prompt-details script-details" id="script-details" open={scriptInitiallyOpen || undefined}>
              <summary>원고 자막 (선택){scriptLines ? <span class="script-count"> · {scriptLines}줄</span> : null}</summary>
              <div class="script-tools">
                <span class="hint">연습 중 카메라 위쪽에 한 줄씩 띄웁니다. 이 브라우저에만 저장됩니다.</span>
                <div class="script-tool-buttons">
                  <Button id="script-file-open" variant="ghost" size="sm" icon="upload" onClick={() => scriptFileRef.current?.click()}>txt 불러오기</Button>
                  <Button id="script-clear" variant="ghost" size="sm" disabled={!f.script} onClick={() => { if (scriptRef.current) scriptRef.current.value = ''; actions.setForm({ script: '' }); }}>원고 지우기</Button>
                </div>
                <input type="file" id="script-file" accept=".txt,text/plain" hidden ref={scriptFileRef}
                  onChange={(e) => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ''; loadScriptFile(file); }} />
              </div>
              <textarea class="textarea script-textarea" id="script-text" rows={5} maxLength={SCRIPT.maxChars} aria-label="원고 자막" ref={scriptRef}
                placeholder={'연습할 때 읽을 원고를 붙여 넣으세요.\n줄바꿈과 문장 끝(. ? !)을 기준으로 한 줄씩 보여 줍니다.'}
                defaultValue={f.script} onInput={(e) => actions.setForm({ script: e.currentTarget.value })} />
              <Switch id="script-follow" label="목소리로 원고 넘기기"
                hint={canListen
                  ? '켜면 읽는 목소리를 알아듣고 다음 줄로 넘깁니다.'
                  : '이 브라우저는 음성 인식을 지원하지 않습니다. Chrome·Edge에서 사용할 수 있으며, 지금은 ←/→ 키로 넘깁니다.'}
                checked={canListen && !!f.scriptFollow} disabled={!canListen} onChange={(v) => actions.setForm({ scriptFollow: v })} />
            </details>
            <Field label="목표 답변 시간">
              <div class="flex flex-wrap items-center gap-2.5">
                <div class="flex-1 min-w-[200px]">
                  <Segmented name="duration-preset" label="목표 답변 시간 빠른 선택" options={DURATIONS} value={String(f.durMin)}
                    onChange={(v) => actions.setForm({ durMin: v })} />
                </div>
                <label class="number-pair shrink-0">
                  <input class="input num" id="dur-m" type="number" min="1" max="30" aria-label="목표 시간 분" value={f.durMin}
                    onInput={(e) => actions.setForm({ durMin: e.currentTarget.value })} />
                  <span>분</span>
                </label>
              </div>
            </Field>
            <div class="h-px bg-border" />
            <div class="setup-switches">
              <Switch id="record-answer" label="영상 · 음성 녹화" hint="종료 후 녹화를 보며 복기합니다" checked={!!f.recordAnswer}
                onChange={(v) => actions.setForm({ recordAnswer: v })} />
              <Switch id="focus-mode" label="답변에만 집중" hint="말하는 동안 측정값을 숨깁니다" checked={!!f.focusMode}
                onChange={(v) => actions.setForm({ focusMode: v })} />
            </div>
          </div>
          <footer class={`wizard-foot${vm.testMode ? '' : ' wizard-foot-end'}`} id="step-1-foot">
            <Button id="test-quick-start" variant="ghost" size="sm" hidden={!vm.testMode} onClick={actions.startQuickTest}>바로 모니터링 체험</Button>
            <Button id="step-next-1" size="lg" onClick={() => actions.goStep(2)}>다음: 장치 확인<Icon name="arrowRight" size="md" /></Button>
          </footer>
        </section>

        {/* 2단계: 카메라 · 마이크 확인 */}
        <section class="wizard-stage wizard-step-2" data-panel="2" aria-label="2단계: 카메라 및 마이크 확인" hidden={step !== 2} ref={(el) => { panels.current[2] = el; }}>
          <div class="preview-stage">
            <div class="preview" id="setup-preview" data-ready={String(vm.hasGaze)} />
            <div class="preview-guide" aria-hidden="true">
              <span class="preview-guide-icon"><Icon name="camera" size="lg" /></span>
              <b>카메라 · 마이크 준비 확인</b>
              <p>브라우저 안에서만 측정하며 영상·음성은 외부로 전송되지 않습니다.</p>
              <div class="preview-guide-steps">
                <span>1. 정면 렌즈 응시 ({CALIB.faceSec}초)</span>
                <span>2. 평소 목소리 읽기 ({CALIB.readSec}초)</span>
              </div>
            </div>
            <div class="calib-overlay" id="calib-overlay" data-phase={vm.overlayPhase}>
              <div class="calib-steps">
                <Checklist items={[
                  { key: 'face', title: `카메라 렌즈를 정면으로 바라보세요 (${CALIB.faceSec}초)`, ...st.steps.face },
                  { key: 'voice', title: `평소 목소리로 문장을 읽어 주세요 (${CALIB.readSec}초)`, extra: <p class="quote">“{CALIB.sentence}”</p>, ...st.steps.voice },
                ]} />
                <CalibProgress live={live} />
              </div>
            </div>
          </div>
          <div class="device-bar">
            <div class="device-chips">
              <DeviceChip id="chip-cam" icon="camera" label={vm.cam.label} state={vm.cam.state} />
              <DeviceChip id="chip-mic" icon="mic" label={vm.mic.label} state={vm.mic.state} />
              <MicMeter live={live} active={vm.hasAudio} />
            </div>
            <div class="device-bar-actions">
              <Button id="step-back-2" variant="ghost" size="sm" onClick={() => actions.goStep(1)}><Icon name="arrowLeft" size="sm" />설정</Button>
              <Button id="test-quick-start-2" variant="ghost" size="sm" hidden={vm.quickStart2Hidden} onClick={actions.startQuickTest}>바로 모니터링 체험</Button>
              <Button id="calib-run" variant={vm.ready ? 'outline' : undefined} disabled={vm.running} aria-busy={st.calibBusy ? 'true' : undefined}
                onClick={actions.runCalibration}>{vm.calibLabel}</Button>
              <Button id="step-next-2" variant="outline" size="sm" hidden={!vm.ready} onClick={() => actions.goStep(3)}>시선 개인화 (선택)</Button>
              <Button id="start-from-step2" hidden={!vm.ready} onClick={actions.startMonitoring}>{vm.startLabel}</Button>
            </div>
          </div>
          <div class="device-selects" id="device-selects" hidden={!(showCam || showMic)}>
            <label class="device-select-item" id="wrap-select-cam" hidden={!showCam}>
              <span>카메라</span>
              <select class="select device-select" id="select-cam" aria-label="카메라 장치 선택" value={st.camDeviceId}
                onChange={(e) => actions.changeDevice('cam', e.currentTarget.value)}>
                {cams.some((d) => d.id === st.camDeviceId) ? null : <option value={st.camDeviceId}>현재 기본 장치</option>}
                {cams.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
              </select>
            </label>
            <label class="device-select-item" id="wrap-select-mic" hidden={!showMic}>
              <span>마이크</span>
              <select class="select device-select" id="select-mic" aria-label="마이크 장치 선택" value={st.micDeviceId}
                onChange={(e) => actions.changeDevice('mic', e.currentTarget.value)}>
                {mics.some((d) => d.id === st.micDeviceId) ? null : <option value={st.micDeviceId}>현재 기본 장치</option>}
                {mics.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
              </select>
            </label>
          </div>
          {st.voiceInfo ? (
            <section class="range-panel" aria-label="내 목소리로 정한 참고 범위">
              <h2 class="label">내 목소리로 정한 참고 범위 · 고칠 수 있어요</h2>
              <RangeEditor f={f} st={st} actions={actions} prefix="s2-" />
            </section>
          ) : null}
        </section>

        {/* 3단계: 시선 개인화 & 시작 */}
        <section class="wizard-card wizard-step-3" data-panel="3" aria-label="3단계: 시선 개인화 및 시작" hidden={step !== 3} ref={(el) => { panels.current[3] = el; }}>
          <div class="wizard-head">
            <h1 class="setup-title">시선 개인화 및 시작</h1>
            <p class="hint" id="precise-status" role="status">{st.preciseStatus}</p>
          </div>
          <div class="personalize-box">
            <div class="flex flex-wrap items-center gap-2">
              <Button id="precise-run" variant="outline" disabled={vm.preciseDisabled} onClick={actions.runPrecise}>10지점 시선 개인화 보정</Button>
              <Button id="precise-clear" variant="ghost" size="sm" disabled={vm.preciseClearDisabled} hidden={vm.preciseClearHidden} onClick={actions.clearPrecise}>기본 보정으로</Button>
            </div>
            <VerifyMap live={live} hidden={!vm.verifyVisible} />
            <div class="profile-row">
              <label class="profile-check">
                <input type="checkbox" id="save-profile" checked={st.saveProfile} onChange={(e) => actions.setSaveProfile(e.currentTarget.checked)} />
                <span>이 브라우저에 개인화 프로필 저장 (선택)</span>
              </label>
              <Button id="clear-profile" variant="ghost" size="sm" hidden={!st.hasStoredProfile} onClick={actions.deleteProfile}>저장 삭제</Button>
            </div>
          </div>
          <p id="start-hint" class="hint" role="status">{vm.startHint}</p>
          <footer class="wizard-foot">
            <Button id="step-back-3" variant="ghost" onClick={() => actions.goStep(2)}><Icon name="arrowLeft" size="sm" />장치 확인</Button>
            <Button id="start" size="lg" aria-describedby="start-hint" disabled={!vm.ready} onClick={actions.startMonitoring}>{vm.startLabel}</Button>
          </footer>
        </section>
      </div>

      <Dialog id="setup-settings-modal" open={st.settingsOpen} onClose={actions.closeSettings} title="측정 기준 세부 설정"
        footer={<Button variant="outline" size="sm" data-close-dialog onClick={actions.closeSettings}>완료</Button>}>
        <div class="flex flex-col gap-3.5">
          <div>
            <span class="label">말하기 속도 · 목소리 크기 참고 범위</span>
            <p class="hint">듣기 좋은 속도·크기 연구를 바탕으로 한 기본값을, 준비 확인 때 읽은 내 목소리에 맞춰 정합니다. 평가 기준이 아닙니다. 목소리 크기 0은 준비 확인 때 읽은 평소 목소리입니다.</p>
          </div>
          <RangeEditor f={f} st={st} actions={actions} />
          <div class="h-px bg-border" />
          <div class="flex flex-col gap-3">
            <div>
              <span class="label">고급 · 실험 측정 기준</span>
              <p class="hint">일반 면접 연습에서는 기본값 그대로 사용하셔도 됩니다.</p>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="고개 좌우 허용 (±도)" htmlFor="gaze-yaw">
                <input class="input num" id="gaze-yaw" type="number" min="1" max="90" value={f.gazeYaw} onInput={(e) => actions.setForm({ gazeYaw: e.currentTarget.value })} />
              </Field>
              <Field label="고개 위아래 허용 (±도)" htmlFor="gaze-pitch">
                <input class="input num" id="gaze-pitch" type="number" min="1" max="90" value={f.gazePitch} onInput={(e) => actions.setForm({ gazePitch: e.currentTarget.value })} />
              </Field>
            </div>
            <Field label="눈 방향 계산 방식 (실험)" htmlFor="eye-method" hint="10지점 시선 개인화 보정 시에는 방식과 무관하게 화면 영역 매핑이 동작합니다.">
              <select class="select" id="eye-method" value={f.eyeMethod} onChange={(e) => actions.setForm({ eyeMethod: e.currentTarget.value })}>
                <option value="blendshape">기본 눈 방향 신호</option>
                <option value="iris">홍채 방식 · 실험</option>
              </select>
            </Field>
          </div>
        </div>
      </Dialog>

      <Dialog id="privacy-modal" open={st.privacyOpen} onClose={actions.closePrivacy} title="로컬 처리 및 보관 안내"
        footer={<Button variant="outline" size="sm" data-close-dialog onClick={actions.closePrivacy}>확인</Button>}>
        <ul class="info-list">
          <li><b>브라우저 로컬 처리:</b> 영상·음성·메모는 외부 서버로 전송되지 않습니다.</li>
          <li><b>예외 · 원고 자막의 "목소리로 원고 넘기기":</b> 이 기능을 켜고 원고를 넣은 경우에만, 연습 중 음성이 브라우저 음성 인식(Chrome은 Google, Edge는 Microsoft 서버)으로 전송되어 글자로 바뀝니다. 끄면 외부 전송 없이 ←/→ 키로 넘깁니다.</li>
          <li><b>이 브라우저에 기록 저장:</b> 실제 연습 기록은 이 브라우저(IndexedDB)에만 저장되어 새로고침해도 남습니다. 측정값·메모는 최근 {STORAGE.maxSessions}개, 녹화는 그중 최근 {STORAGE.maxRecordings}개까지 보관합니다. 서버로 보내지 않으며, 왼쪽 ‘기록’ 화면에서 하나씩 또는 모두 지울 수 있습니다.</li>
          <li><b>원고 자막:</b> 다시 붙여 넣지 않도록 이 브라우저에만 저장하며, ‘원고 지우기’로 지울 수 있습니다.</li>
          <li><b>비평가 셀프 모니터:</b> 속도·음량·시선은 스스로 돌아보기 위한 참고 수치이며 점수나 합격을 평가하지 않습니다.</li>
        </ul>
      </Dialog>
    </div>
  );
}
