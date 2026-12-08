import { useCallback, useRef, useState } from 'react';
import {
  View,
  Pressable,
  ScrollView,
  Alert,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import AppText from '../components/AppText';
import RoutineCard from '../components/RoutineCard';
import SwipeDeleteRow from '../components/SwipeDeleteRow';
import ChevronLeft from '../assets/icon/chevron-left-bold.svg';

import { COLORS } from '../constants/token';
import { RootStackParamList } from '../navigation/types';
import { getErrorMessage } from '../api/todoApi';
import {
  getRecurrenceRules,
  deleteRecurrenceRule,
  setRecurrenceRuleEnabled,
  type RecurrenceRule,
} from '../api/recurrenceApi';
import { ApiError } from '../api/apiClient';

type Props = NativeStackScreenProps<RootStackParamList, 'RecurrenceManage'>;

interface Routine {
  id: number;
  repeatLabel: string;
  title: string;
  startText: string;
  durationText: string;
  deadlineText: string;
  enabled: boolean;
  /** 수정·활성 변경 요청에 그대로 보내는 직전 응답의 updatedAt */
  updatedAt: string;
}

const DAY_LABELS: Record<string, string> = {
  MONDAY: '월요일',
  TUESDAY: '화요일',
  WEDNESDAY: '수요일',
  THURSDAY: '목요일',
  FRIDAY: '금요일',
  SATURDAY: '토요일',
  SUNDAY: '일요일',
};

const getRepeatLabel = (rule: RecurrenceRule) => {
  switch (rule.frequency) {
    case 'DAILY':
      return '매일';

    case 'WEEKLY':
      return rule.dayOfWeek
        ? `매주 ${DAY_LABELS[rule.dayOfWeek] ?? rule.dayOfWeek}`
        : '매주';

    case 'MONTHLY':
      return '매월';

    default:
      return rule.frequency;
  }
};

const formatTime = (time: string | null, allDay: boolean) => {
  if (allDay) return '종일';
  if (!time) return '-';

  const [hourText, minuteText] = time.split(':');
  const hour = Number(hourText);
  const minute = minuteText ?? '00';

  const ampm = hour < 12 ? 'AM' : 'PM';
  const hour12 = hour % 12 || 12;

  return `${ampm} ${String(hour12).padStart(2, '0')}:${minute}`;
};

const formatDuration = (minutes: number | null) => {
  if (minutes == null) return '-';

  if (minutes < 60) {
    return `${minutes}M`;
  }

  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  return remainingMinutes === 0
    ? `${hours}H`
    : `${hours}H ${remainingMinutes}M`;
};

const formatDeadline = (minutes: number | null) => {
  if (minutes == null) return '-';

  if (minutes < 60) {
    return `+${minutes}M`;
  }

  const hours = minutes / 60;

  return Number.isInteger(hours)
    ? `+${hours}H`
    : `+${hours.toFixed(1)}H`;
};

const mapRuleToRoutine = (rule: RecurrenceRule): Routine => ({
  id: rule.id,
  repeatLabel: getRepeatLabel(rule),
  title: rule.taskName,
  startText: formatTime(rule.scheduledTime, rule.allDay),
  durationText: formatDuration(
    rule.defaultUserEstimatedDurationMinutes,
  ),
  deadlineText: formatDeadline(
    rule.defaultDeadlineOffsetMinutes,
  ),
  enabled: rule.enabled,
  updatedAt: rule.updatedAt,
});

export default function RecurrenceManageScreen({ navigation }: Props) {
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // 현재 휴지통이 열려 있는 항목
  // 현재 휴지통이 열려 있는 항목
  const [openSwipeId, setOpenSwipeId] = useState<number | null>(null);

  // 토글 변경이 실패했을 때 카드의 켜짐 상태를 서버 값으로 되돌리기 위한 키
  const [cardVersion, setCardVersion] = useState(0);

  // 처음 한 번만 "불러오는 중"을 보여주고, 수정 화면에서 돌아올 때는 조용히 갱신
  const hasLoadedRef = useRef(false);

  const loadRoutines = useCallback(async () => {
    try {
      if (!hasLoadedRef.current) setLoading(true);
      setError(null);

      const response = await getRecurrenceRules();

      setRoutines(
        (response.items ?? []).map(mapRuleToRoutine),
      );
      hasLoadedRef.current = true;
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);

  // 화면에 들어올 때마다(수정 후 돌아올 때 포함) 목록 조회
  useFocusEffect(
    useCallback(() => {
      loadRoutines();
    }, [loadRoutines]),
  );

  // 휴지통을 누르면 서버에서 삭제한 뒤 목록에서 제거
  const handleDelete = async (item: Routine) => {
    try {
      await deleteRecurrenceRule(item.id);

      setRoutines((prev) =>
        prev.filter((r) => r.id !== item.id),
      );
    } catch (e) {
      Alert.alert('삭제하지 못했어요', getErrorMessage(e));
    } finally {
      setOpenSwipeId(null);
    }
  };

  // 켜기/끄기 토글을 서버에 반영. 실패하면 서버 값으로 되돌림
  const handleToggle = async (item: Routine, enabled: boolean) => {
    let failed = false;

    try {
      await setRecurrenceRuleEnabled(item.id, enabled, item.updatedAt);
    } catch (e) {
      failed = true;

      Alert.alert(
        '변경하지 못했어요',
        e instanceof ApiError && e.status === 409
          ? '다른 곳에서 먼저 바뀐 일정이에요. 최신 상태로 다시 불러왔어요.'
          : getErrorMessage(e),
      );
    }

    // 새 updatedAt과 서버의 실제 켜짐 상태를 받기 위해 목록을 다시 조회
    await loadRoutines();

    // 실패했다면 카드를 다시 그려서 토글을 서버 값으로 되돌림
    if (failed) setCardVersion((v) => v + 1);
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      {/* 상단 헤더 */}
      <View style={styles.header}>
        <Pressable
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          hitSlop={10}
        >
          <ChevronLeft
            width={7}
            height={13}
            color={COLORS.gray700}
          />
        </Pressable>

        <AppText
          variant="settingsHeaderTitle"
          color={COLORS.black}
          style={styles.headerTitle}
        >
          반복 일정 관리
        </AppText>
      </View>

      {/* 반복 일정 목록 */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        {loading ? (
          <AppText variant="bodySmall" color={COLORS.textWeak}>
            불러오는 중이에요.
          </AppText>
        ) : error ? (
          <View style={styles.empty}>
            <AppText
              variant="bodySmall"
              color={COLORS.textWeak}
            >
              {error}
            </AppText>

            <Pressable
              onPress={loadRoutines}
              style={styles.retryButton}
            >
              <AppText
                variant="bodySmall"
                color={COLORS.gray800}
              >
                다시 시도
              </AppText>
            </Pressable>
          </View>
        ) : routines.length > 0 ? (
          <View style={styles.list}>
            {routines.map((r) => (
              <SwipeDeleteRow
                key={`${r.id}-${cardVersion}`}
                onDelete={() => handleDelete(r)}
                isOpen={openSwipeId === r.id}
                onSwipeStart={() => {
                  setOpenSwipeId((current) =>
                    current === r.id ? current : null,
                  );
                }}
                onOpenChange={(open) => {
                  setOpenSwipeId(
                    open ? r.id : null,
                  );
                }}
              >
                <Pressable
                  onPress={() =>
                    navigation.navigate('RecurrenceEdit', {
                      id: r.id,
                      title: r.title,
                    })
                  }
                >
                  <RoutineCard
                    tag={r.repeatLabel}
                    title={r.title}
                    start={r.startText}
                    duration={r.durationText}
                    deadline={r.deadlineText}
                    defaultEnabled={r.enabled}
                    onToggle={(enabled) => handleToggle(r, enabled)}
                  />
                </Pressable>
              </SwipeDeleteRow>
            ))}
          </View>
        ) : (
          <AppText
            variant="bodySmall"
            color={COLORS.textWeak}
          >
            등록된 반복 일정이 없어요.
          </AppText>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.gray100,
    paddingHorizontal: 21,
  },

  header: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 17,
  },

  backButton: {
    position: 'absolute',
    left: 0,
    top: 13,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },

  headerTitle: {
    fontFamily: 'SUIT-Bold',
    fontSize: 18,
    lineHeight: 22,
    color: COLORS.black,
  },

  content: {
    paddingTop: 26,
    paddingBottom: 24,
  },

  list: {
    gap: 10,
  },

  empty: {
    alignItems: 'center',
    gap: 12,
  },

  retryButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: COLORS.white,
    borderRadius: 10,
  },
});
