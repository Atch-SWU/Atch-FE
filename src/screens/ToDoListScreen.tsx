import { useCallback, useState } from 'react';
import Character from '../components/Character';
import { View, ScrollView, Alert, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import AppText from '../components/AppText';
import ScreenHeader, { HEADER_LIFT } from '../components/ScreenHeader';
import WeekCalendar, { SelDate } from '../components/WeekCalendar';
import ProgressCard from '../components/ProgressCard';
import TaskListItem from '../components/TaskListItem';
import CompletedTaskRow from '../components/CompletedTaskRow';
import DeleteTaskDialog from '../components/DeleteTaskDialog';
import { COLORS, SPACING } from '../constants/token';
import { RootStackParamList } from '../navigation/types';
import { useTodosByDate } from '../hooks/useTodosByDate';
import { useCurrentTimer } from '../hooks/useCurrentTimer';
import { chipText, deleteTodo, fetchTodoDates, estimateLine, estimateText, focusText, isStarted, reopenTodo, getErrorMessage, isDueToday, progressText, TodoResponse } from '../api/todoApi';
import { toDateString } from '../utils/date';

const now = new Date();
const TODAY: SelDate = { y: now.getFullYear(), m: now.getMonth(), day: now.getDate() };
const WEEKDAY_KR = ['일', '월', '화', '수', '목', '금', '토'];

export default function ToDoListScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [scrollLocked, setScrollLocked] = useState(false);
  const [selected, setSelected] = useState<SelDate>(TODAY);
  const [deleteTarget, setDeleteTarget] = useState<TodoResponse | null>(null);
  // 밀어서 휴지통·연필이 열린 항목 (한 번에 하나만 열림)
  const [openId, setOpenId] = useState<number | null>(null);
  const swipeProps = (id: number) => ({
    isOpen: openId === id,
    onOpenChange: (open: boolean) =>
      setOpenId((prev) => (open ? id : prev === id ? null : prev)),
    // 다른 항목을 밀기 시작하면 열려 있던 항목은 닫는다
    onSwipeStart: () => setOpenId((prev) => (prev === id ? prev : null)),
  });

  const isToday = selected.y === TODAY.y && selected.m === TODAY.m && selected.day === TODAY.day;
  const dateStr = toDateString(new Date(selected.y, selected.m, selected.day));
  const todayStr = toDateString(new Date(TODAY.y, TODAY.m, TODAY.day));
  const { items, setItems, loading, error, reload } = useTodosByDate(dateStr);
  const { timer } = useCurrentTimer();

  // 할 일이 있는 날짜 점 표시: 보고 있는 달(앞뒤 일주일 여유) 범위를 조회. 화면에 돌아올 때마다 다시 불러온다.
  const [viewMonth, setViewMonth] = useState({ y: selected.y, m: selected.m });
  const [markedDates, setMarkedDates] = useState<Set<string>>(new Set());
  useFocusEffect(
    useCallback(() => {
      const from = toDateString(new Date(viewMonth.y, viewMonth.m, 1 - 7));
      const to = toDateString(new Date(viewMonth.y, viewMonth.m + 1, 7));
      let alive = true;
      fetchTodoDates(from, to).then((d) => { if (alive) setMarkedDates(d); }).catch(() => { });
      return () => { alive = false; };
    }, [viewMonth]),
  );
  // 진행중 영역: 실행 중인 작업 + 일시정지(또는 완료 취소로 되돌린) 작업
  const startedTasks = items
    .filter((t) => t.status !== 'COMPLETED' && isStarted(t))
    .sort((a, b) => Number(b.status === 'IN_PROGRESS') - Number(a.status === 'IN_PROGRESS'));
  // 실행 중인 구간까지 포함한 서버 타이머 값을 우선 사용
  const secondsOf = (t: TodoResponse) =>
    t.status === 'IN_PROGRESS' && timer && timer.focusTodoId === t.id ? timer.totalDurationSeconds : t.actualDurationSeconds;
  const waiting = items.filter((t) => (t.status === 'PENDING' || t.status === 'PAUSED') && !isStarted(t));
  const overdueTasks = waiting.filter((t) => t.overdue);
  const dayTasks = waiting.filter((t) => !t.overdue);
  const doneTasks = items.filter((t) => t.status === 'COMPLETED');
  // 남은 할 일(진행중·마감 초과 포함)이 없고 완료한 작업만 있는 상태
  const allDone =
    !loading && !error &&
    startedTasks.length === 0 && overdueTasks.length === 0 && dayTasks.length === 0 &&
    doneTasks.length > 0;
  // 오늘 할 일만 없고 진행중·마감 초과 작업이 있으면 '오늘 할 일' 영역을 아예 숨긴다
  const hideDaySection = !loading && !error && dayTasks.length === 0 && (startedTasks.length > 0 || overdueTasks.length > 0);
  // 아무 작업도 없는 상태 (완료 작업도 없음)
  const noTasks = !loading && !error && items.length === 0;
  const dow = WEEKDAY_KR[new Date(selected.y, selected.m, selected.day).getDay()];

  const onEdit = (t: TodoResponse) => {
    if (t.status === 'IN_PROGRESS') {
      Alert.alert('작업을 수정할 수 없어요', '실행 중인 작업은 일시정지한 뒤 수정해 주세요.');
      return;
    }
    navigation.navigate('TaskCreate', { todo: t });
  };

  // 체크를 누르면 완료 취소 → 진행했던 시간은 서버에 남아 있어 남은 시간으로 다시 목록에 올라간다
  const onReopen = async (id: number) => {
    try {
      await reopenTodo(id);
      reload();
    } catch (e) {
      Alert.alert('완료를 취소하지 못했어요', getErrorMessage(e));
    }
  };

  const confirmDelete = async () => {
    const target = deleteTarget;
    setDeleteTarget(null);
    if (!target) return;
    try {
      await deleteTodo(target.id);
      setItems((prev) => prev.filter((t) => t.id !== target.id));
    } catch (e) {
      Alert.alert('삭제하지 못했어요', getErrorMessage(e));
    }
  };

  return (
    <View style={styles.root}>
      <ScreenHeader
        date={`${selected.m + 1}월 ${selected.day}일 ${dow}요일`}
        title="To Do List"
        // 캘린더에서 고른 날짜를 시작 날짜 기본값으로 넘긴다 (과거 날짜는 서버가 거절하므로 오늘 이후만)
        onPressAdd={() => navigation.navigate('TaskCreate', dateStr >= todayStr ? { startDate: dateStr } : undefined)}
      />

      <ScrollView
        scrollEnabled={!scrollLocked}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 130 }]}
      >
        {/* 캘린더 (주간 ↔ 월간) */}
        <View style={styles.calWrap}>
          <WeekCalendar
            selected={selected}
            onSelectDate={setSelected}
            onGrab={() => setScrollLocked(true)}
            onRelease={() => setScrollLocked(false)}
            markedDates={markedDates}
            onViewMonthChange={(y, m) => setViewMonth((p) => (p.y === y && p.m === m ? p : { y, m }))}
          />
        </View>

        {/* 진행중 */}
        {startedTasks.length > 0 ? (
          <>
            <AppText variant="todoSection" color={COLORS.textMain} style={styles.label}>진행중</AppText>
            <View style={styles.block}>
              {startedTasks.map((t) => (
                <ProgressCard
                  key={t.id}
                  badgeLabel={isDueToday(t, todayStr) ? '오늘 마감!' : t.status === 'IN_PROGRESS' ? '진행중' : '일시정지'}
                  parent={t.sourceTaskName ?? undefined}
                  title={t.title}
                  estimateText={estimateLine(t)}
                  progressText={progressText(t, secondsOf(t))}
                  onPlay={() =>
                    navigation.navigate('Timer', {
                      task: { id: t.id, title: t.title, estimateText: estimateText(t), elapsedSec: t.actualDurationSeconds, paused: t.status === 'PAUSED' },
                    })
                  }
                />
              ))}
            </View>
          </>
        ) : null}

        {/* 마감 초과 */}
        {overdueTasks.length > 0 ? (
          <>
            <AppText variant="todoSection" color={COLORS.textMain} style={styles.label}>마감 초과</AppText>
            <View style={styles.list}>
              {overdueTasks.map((t) => (
                <TaskListItem
                  key={t.id}
                  parent={t.sourceTaskName ?? undefined}
                  title={t.title}
                  estimateText={chipText(t)}
                  onDelete={() => setDeleteTarget(t)}
                  onEdit={() => onEdit(t)}
                  {...swipeProps(t.id)}
                />
              ))}
            </View>
          </>
        ) : null}

        {/* 오늘 할 일 */}
        {hideDaySection ? null : (
        <>
        <AppText variant="todoSection" color={COLORS.textMain} style={styles.label}>
          {isToday ? '오늘 할 일' : '할 일'}
        </AppText>
        <View style={styles.list}>
          {dayTasks.length > 0 ? (
            dayTasks.map((t) => (
              <TaskListItem
                key={t.id}
                parent={t.sourceTaskName ?? undefined}
                title={t.title}
                estimateText={chipText(t)}
                onDelete={() => setDeleteTarget(t)}
                  onEdit={() => onEdit(t)}
                {...swipeProps(t.id)}
              />
            ))
          ) : allDone ? (
            // 할 일을 모두 끝냈을 때의 빈 화면
            <View style={styles.allDone}>
              <Character size={190} style={styles.allDoneImage} />
              <AppText variant="popupSub" color={COLORS.gray400} style={styles.allDoneText}>
                모든 작업을 완료했어요!
              </AppText>
            </View>
          ) : noTasks ? (
            // 등록된 작업이 하나도 없을 때의 빈 화면
            <View style={styles.allDone}>
              <Character size={190} style={styles.allDoneImage} />
              <AppText variant="popupSub" color={COLORS.gray400} style={styles.allDoneText}>
                등록된 할 일이 없어요!
              </AppText>
            </View>
          ) : (
            <AppText variant="bodySmall" color={COLORS.textWeak}>
              {error ?? (loading ? '불러오는 중이에요.' : '')}
            </AppText>
          )}
        </View>
        </>
        )}

        {/* 완료 작업 */}
        {doneTasks.length > 0 ? (
          <>
            <AppText variant="todoSection" color={COLORS.textMain} style={styles.label}>완료 작업</AppText>
            <View style={styles.list}>
              {doneTasks.map((d) => (
                <CompletedTaskRow key={d.id} title={d.title} subText={focusText(d)} onPressCheck={() => onReopen(d.id)} />
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>

      <DeleteTaskDialog
        visible={deleteTarget !== null}
        taskTitle={deleteTarget?.title ?? ''}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  content: { paddingHorizontal: SPACING.screenH },
  calWrap: { marginTop: 30 - HEADER_LIFT },
  label: { marginTop: 30 },
  block: { marginTop: 12, gap: 10 },
  list: { marginTop: 12, gap: 10 },
  allDone: { alignItems: 'center', paddingTop: 36 },
  // 피그마의 연한 회색 캐릭터: 원본 캐릭터를 흐리게 표시해 비슷한 톤을 냄
  allDoneImage: { opacity: 0.15 },
  allDoneText: { marginTop: 28, textAlign: 'center' },
});
