import { useEffect, useMemo, useRef, useState } from 'react';
import { View, Pressable, Alert, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import AppText from '../components/AppText';
import CloseButton from '../components/CloseButton';
import Character from '../components/Character';
import SpeechBubble from '../components/SpeechBubble';
import TimerProgressCard from '../components/TimerProgressCard';
import PauseDialog from '../components/PauseDialog';
import ExtendDialog from '../components/ExtendDialog';
import ActionDialog from '../components/ActionDialog';
import TaskInfoDialog from '../components/TaskInfoDialog';
import { COLORS, SPACING } from '../constants/token';
import { RootStackParamList } from '../navigation/types';
import { completeTodo, getErrorMessage } from '../api/todoApi';
import { ApiError } from '../api/apiClient';
import {
  cancelSwitch, fetchLatestSessionId, getCompletionSummary, getCurrentTimer, pauseTimer, resumeTimer, startTimer, TimerState,
} from '../api/timerApi';
import { formatMinutes } from '../utils/duration';
import { formatClock, formatKoreanDate, formatKoreanTime } from '../utils/date';

const EXTEND_COUNTDOWN = 10;
const MSG_READY = '멧치는 준비됐어요! 시작해볼까요?';
const MSG_FOCUS = '멧치랑 같이 집중해봐요! 멧멧!';

/** "예상 1시간 20분" → 4800. 예상 시간이 없으면(0분 등) 0 */
function parseEstimateSeconds(text: string): number {
  const hour = text.match(/(\d+)\s*시간/);
  const min = text.match(/(\d+)\s*분/);
  const sec = text.match(/(\d+)\s*초/);
  let total = 0;
  if (hour) total += parseInt(hour[1], 10) * 3600;
  if (min) total += parseInt(min[1], 10) * 60;
  if (sec) total += parseInt(sec[1], 10);
  return total;
}

type Props = NativeStackScreenProps<RootStackParamList, 'Timer'>;
type Status = 'idle' | 'running' | 'overtime';

export default function TimerScreen({ navigation, route }: Props) {
  const { task, nextTask = null } = route.params;
  const totalSeconds = useMemo(() => parseEstimateSeconds(task.estimateText), [task.estimateText]);
  // 예상 시간 없이 만든 작업은 카운트다운·진행바 없이 경과 시간만 올라간다
  const hasEstimate = totalSeconds > 0;
  const today = useMemo(() => new Date(), []);

  const [status, setStatus] = useState<Status>('idle');
  const [remaining, setRemaining] = useState(Math.max(0, totalSeconds - (task.elapsedSec ?? 0)));
  const [overtimeSec, setOvertimeSec] = useState(0);
  const [hasExtended, setHasExtended] = useState(false);
  const [pauseVisible, setPauseVisible] = useState(false);
  const [pauseCount, setPauseCount] = useState(0);
  const [pausedFrom, setPausedFrom] = useState<'running' | 'overtime' | null>(null);
  const [extendVisible, setExtendVisible] = useState(false);
  const [extendCountdown, setExtendCountdown] = useState(EXTEND_COUNTDOWN);
  const [extendMode, setExtendMode] = useState<'initial' | 'resume'>('initial');
  const [infoVisible, setInfoVisible] = useState(false);
  const [startedAt, setStartedAt] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);
  // 다른 작업으로 전환 대기 중이라 이 작업을 실행할 수 없을 때 (서버 409)
  // (닫힐 때 페이드아웃 동안 제목이 바뀌지 않도록 보임 여부와 분을 따로 둔다)
  const [switchWaitVisible, setSwitchWaitVisible] = useState(false);
  const [switchWaitMinutes, setSwitchWaitMinutes] = useState(1);
  // 서버 기준 세션 정보 (일시정지는 실행 중 sessionId, 시작/재개는 latestSessionId 를 사용)
  const sessionRef = useRef<number | null>(null);
  const latestRef = useRef<number | null>(null);
  const serverPausedRef = useRef(false);

  /** 서버의 타이머 상태를 화면 상태에 반영 */
  const applyServer = (t: TimerState, mode: 'run' | 'pause') => {
    sessionRef.current = t.sessionId;
    latestRef.current = t.latestSessionId;
    serverPausedRef.current = mode === 'pause';
    if (t.sessionStartedAt) setStartedAt((prev) => prev ?? new Date(t.sessionStartedAt as string));
    // 남은/초과 시간은 서버가 준 누적 집중 시간(종료 구간 + 실행 중 경과)과 예상 시간으로 직접 계산한다
    const spent = t.totalDurationSeconds;
    const overrun = hasEstimate && spent > totalSeconds;
    setRemaining(hasEstimate ? Math.max(0, totalSeconds - spent) : 0);
    setOvertimeSec(hasEstimate ? Math.max(0, spent - totalSeconds) : spent);
    setHasExtended(overrun);
    if (mode === 'run') {
      setPausedFrom(null);
      setStatus(overrun ? 'overtime' : 'running');
    } else {
      setStatus('idle');
      setPausedFrom(overrun ? 'overtime' : 'running');
    }
  };

  // 화면 진입 시 서버 타이머 복원 (이미 실행/일시정지 중인 작업이면 이어서 표시)
  useEffect(() => {
    if (task.id == null) return;
    let alive = true;
    getCurrentTimer()
      .then((t) => {
        if (!alive || t.focusTodoId !== task.id) return;
        if (t.state === 'RUNNING') applyServer(t, 'run');
        else if (t.state === 'PAUSED') applyServer(t, 'pause');
      })
      .catch(() => {});
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.id]);

  // 남은 시간 카운트다운
  useEffect(() => {
    if (status !== 'running' || !hasEstimate) return;
    const id = setInterval(() => setRemaining((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [status]);

  // 0초 도달 → 최초 연장 팝업
  useEffect(() => {
    if (hasEstimate && status === 'running' && remaining === 0) {
      setExtendMode('initial');
      setExtendVisible(true);
      setExtendCountdown(EXTEND_COUNTDOWN);
    }
  }, [status, remaining]);

  // 연장 팝업 카운트다운
  useEffect(() => {
    if (!extendVisible) return;
    const id = setInterval(() => setExtendCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(id);
  }, [extendVisible]);

  // 초과 카운트업
  useEffect(() => {
    if (status !== 'overtime' && !(status === 'running' && !hasEstimate)) return;
    const id = setInterval(() => setOvertimeSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [status]);

  const elapsed = hasEstimate ? totalSeconds - remaining + overtimeSec : overtimeSec;
  const progress = hasExtended ? 1 : hasEstimate ? (totalSeconds - remaining) / totalSeconds : 0;
  const estimateLabel = task.estimateText.replace('예상 ', '');
  // 예상 시간 유무와 상관없이 00:00부터 경과 시간이 올라간다 (예상 시간을 넘기면 +초과 시간)
  const timeText = !hasEstimate ? formatClock(overtimeSec) : hasExtended ? `+${formatClock(overtimeSec)}` : formatClock(totalSeconds - remaining);
  const timeColor = hasExtended ? COLORS.primary : COLORS.textMain;
  const extendTitle =
    extendMode === 'resume'
      ? `${Math.floor(overtimeSec / 60)}분 ${overtimeSec % 60}초 연장됐어요!\n작업을 더 연장할까요?`
      : '시간을 연장할까요?';

  const [completing, setCompleting] = useState(false);

  const goComplete = async () => {
    if (completing) return;
    setCompleting(true);
    let params = {
      taskTitle: task.title,
      taskDate: formatKoreanDate(today),
      elapsedSec: elapsed,
      estimateSec: totalSeconds,
      pauseCount,
      nextTask,
    };
    if (task.id != null) {
      try {
        await completeTodo(task.id);
      } catch (e) {
        setCompleting(false);
        Alert.alert('작업을 완료하지 못했어요', getErrorMessage(e));
        return;
      }
      // 완료 결과(집중시간·일시정지 횟수·다음 작업 후보)는 서버 값을 우선 사용
      try {
        const sum = await getCompletionSummary(task.id);
        const n = sum.nextTodos[0];
        params = {
          ...params,
          elapsedSec: sum.todo.actualDurationSeconds,
          estimateSec: (sum.todo.estimatedDurationMinutes ?? 0) * 60,
          pauseCount: sum.pauseCount,
          nextTask: n ? { id: n.id, title: n.title, estimateText: n.estimatedDurationMinutes ? `예상 ${formatMinutes(n.estimatedDurationMinutes)}` : '' } : null,
        };
      } catch {
        // 요약 조회에 실패해도 완료는 끝났으므로 화면에 있던 값으로 이어간다
      }
    }
    navigation.replace('SessionComplete', params);
  };

  const confirmExtend = () => {
    setExtendVisible(false);
    setStatus('overtime');
    setHasExtended(true);
    setPausedFrom(null);
  };
  const cancelExtend = () => { setExtendVisible(false); goComplete(); };

  // 자동 연장
  useEffect(() => {
    if (extendVisible && extendCountdown === 0) confirmExtend();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extendVisible, extendCountdown]);

  const onStart = async () => {
    if (busy) return;
    const wasOvertime = pausedFrom === 'overtime';
    if (task.id != null) {
      setBusy(true);
      // 일시정지한 작업은 집중 대상이 비어 있어도(다른 작업을 완료한 뒤 등) 시작이 아니라 재개 API 를 써야 한다
      const request = async () => {
        if (serverPausedRef.current && latestRef.current != null) return resumeTimer(task.id as number, latestRef.current);
        const latest = await fetchLatestSessionId(task.id as number);
        if (task.paused && latest != null) return resumeTimer(task.id as number, latest);
        return startTimer(task.id as number, latest);
      };
      try {
        applyServer(await request(), 'run');
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) {
          const current = await getCurrentTimer().catch(() => null);
          if (current?.state === 'SWITCH_WAITING') {
            const sw = current.pendingSwitch;
            if (sw && current.focusTodoId === task.id) {
              // 전환하려고 멈춰 둔 작업을 대기 시간(유예) 안에 다시 시작 → 전환 요청을 취소하고 이어서 재개
              try {
                await cancelSwitch(sw.switchId);
                applyServer(await request(), 'run');
              } catch (e2) {
                Alert.alert('타이머를 시작하지 못했어요', getErrorMessage(e2));
                return;
              }
            } else {
              // 다른 작업이 전환 대기 중이면 일반 오류 대신 전용 안내 팝업을 띄운다
              const diff = sw ? Date.parse(sw.readyAt) - Date.parse(current.serverTime) : 0;
              setSwitchWaitMinutes(Math.max(1, Math.ceil(diff / 60000)));
              setSwitchWaitVisible(true);
              return;
            }
          } else {
            // 화면이 알던 상태와 서버 상태가 어긋난 409: 서버의 현재 상태를 보고 맞는 방법으로 한 번 더 시도한다
            try {
              if (current && current.focusTodoId === task.id && current.state === 'RUNNING') {
                // 이미 이 작업이 실행 중 (중복 누름 등) → 화면만 서버에 맞춘다
                applyServer(current, 'run');
              } else if (current && current.focusTodoId != null && current.focusTodoId !== task.id) {
                // 다른 작업이 집중 대상으로 남아 있으면 시작·재개가 아니라 작업 전환이 필요하다
                Alert.alert(
                  '다른 작업이 진행 중이에요',
                  `'${current.focusTodoTitle ?? '다른 작업'}'을(를) 먼저 일시정지하거나 홈에서 전환해 주세요.`,
                );
                return;
              } else {
                // 시작과 재개 중 잘못 고른 경우: 일시정지한 작업은 재개, 그 외는 시작 API만 받는다
                const triedResume = (serverPausedRef.current && latestRef.current != null) || !!task.paused;
                const latest = await fetchLatestSessionId(task.id as number);
                if (triedResume) applyServer(await startTimer(task.id as number, latest), 'run');
                else if (latest != null) applyServer(await resumeTimer(task.id as number, latest), 'run');
                else throw e;
              }
            } catch (e3) {
              Alert.alert('타이머를 시작하지 못했어요', getErrorMessage(e3));
              return;
            }
          }
        } else {
          Alert.alert('타이머를 시작하지 못했어요', getErrorMessage(e));
          return;
        }
      } finally {
        setBusy(false);
      }
    } else {
      setStatus('running');
      setPausedFrom(null);
    }
    if (!startedAt) setStartedAt(new Date());
    if (wasOvertime) {
      // 초과 상태에서 재개 → 이어서 연장 확인 팝업
      setExtendMode('resume');
      setExtendVisible(true);
      setExtendCountdown(EXTEND_COUNTDOWN);
    }
  };
  const onPausePress = () => {
    setPausedFrom(status === 'overtime' ? 'overtime' : 'running');
    setPauseVisible(true);
  };
  const onPauseConfirm = async () => {
    setPauseVisible(false);
    if (task.id != null && sessionRef.current != null) {
      try {
        applyServer(await pauseTimer(task.id, sessionRef.current), 'pause');
      } catch (e) {
        Alert.alert('일시정지하지 못했어요', getErrorMessage(e));
        return;
      }
    } else {
      setStatus('idle');
    }
    setPauseCount((c) => c + 1);
  };

  const running = status === 'running' || status === 'overtime';
  const start = startedAt ?? new Date();
  const end = new Date(start.getTime() + totalSeconds * 1000);

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <AppText variant="todoDate" color={COLORS.textBody}>{formatKoreanDate(today)}</AppText>
        <AppText variant="todoScreenTitle" color={COLORS.textMain} numberOfLines={1} style={styles.title}>{task.title}</AppText>
        <CloseButton variant="circle" style={styles.close} onPress={() => navigation.goBack()} />
      </View>

      <View style={styles.middle}>
        <SpeechBubble text={running ? MSG_FOCUS : MSG_READY} />
        <Character size={256} style={styles.character} />
        <AppText variant="timerClock" color={timeColor} style={styles.time}>{timeText}</AppText>
      </View>

      <View style={styles.bottom}>
        <TimerProgressCard estimateLabel={estimateLabel} progress={progress} showProgress={hasEstimate} onPressInfo={() => setInfoVisible(true)} />
        {running ? (
          <View style={styles.actionRow}>
            <Pressable style={[styles.actionBtn, { backgroundColor: COLORS.fillMuted }]} onPress={onPausePress}>
              <View style={styles.pauseIcon}>
                <View style={styles.pauseBar} />
                <View style={styles.pauseBar} />
              </View>
              <AppText variant="timerBtnText" color={COLORS.textWeak}>일시 정지</AppText>
            </Pressable>
            <Pressable style={[styles.actionBtn, { backgroundColor: COLORS.fillDark }]} onPress={goComplete}>
              <AppText variant="timerBtnText" color={COLORS.textInverse}>완료</AppText>
            </Pressable>
          </View>
        ) : (
          <Pressable style={[styles.startBtn, { backgroundColor: COLORS.primary }]} onPress={onStart}>
            <AppText variant="timerStartText" color={COLORS.textInverse}>시작하기</AppText>
          </Pressable>
        )}
      </View>

      <ActionDialog
        visible={switchWaitVisible}
        title={`${switchWaitMinutes}분뒤 다른 작업으로 전환돼요!`}
        body="지금은 작업을 실행할 수 없어요."
        primaryLabel="확인"
        onPrimary={() => setSwitchWaitVisible(false)}
        onRequestClose={() => setSwitchWaitVisible(false)}
      />
      <PauseDialog visible={pauseVisible} onCancel={() => setPauseVisible(false)} onConfirm={onPauseConfirm} />
      <ExtendDialog
        visible={extendVisible}
        countdown={extendCountdown}
        title={extendTitle}
        onCancel={cancelExtend}
        onConfirm={confirmExtend}
      />
      <TaskInfoDialog
        visible={infoVisible}
        startText={formatKoreanTime(start)}
        endText={hasEstimate ? formatKoreanTime(end) : '-'}
        memo={task.memo?.trim() ? task.memo : '-'}
        onClose={() => setInfoVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background, paddingHorizontal: SPACING.screenH },
  header: { marginTop: 30 },
  title: { marginTop: 2, marginRight: 50 },
  close: { position: 'absolute', right: 0, top: 12 },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  character: { marginTop: 8 },
  time: { marginTop: 8, textAlign: 'center' },
  bottom: { paddingBottom: 16 },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 45 },
  actionBtn: { flex: 1, height: 60, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  startBtn: { marginTop: 45, height: 60, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  pauseIcon: { flexDirection: 'row', gap: 4 },
  pauseBar: { width: 3, height: 12, borderRadius: 5, backgroundColor: COLORS.iconWeak },
});
