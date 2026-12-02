
import { useCallback, useEffect, useState } from 'react';
import {
    View,
    Pressable,
    ScrollView,
    Alert,
    StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import AppText from '../components/AppText';
import RoutineCard from '../components/RoutineCard';
import SwipeDeleteRow from '../components/SwipeDeleteRow';
import ChevronLeft from '../assets/icon/chevron-left-bold.svg';

import { COLORS, SPACING } from '../constants/token';
import { RootStackParamList } from '../navigation/types';
import { getErrorMessage } from '../api/todoApi';
import {
    getRecurrenceRules,
    type RecurrenceRule,
} from '../api/recurrenceApi';

type Props = NativeStackScreenProps<RootStackParamList, 'RecurrenceManage'>;

interface Routine {
    id: number;
    repeatLabel: string;
    title: string;
    startText: string;
    durationText: string;
    deadlineText: string;
    enabled: boolean;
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
});

export default function RecurrenceManageScreen({ navigation }: Props) {
    const [routines, setRoutines] = useState<Routine[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const loadRoutines = useCallback(async () => {
        try {
            setLoading(true);
            setError(null);

            const response = await getRecurrenceRules();

            setRoutines(
                (response.items ?? []).map(mapRuleToRoutine),
            );
        } catch (e) {
            setError(getErrorMessage(e));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadRoutines();
    }, [loadRoutines]);

    // 휴지통을 누르면 삭제
    const handleDelete = async (item: Routine) => {
        try {
            // 삭제 API 연결 전까지는 화면에서만 제거
            setRoutines((prev) =>
                prev.filter((r) => r.id !== item.id),
            );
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
                    설정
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
                                key={r.id}
                                onDelete={() => handleDelete(r)}
                            >
                                <RoutineCard
                                    tag={r.repeatLabel}
                                    title={r.title}
                                    start={r.startText}
                                    duration={r.durationText}
                                    deadline={r.deadlineText}
                                    defaultEnabled={r.enabled}
                                    onToggle={(enabled) => {
                                        // 활성화/비활성화 API는 추후 연결
                                    }}
                                />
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
  
        paddingTop: 16,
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
