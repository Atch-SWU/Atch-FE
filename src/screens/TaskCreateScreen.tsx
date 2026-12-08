import { useMemo, useRef, useState } from 'react';
import * as Crypto from 'expo-crypto';
import { View, ScrollView, Pressable, Alert, TextInput, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import AppText from '../components/AppText';
import FormField from '../components/FormField';
import PeriodCard from '../components/PeriodCard';
import ToggleSwitch from '../components/ToggleSwitch';
import SubtaskList, { Subtask } from '../components/SubtaskList';
import TotalSummaryCard from '../components/TotalSummaryCard';
import DurationInput from '../components/DurationInput';
import { AiPredictPrompt, AiPredictResult } from '../components/AiPredictCard';
import DurationStepperDialog from '../components/DurationStepperDialog';
import TaskDetailDialog from '../components/TaskDetailDialog';
import AiLoadingDialog from '../components/AiLoadingDialog';
import ChevronLeft from '../assets/icon/chevron-left.svg';
import { COLORS, SPACING, TYPOGRAPHY } from '../constants/token';
import { RootStackParamList } from '../navigation/types';
import { createTodo, updateTodo, getErrorMessage } from '../api/todoApi';
import { checkRecurrenceRecommendations } from '../components/RecurrenceRecommendationHost';
import { ApiError } from '../api/apiClient';
import {
  createDecomposedTodos, createDraft, decomposeTask, predictTime, predictTimeBatch, Schedule,
} from '../api/aiApi';
import { toDateString, toTimeString, seoulWallClock } from '../utils/date';

type Props = NativeStackScreenProps<RootStackParamList, 'TaskCreate'>;

const DEFAULT_STEP_MIN = 10;
/** AI 제안 토큰은 10분 유효 → 저장 직전에 9분이 지났으면 같은 입력으로 다시 받아 토큰을 갱신 */
const TOKEN_REFRESH_MS = 9 * 60 * 1000;

/** AI 예측 한 번의 결과 (단건 또는 세부 분량 묶음) */
interface Prediction {
  minutes: number;
  baseMinutes: number;
  token: string;
  at: number;
  /** batch = 세부 분량 묶음 예측, single = 단일 작업 예측 (저장 시 같은 종류로만 선택 가능) */
  kind: 'batch' | 'single';
  /** 상세 확인 팝업에 보여줄 작업별 AI 제안시간 */
  items: Subtask[];
}

/** 서버가 한 번에 저장할 수 있는 세부 작업 최대 개수 */
const MAX_STEPS = 10;

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

function Section({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <AppText variant="formSection" color={COLORS.textBody}>{title}</AppText>
        {right}
      </View>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

export default function TaskCreateScreen({ navigation, route }: Props) {
  // 수정 모드: 기존 투두 값으로 채우고 저장 시 PUT. (세부 분량 나누기·AI 예측은 생성 때만 지원)
  const editing0 = route.params?.todo ?? null;
  const isEdit = editing0 != null;
  const init = useMemo(() => {
    if (!editing0) return null;
    const s = seoulWallClock(editing0.startAt);
    const e = seoulWallClock(editing0.dueAt);
    const secOfDay = (d: Date) => d.getHours() * 3600 + d.getMinutes() * 60;
    const allDayish = editing0.allDay || (secOfDay(s) === 0 && secOfDay(e) >= 24 * 3600 - 60);
    const est = editing0.userEstimatedDurationMinutes ?? 0;
    return {
      allDay: editing0.allDay,
      start: s, end: e,
      noTimes: allDayish,
      hours: est >= 60 ? String(Math.floor(est / 60)) : '',
      minutes: est > 0 && est % 60 > 0 ? String(est % 60) : '',
    };
  }, [editing0]);

  const [name, setName] = useState(editing0?.title ?? '');
  const [allDay, setAllDay] = useState(init?.allDay ?? false);
  // 캘린더에서 고른 날짜로 추가하는 경우 시작·종료 날짜 기본값으로 채운다
  const presetDate = useMemo(() => {
    const str = route.params?.startDate;
    if (!str || editing0) return null;
    const [y, m, d] = str.split('-').map(Number);
    return new Date(y, m - 1, d);
  }, [route.params?.startDate, editing0]);
  const [startDate, setStartDate] = useState<Date | null>(init?.start ?? presetDate);
  const [startTime, setStartTime] = useState<Date | null>(init && !init.noTimes ? init.start : null);
  const [endDate, setEndDate] = useState<Date | null>(init?.end ?? presetDate);
  const [endTime, setEndTime] = useState<Date | null>(init && !init.noTimes ? init.end : null);

  const [aiSplit, setAiSplit] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [addingStep, setAddingStep] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [subtasks, setSubtasks] = useState<Subtask[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  /** 방금 추가한 세부 분량 (SubtaskList가 바로 이름 편집 모드로 연다) */
  const [newStepId, setNewStepId] = useState<string | null>(null);

  const [hours, setHours] = useState(init?.hours ?? '');
  const [minutes, setMinutes] = useState(init?.minutes ?? '');
  const [prediction, setPrediction] = useState<Prediction | null>(null);
  const [aiApplied, setAiApplied] = useState(false);
  const [predicting, setPredicting] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);

  const [memo, setMemo] = useState(editing0?.memo ?? '');
  const [submitting, setSubmitting] = useState(false);
  // 같은 저장을 다시 보낼 때(네트워크 오류)는 같은 값을, 서버가 거절한 뒤 내용을 고쳐 다시 보낼 때는 새 값을 쓴다
  const creationRequestId = useRef(Crypto.randomUUID());
  // 서버 발급 AI 초안 (이 작업에서 AI 기능을 처음 쓸 때 한 번 받는다)
  const draftId = useRef<string | null>(null);
  // 세부 분량 나누기 결과의 원본 초안 ID / 원본 태스크명
  const decomp = useRef<{ id: string; sourceName: string } | null>(null);
  // 마지막으로 세부 분량을 나눌 때의 입력값. 껐다 켰을 때 같은 입력이면 저장해 둔 결과를 다시 보여준다.
  const decompKey = useRef<string | null>(null);

  const durationMin = (parseInt(hours || '0', 10) || 0) * 60 + (parseInt(minutes || '0', 10) || 0);
  const timedSubtasks = subtasks.filter((s) => s.minutes != null);
  const anyTimed = timedSubtasks.length > 0;
  const allTimed = subtasks.length > 0 && timedSubtasks.length === subtasks.length;
  const subtaskTotal = subtasks.reduce((sum, s) => sum + (s.minutes ?? 0), 0);
  const baseMin = allTimed ? subtaskTotal : durationMin;
  // 필수: 태스크 이름 / 기간 설정(시작·종료, 종료가 시작보다 빠르면 안 됨) / 예상 소요 시간
  // 시간은 선택: 날짜만 입력하면 시작은 00:00, 종료는 23:59로 본다 (같은 날이면 하루 종일)
  const periodFilled = startDate != null && endDate != null;
  const sameDay = periodFilled && startOfDay(endDate!) === startOfDay(startDate!);
  const noTimes = allDay || (startTime == null && endTime == null);
  const secOf = (d: Date) => d.getHours() * 3600 + d.getMinutes() * 60;
  const startSec = allDay || !startTime ? 0 : secOf(startTime);
  const endSec = allDay || !endTime ? 24 * 3600 - 1 : secOf(endTime);
  const periodValid =
    periodFilled && (startOfDay(endDate!) > startOfDay(startDate!) || (sameDay && (noTimes || endSec > startSec)));
  const hasSubtasks = aiSplit && subtasks.length > 0;
  /** 세부 분량을 모두 시간 입력해 '총 00분 · 0단계' 카드가 보이는 상태 */
  const showTotal = hasSubtasks && allTimed;
  const hideDirectInput = aiSplit;
  //예상 작업 소요 시간은 선택 사항으로 수정
  const canCreate = name.trim().length > 0 && periodValid;

  /** 서버에 보낼 일정 (서울 기준). 기간이 유효할 때만 호출 */
  const schedule = (): Schedule => {
    // 서버의 하루 종일은 시작·마감이 같은 날일 때만 가능하다. 여러 날을 시간 없이 고르면 00:00 ~ 23:59:59 로 보낸다.
    const asAllDay = noTimes && sameDay;
    return {
      startDate: toDateString(startDate!),
      startTime: asAllDay ? null : allDay || !startTime ? '00:00:00' : toTimeString(startTime),
      dueDate: toDateString(endDate!),
      dueTime: asAllDay ? null : allDay || !endTime ? '23:59:59' : toTimeString(endTime),
      allDay: asAllDay,
    };
  };
  const resetPeriod = () => {
    setAllDay(false);
    setStartDate(null);
    setStartTime(null);
    setEndDate(null);
    setEndTime(null);
  };
  const ensureDraft = async () => {
    if (!draftId.current) draftId.current = (await createDraft()).draftId;
    return draftId.current;
  };

  // 종료일이 없거나 시작일보다 빠르면 시작일과 동일하게 (하루 종일이면 시작일이 곧 종료일)
  const syncEnd = (start: Date) => {
    setEndDate((prev) => (prev == null || startOfDay(prev) < startOfDay(start) ? start : prev));
  };
  const onToggleAllDay = (v: boolean) => {
    setAllDay(v);
    if (!v) return;
    const start = startDate ?? new Date();
    setStartDate(start);
    syncEnd(start);
  };
  const onChangeStartDate = (d: Date) => {
    setStartDate(d);
    syncEnd(d);
  };

  /** 저장 직전 AI 제안 토큰이 만료될 수 있으면 같은 입력으로 다시 요청해 새 토큰을 받는다 */
  const freshToken = async (p: Prediction): Promise<string> => {
    if (Date.now() - p.at < TOKEN_REFRESH_MS) return p.token;
    const r = await requestPrediction();
    setPrediction(r);
    return r.token;
  };

  const onCreate = async () => {
    if (!canCreate || submitting || !startDate || !endDate) return;
    setSubmitting(true);
    if (editing0) {
      try {
        await updateTodo(editing0.id, {
          title: name.trim(),
          // 메모를 지우면 null 을 보내 서버의 메모를 삭제한다
          memo: memo.trim() || null,
          ...schedule(),
          // 소요 시간을 비우면 필드를 보내지 않아 서버의 예상 시간도 비워진다 (0 전송 금지)
          ...(durationMin > 0 ? { userEstimatedDurationMinutes: durationMin } : {}),
        });
        navigation.goBack();
      } catch (e) {
        const msg = e instanceof ApiError && e.status === 409
          ? '실행 중이거나 완료된 작업은 수정할 수 없어요. 일시정지한 뒤 다시 시도해 주세요.'
          : getErrorMessage(e);
        Alert.alert('태스크를 수정하지 못했어요', msg);
      } finally {
        setSubmitting(false);
      }
      return;
    }
    try {
      let choice: { draftId: string; selectedEstimateType: 'USER' | 'AI'; predictionToken?: string } | undefined;
      if (prediction && prediction.kind === (hasSubtasks ? 'batch' : 'single')) {
        choice = {
          draftId: hasSubtasks ? decomp.current!.id : draftId.current!,
          selectedEstimateType: aiApplied ? 'AI' : 'USER',
          predictionToken: await freshToken(prediction),
        };
      }
      if (hasSubtasks && decomp.current) {
        await createDecomposedTodos({
          creationRequestId: creationRequestId.current,
          decompositionDraftId: decomp.current.id,
          sourceTaskName: decomp.current.sourceName,
          memo: memo.trim() || null,
          ...schedule(),
          tasks: subtasks.map((st) => ({
            draftId: st.id,
            title: st.label,
            ...(st.minutes != null ? { userEstimatedDurationMinutes: st.minutes } : {}),
          })),
          estimateChoice: choice,
        });
      } else {
        await createTodo({
          title: name.trim(),
          memo: memo.trim() || null,
          ...schedule(),
          // 소요 시간을 비워 두면 필드를 보내지 않는다 (0을 보내면 서버가 400으로 거절할 수 있음)
          ...(durationMin > 0 ? { userEstimatedDurationMinutes: durationMin } : {}),
          creationRequestId: creationRequestId.current,
          estimateChoice: choice,
        });
        // 저장이 끝난 뒤 반복 일정 추천을 따로 확인 (기다리지 않고, 실패해도 저장에는 영향 없음)
        checkRecurrenceRecommendations();
      }
      navigation.goBack();
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 0) creationRequestId.current = Crypto.randomUUID();
      Alert.alert('태스크를 추가하지 못했어요', getErrorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  // AI 세부 분량 나누기: 초안 발급 → 작업 제안. 이 단계에서는 투두가 저장되지 않는다.
  const onToggleAi = async (v: boolean) => {
    setPrediction(null);
    setAiApplied(false);
    setNewStepId(null);
    // 끌 때는 나눠 둔 분량을 지우지 않고 숨기기만 한다 (서버는 한 작업당 한 번만 나눠 주므로)
    if (!v) { setAiSplit(false); return; }
    if (!name.trim() || !periodValid) {
      Alert.alert('AI 세부 분량 나누기', '태스크 이름과 기간을 먼저 입력해 주세요.');
      return;
    }
    const key = JSON.stringify([name.trim(), aiPrompt.trim(), memo.trim(), schedule()]);
    const cached = decomp.current != null && subtasks.length > 0;
    if (cached && decompKey.current === key) {
      setAiSplit(true);
      return;
    }
    setAiSplit(true);
    setAiLoading(true);
    try {
      // 입력이 바뀌었으면 새 초안으로 다시 나눈다
      if (cached) { draftId.current = null; decomp.current = null; }
      const draft = await ensureDraft();
      const res = await decomposeTask({
        draftId: draft,
        title: name.trim(),
        taskDescription: aiPrompt.trim() || null,
        memo: memo.trim() || null,
        ...schedule(),
      });
      decomp.current = { id: res.decompositionDraftId, sourceName: res.sourceTaskName ?? name.trim() };
      decompKey.current = key;
      setSubtasks(res.steps.map((st) => ({ id: st.draftId, label: st.title, minutes: null })));
    } catch (e) {
      setAiSplit(false);
      setSubtasks([]);
      decomp.current = null;
      decompKey.current = null;
      Alert.alert('세부 분량을 나누지 못했어요', getErrorMessage(e));
    } finally {
      setAiLoading(false);
    }
  };

  /** AI 시간 예측: 세부 분량이 있으면 묶음 예측, 없으면 단건 예측 */
  const requestPrediction = async (): Promise<Prediction> => {
    if (hasSubtasks && anyTimed && decomp.current) {
      // 예상 시간을 입력한 세부 작업만 보정을 요청한다 (저장 요청의 시간 입력 항목과 일치해야 함)
      const res = await predictTimeBatch({
        decompositionDraftId: decomp.current.id,
        sourceTaskName: decomp.current.sourceName,
        memo: memo.trim() || null,
        tasks: timedSubtasks.map((st) => ({ draftId: st.id, title: st.label, userEstimatedDurationMinutes: st.minutes ?? 0 })),
      });
      return {
        minutes: res.totalAiEstimatedDurationMinutes,
        baseMinutes: res.totalUserEstimatedDurationMinutes,
        token: res.predictionToken,
        at: Date.now(),
        kind: 'batch',
        items: res.predictions.map((p) => ({
          id: p.draftId,
          label: subtasks.find((st) => st.id === p.draftId)?.label ?? '',
          minutes: p.aiEstimatedDurationMinutes,
        })),
      };
    }
    const draft = await ensureDraft();
    const res = await predictTime({
      draftId: draft,
      title: name.trim(),
      memo: memo.trim() || null,
      userEstimatedDurationMinutes: durationMin,
    });
    return {
      minutes: res.prediction.aiEstimatedDurationMinutes,
      baseMinutes: durationMin,
      token: res.predictionToken,
      at: Date.now(),
      kind: 'single',
      items: [{ id: 'single', label: name.trim(), minutes: res.prediction.aiEstimatedDurationMinutes }],
    };
  };

  const onPredict = async () => {
    if (predicting) return;
    if (!name.trim()) { Alert.alert('AI 시간 예측', '태스크 이름을 먼저 입력해 주세요.'); return; }
    setPredicting(true);
    try {
      setPrediction(await requestPrediction());
      setAiApplied(false);
    } catch (e) {
      Alert.alert('시간을 예측하지 못했어요', getErrorMessage(e));
    } finally {
      setPredicting(false);
    }
  };

  // 세부 분량을 고치면 이전 AI 예측은 더 이상 맞지 않으므로 버린다
  const resetPrediction = () => { setPrediction(null); setAiApplied(false); };
  // 묶음 제안 토큰은 예측 때 보낸 메모와 같은 메모로만 저장할 수 있어, 메모가 바뀌면 제안을 다시 받게 한다
  const onChangeMemo = (v: string) => {
    setMemo(v);
    if (prediction?.kind === 'batch') resetPrediction();
  };

  /** 세부 분량 이름 수정 (SubtaskList 인라인 편집에서 호출) */
  const renameStep = (id: string, label: string) => {
    setSubtasks((prev) => prev.map((s) => (s.id === id ? { ...s, label } : s)));
    resetPrediction();
  };
  const deleteStep = (id: string) => {
    const rest = subtasks.filter((s) => s.id !== id);
    setSubtasks(rest);
    resetPrediction();
    // 다 지우면 AI 세부 분량 나누기를 끈 상태로 돌아간다 (저장에는 최소 1개가 필요)
    if (rest.length === 0) setAiSplit(false);
  };

  /** 세부 분량 직접 추가: 서버에서 자식 초안을 받아 목록 끝에 넣고 바로 이름 편집 모드로 연다 */
  const addStep = async () => {
    if (!decomp.current || addingStep || subtasks.length >= MAX_STEPS) return;
    setAddingStep(true);
    try {
      const d = await createDraft(decomp.current.id);
      setSubtasks((prev) => [...prev, { id: d.draftId, label: '새 세부 분량', minutes: null }]);
      setNewStepId(d.draftId);
      resetPrediction();
    } catch (e) {
      Alert.alert('세부 분량을 추가하지 못했어요', getErrorMessage(e));
    } finally {
      setAddingStep(false);
    }
  };

  const editing = subtasks.find((s) => s.id === editingId);
  const saveStep = (m: number) => {
    setSubtasks((prev) => prev.map((s) => (s.id === editingId ? { ...s, minutes: m } : s)));
    setEditingId(null);
    setPrediction(null);
    setAiApplied(false);
  };

  // 적용하기 = AI 제안시간을 선택 (직접 입력한 시간은 그대로 보존되고, 저장할 때 estimateChoice 로 전달)
  const applyPrediction = () => setAiApplied((v) => !v);

  const detailItems: Subtask[] = prediction?.items ?? [];

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} hitSlop={10} onPress={() => navigation.goBack()}>
          <ChevronLeft width={20} height={20} color={COLORS.textBody} />
        </Pressable>
        <AppText variant="formHeaderTitle" color={COLORS.textMain} style={styles.headerTitle}>{isEdit ? '태스크 수정' : '태스크 추가'}</AppText>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <Section title="태스크 이름">
          <FormField value={name} onChangeText={setName} placeholder="태스크 이름을 입력해 주세요." />
        </Section>

        <Section
          title="기간 설정"
          // right={
          //   <Pressable style={styles.resetBtn} onPress={resetPeriod} hitSlop={8}>
          //     <AppText variant="formResetText" color={COLORS.textBody}>초기화</AppText>
          //   </Pressable>
          // }
        >
          <PeriodCard
            allDay={allDay}
            onToggleAllDay={onToggleAllDay}
            startDate={startDate}
            startTime={startTime}
            endDate={endDate}
            endTime={endTime}
            onChangeStartDate={onChangeStartDate}
            onChangeStartTime={setStartTime}
            onChangeEndDate={setEndDate}
            onChangeEndTime={setEndTime}
          />
        </Section>

        {!isEdit && (
        <Section title="태스크 나누기">
          <View style={styles.aiCard}>
            <View style={styles.aiRow}>
              <AppText variant="formRowText" color={COLORS.textStrong}>AI로 나누기</AppText>
              <ToggleSwitch variant="form" value={aiSplit} onValueChange={onToggleAi} />
            </View>
            <TextInput
              value={aiPrompt}
              onChangeText={(v) => setAiPrompt(v.replace(/[\r\n]+/g, ' '))}
              placeholder="AI가 작업을 나눌 때 참고할 내용을 적어주세요"
              placeholderTextColor={COLORS.textPlaceholder}
              multiline
              submitBehavior="blurAndSubmit"
              maxLength={200}
              textAlignVertical="top"
              style={styles.aiInput}
            />
          </View>
          {aiSplit && subtasks.length > 0 && (
            <View style={styles.stack}>
              <SubtaskList
                items={subtasks}
                onPressChip={setEditingId}
                onEditLabel={renameStep}
                onDelete={deleteStep}
                onAdd={subtasks.length < MAX_STEPS ? addStep : undefined}
                adding={addingStep}
                autoEditId={newStepId}
              />
              {showTotal && <TotalSummaryCard totalMinutes={subtaskTotal} stepCount={subtasks.length} />}
            </View>
          )}
        </Section>
        )}

        <Section title="소요 시간">
          <View style={styles.stack4}>
            {!hideDirectInput && (
              <DurationInput hours={hours} minutes={minutes} onChangeHours={setHours} onChangeMinutes={setMinutes} />
            )}
            {isEdit ? null : prediction == null ? (
              <AiPredictPrompt enabled={(hasSubtasks ? anyTimed : durationMin > 0) && !predicting} predicting={predicting} onPredict={onPredict} />
            ) : (
              <AiPredictResult
                predictedMinutes={prediction.minutes}
                baseMinutes={prediction.baseMinutes}
                hasSubtasks={hasSubtasks}
                applied={aiApplied}
                onDetail={() => setDetailOpen(true)}
                onApply={applyPrediction}
              />
            )}
          </View>
        </Section>

        <Section title="메모">
          <FormField value={memo} onChangeText={onChangeMemo} placeholder="메모를 입력해 주세요." multiline height={110} />
        </Section>
      </ScrollView>

      <View style={styles.bottomBar}>
        <Pressable
          disabled={!canCreate || submitting}
          onPress={onCreate}
          style={[styles.createBtn, { backgroundColor: canCreate ? COLORS.primary : COLORS.fillDisabled, opacity: submitting ? 0.6 : 1 }]}
        >
          <AppText variant="createBtnText" color={COLORS.textInverse}>{isEdit ? '저장하기' : '추가하기'}</AppText>
        </Pressable>
      </View>

      <AiLoadingDialog visible={aiLoading} />
      <DurationStepperDialog
        visible={editingId != null}
        initialMinutes={editing?.minutes ?? DEFAULT_STEP_MIN}
        onCancel={() => setEditingId(null)}
        onSave={saveStep}
      />
      <TaskDetailDialog
        visible={detailOpen}
        items={detailItems}
        totalMinutes={prediction?.minutes ?? 0}
        onClose={() => setDetailOpen(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  header: { height: 30, marginTop: 8, marginBottom: 12, paddingHorizontal: SPACING.screenH, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backBtn: { width: 30, height: 30, alignItems: 'flex-start', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center' },
  headerSpacer: { width: 30 },
  scroll: { flex: 1 },
  content: { paddingHorizontal: SPACING.screenH, paddingBottom: 24 },
  section: { marginBottom: 21 },
  sectionBody: { marginTop: 4 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  resetBtn: { height: 24, paddingHorizontal: 9, borderRadius: 12, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center' },
  // 피그마 344:3088: 카드 360x123, 패딩 21/19, 토글 행 29h, 간격 12, 입력창 44h r9 (배경 gray100)
  aiCard: {
    borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, backgroundColor: COLORS.surface,
    paddingHorizontal: 21, paddingVertical: 19, gap: 12,
  },
  aiRow: { height: 29, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  aiInput: {
    ...TYPOGRAPHY.formAiInput, minHeight: 44, borderRadius: 9, backgroundColor: COLORS.fillSoft,
    paddingHorizontal: 14, paddingTop: 14, paddingBottom: 14, color: COLORS.textStrong,
  },
  stack: { marginTop: 6, gap: 6 },
  stack4: { gap: 4 },
  bottomBar: { paddingHorizontal: SPACING.screenH, paddingTop: 12, paddingBottom: 16, backgroundColor: COLORS.background },
  createBtn: { height: 60, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});