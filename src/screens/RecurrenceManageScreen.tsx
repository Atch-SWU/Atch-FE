import { useEffect, useState } from 'react';
import { View, Pressable, ScrollView, Alert, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import AppText from '../components/AppText';
import RoutineCard from '../components/RoutineCard';
import SwipeDeleteRow from '../components/SwipeDeleteRow';
import ChevronLeft from '../assets/icon/chevron-left-bold.svg';
import { COLORS, SPACING } from '../constants/token';
import { RootStackParamList } from '../navigation/types';
import { getErrorMessage } from '../api/todoApi';
// import { fetchRoutines, deleteRoutine } from '../api/recurrenceApi'; // 실제 API에 맞게 작성

// 아래 필드명은 예시입니다. 실제 API 응답에 맞게 바꿔 주세요.
interface Routine {
  id: number;
  repeatLabel: string;
  title: string;
  startText: string;
  durationText: string;
  deadlineText: string;
  enabled: boolean;
}

type Props = NativeStackScreenProps<RootStackParamList, 'RecurrenceManage'>;

export default function RecurrenceManageScreen({ navigation }: Props) {
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        // const data = await fetchRoutines();
        // if (alive) setRoutines(data);
      } catch (e) {
        if (alive) setError(getErrorMessage(e));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // 휴지통을 누르면 바로 삭제
  const handleDelete = async (item: Routine) => {
    try {
      // await deleteRoutine(item.id);
      setRoutines((prev) => prev.filter((r) => r.id !== item.id));
    } catch (e) {
      Alert.alert('삭제하지 못했어요', getErrorMessage(e));
    }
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
          <ChevronLeft width={7} height={13} color={COLORS.gray700} />
        </Pressable>

        <AppText
          variant="settingsHeaderTitle"
          color={COLORS.black}
          style={styles.headerTitle}
        >
          설정
        </AppText>
      </View>

      {/* 반복 일정 목록 */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        {routines.length > 0 ? (
          <View style={styles.list}>
            {routines.map((r) => (
              <SwipeDeleteRow key={r.id} onDelete={() => handleDelete(r)}>
                <RoutineCard
                  tag={r.repeatLabel}
                  title={r.title}
                  start={r.startText}
                  duration={r.durationText}
                  deadline={r.deadlineText}
                  defaultEnabled={r.enabled}
                  onToggle={(enabled) => {
                    // TODO: 토글 변경 API 호출
                  }}
                />
              </SwipeDeleteRow>
            ))}
          </View>
        ) : (
          <AppText variant="bodySmall" color={COLORS.textWeak}>
            {error ?? (loading ? '불러오는 중이에요.' : '등록된 반복 일정이 없어요.')}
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

    section: {
        marginTop: 26,
    },

    sectionTitle: {
        fontFamily: 'SUIT-Bold',
        fontSize: 15,
        lineHeight: 20,
        color: COLORS.gray700,
    },

  content: {
    paddingHorizontal: SPACING.screenH,
    paddingTop: 16,
    paddingBottom: 24,
  },
  list: { gap: 10 },
});