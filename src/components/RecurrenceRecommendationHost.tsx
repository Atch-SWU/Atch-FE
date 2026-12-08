import { useEffect, useState } from 'react';
import { View, Pressable, Modal, StyleSheet } from 'react-native';

import AppText from './AppText';
import { COLORS } from '../constants/token';
import { ApiError } from '../api/apiClient';
import {
    getRecurrenceRecommendations,
    registerRecurrenceRecommendation,
    skipRecurrenceRecommendation,
    dismissRecurrenceRecommendation,
    getRecurrenceRules,
    setRecurrenceRuleEnabled,
    deleteRecurrenceRule,
    type RecurrenceRecommendation,
} from '../api/recurrenceApi';

// ===== 추천 확인 이벤트 =====
// 투두 생성 화면은 저장 직후 바로 닫히므로, 추천 조회는 화면 밖에서 따로 실행하고
// 앱 전체에 한 번 올려 둔 이 팝업(Host)이 결과를 받아 보여준다.
type Listener = (items: RecurrenceRecommendation[]) => void;

let listener: Listener | null = null;

/**
 * 투두 생성이 성공한 뒤 호출한다. 기다리지 않아도 되고, 실패하면 조용히 넘어간다
 * (추천 조회가 실패해도 이미 저장된 투두에는 영향이 없다).
 */
export async function checkRecurrenceRecommendations() {
    try {
        const items = await getRecurrenceRecommendations();

        if (items.length > 0) listener?.(items);
    } catch {
        // 추천 오류는 사용자에게 알리지 않는다
    }
}

// ===== 표시용 변환 =====
const DAY_LABELS: Record<string, string> = {
    MONDAY: '월요일',
    TUESDAY: '화요일',
    WEDNESDAY: '수요일',
    THURSDAY: '목요일',
    FRIDAY: '금요일',
    SATURDAY: '토요일',
    SUNDAY: '일요일',
};

/** 예) "매주 화요일 오후 02:00" */
function describe(item: RecurrenceRecommendation): string {
    const cycle =
        item.frequency === 'WEEKLY'
            ? `매주 ${item.dayOfWeek ? DAY_LABELS[item.dayOfWeek] ?? '' : ''}`.trim()
            : '매일';

    if (item.allDay || !item.scheduledTime) return `${cycle} 하루종일`;

    const [hourText, minuteText] = item.scheduledTime.split(':');
    const hour = Number(hourText);
    const ampm = hour < 12 ? '오전' : '오후';
    const hour12 = String(hour % 12 || 12).padStart(2, '0');

    return `${cycle} ${ampm} ${hour12}:${minuteText ?? '00'}`;
}

/** 분 → "1시간 30분" */
function formatMinutes(total: number): string {
    const hours = Math.floor(total / 60);
    const minutes = total % 60;

    if (hours > 0 && minutes > 0) return `${hours}시간 ${minutes}분`;
    if (hours > 0) return `${hours}시간`;

    return `${minutes}분`;
}

/** 등록 완료 안내 문구 */
function nextRunText(item: RecurrenceRecommendation): string {
    if (item.frequency === 'WEEKLY' && item.dayOfWeek) {
        return `다음 할 일은 다음주 ${DAY_LABELS[item.dayOfWeek] ?? ''}에 자동으로 생겨요`;
    }

    return '다음 할 일은 내일 자동으로 생겨요';
}

// 시각 지정 규칙의 마감 간격 기본값이 추천에 없을 때 쓰는 값(분)
const FALLBACK_DEADLINE_MINUTES = 60;

type Action = 'register' | 'skip' | 'dismiss';

/** 앱 최상단에 한 번만 올려 두는 반복 일정 추천 팝업 */
export default function RecurrenceRecommendationHost() {
    const [queue, setQueue] = useState<RecurrenceRecommendation[]>([]);
    // suggest: 추천 팝업 / done: "반복 일정으로 등록했어요" 팝업
    const [phase, setPhase] = useState<'suggest' | 'done'>('suggest');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        listener = (items) => {
            setError(null);
            // 이미 떠 있는 추천과 같은 것은 중복해서 넣지 않음 (patternId로 식별)
            setQueue((prev) => {
                const known = new Set(prev.map((p) => p.patternId));

                return [...prev, ...items.filter((i) => !known.has(i.patternId))];
            });
        };

        return () => {
            listener = null;
        };
    }, []);

    const current = queue[0];

    const next = () => {
        setQueue((prev) => prev.slice(1));
        setPhase('suggest');
        setError(null);
    };

    const template = current?.templateSuggestion;
    const deadlineMinutes =
        template?.defaultDeadlineOffsetMinutes ??
        (current?.allDay ? 1440 : FALLBACK_DEADLINE_MINUTES);
    const durationMinutes = template?.defaultUserEstimatedDurationMinutes ?? null;

    const run = async (action: Action) => {
        if (!current || busy) return;

        setBusy(true);
        setError(null);

        try {
            if (action === 'register') {
                await registerRecurrenceRecommendation(current.patternId, {
                    memo: template?.memo ?? null,
                    defaultDeadlineOffsetMinutes: deadlineMinutes,
                    defaultUserEstimatedDurationMinutes: durationMinutes,
                    expectedUpdatedAt: current.updatedAt,
                });

                // 등록 완료 팝업으로 전환 (추천은 아직 닫지 않음)
                setPhase('done');
            } else if (action === 'skip') {
                await skipRecurrenceRecommendation(current.patternId, current.updatedAt);
                next();
            } else {
                await dismissRecurrenceRecommendation(current.patternId, current.updatedAt);
                next();
            }
        } catch (e) {
            if (e instanceof ApiError && (e.status === 409 || e.status === 404)) {
                // 이미 바뀐 추천이라 이 추천은 닫는다 (다음에 조회하면 최신 상태로 다시 나옴)
                next();
            } else {
                setError(
                    e instanceof Error
                        ? e.message
                        : '처리하지 못했어요. 다시 시도해 주세요.',
                );
            }
        } finally {
            setBusy(false);
        }
    };

    // 등록 완료 팝업의 "일시 정지" / "취소"
    // 등록 응답에 규칙 정보가 명세에 없어, 목록에서 sourcePatternId로 방금 만든 규칙을 찾는다.
    const handleAfterRegister = async (action: 'pause' | 'cancel') => {
        if (!current || busy) return;

        setBusy(true);
        setError(null);

        try {
            const { items } = await getRecurrenceRules();
            const rule = items.find((r) => r.sourcePatternId === current.patternId);

            if (!rule) throw new Error('등록된 반복 일정을 찾지 못했어요.');

            if (action === 'pause') {
                await setRecurrenceRuleEnabled(rule.id, false, rule.updatedAt);
            } else {
                await deleteRecurrenceRule(rule.id);
            }

            next();
        } catch (e) {
            setError(
                e instanceof Error
                    ? e.message
                    : '처리하지 못했어요. 다시 시도해 주세요.',
            );
        } finally {
            setBusy(false);
        }
    };

    return (
        <Modal
            visible={current !== undefined}
            transparent
            animationType="fade"
            statusBarTranslucent
            onRequestClose={() => (phase === 'done' ? next() : run('skip'))}
        >
            <View style={styles.overlay}>
                {current && phase === 'suggest' && (
                    <View style={styles.container}>
                        <AppText
                            variant="statCaption"
                            color={COLORS.gray500}
                            style={styles.eyebrow}
                        >
                            반복 일정 제안
                        </AppText>

                        <AppText
                            variant="settingsRowLabel"
                            color={COLORS.black}
                            style={styles.title}
                        >
                            {`'${current.taskName}'를\n반복 일정으로 등록할까요?`}
                        </AppText>

                        <AppText
                            variant="statCaption"
                            color={COLORS.gray500}
                            style={styles.subtitle}
                        >
                            같은 시각에 2회 이상 만든 작업이에요
                        </AppText>

                        <View style={styles.infoBox}>
                            <AppText
                                variant="settingsRowLabel"
                                color={COLORS.primary}
                                style={styles.infoSchedule}
                            >
                                {describe(current)}
                            </AppText>

                            {durationMinutes !== null && (
                                <View style={styles.infoRow}>
                                    <AppText
                                        variant="statCaption"
                                        color={COLORS.gray500}
                                        style={styles.infoLabel}
                                    >
                                        예상 소요
                                    </AppText>
                                    <AppText
                                        variant="statCaption"
                                        color={COLORS.gray800}
                                        style={styles.infoValue}
                                    >
                                        {formatMinutes(durationMinutes)}
                                    </AppText>
                                </View>
                            )}

                            {!current.allDay && (
                                <View style={styles.infoRow}>
                                    <AppText
                                        variant="statCaption"
                                        color={COLORS.gray500}
                                        style={styles.infoLabel}
                                    >
                                        마감
                                    </AppText>
                                    <AppText
                                        variant="statCaption"
                                        color={COLORS.gray800}
                                        style={styles.infoValue}
                                    >
                                        {`시작 후 ${formatMinutes(deadlineMinutes)} 뒤`}
                                    </AppText>
                                </View>
                            )}
                        </View>

                        {error && (
                            <AppText
                                variant="statCaption"
                                color={COLORS.error}
                                style={styles.error}
                            >
                                {error}
                            </AppText>
                        )}

                        <Pressable
                            style={[styles.primaryButton, busy && styles.buttonBusy]}
                            onPress={() => run('register')}
                            disabled={busy}
                        >
                            <AppText
                                variant="settingsRowLabel"
                                color={COLORS.white}
                                style={styles.buttonText}
                            >
                                반복 일정으로 등록
                            </AppText>
                        </Pressable>

                        <Pressable
                            style={styles.secondaryButton}
                            onPress={() => run('skip')}
                            disabled={busy}
                        >
                            <AppText
                                variant="settingsRowLabel"
                                color={COLORS.gray500}
                                style={styles.buttonText}
                            >
                                이번만 할게요
                            </AppText>
                        </Pressable>

                        <Pressable
                            style={styles.dismissButton}
                            onPress={() => run('dismiss')}
                            disabled={busy}
                            hitSlop={8}
                        >
                            <AppText
                                variant="statCaption"
                                color={COLORS.gray400}
                                style={styles.dismissText}
                            >
                                다시 제안하지 않기
                            </AppText>
                        </Pressable>
                    </View>
                )}

                {current && phase === 'done' && (
                    <View style={styles.container}>
                        <AppText
                            variant="settingsRowLabel"
                            color={COLORS.black}
                            style={styles.title}
                        >
                            반복 일정으로 등록했어요
                        </AppText>

                        <AppText
                            variant="statCaption"
                            color={COLORS.gray500}
                            style={styles.doneDescription}
                        >
                            {nextRunText(current)}
                        </AppText>

                        {error && (
                            <AppText
                                variant="statCaption"
                                color={COLORS.error}
                                style={styles.error}
                            >
                                {error}
                            </AppText>
                        )}

                        <View style={styles.row}>
                            <Pressable
                                style={styles.rowButtonGray}
                                onPress={() => handleAfterRegister('cancel')}
                                disabled={busy}
                            >
                                <AppText
                                    variant="settingsRowLabel"
                                    color={COLORS.gray500}
                                    style={styles.buttonText}
                                >
                                    취소
                                </AppText>
                            </Pressable>

                            <Pressable
                                style={[styles.rowButtonBlack, busy && styles.buttonBusy]}
                                onPress={() => handleAfterRegister('pause')}
                                disabled={busy}
                            >
                                <AppText
                                    variant="settingsRowLabel"
                                    color={COLORS.white}
                                    style={styles.buttonText}
                                >
                                    일시 정지
                                </AppText>
                            </Pressable>
                        </View>
                    </View>
                )}
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.30)',
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 21,
    },

    container: {
        width: '100%',
        maxWidth: 460,
        paddingHorizontal: 26,
        paddingVertical: 28,
        borderRadius: 20,
        backgroundColor: COLORS.white,
        alignItems: 'center',
    },

    eyebrow: {
        fontFamily: 'SUIT-Medium',
        fontSize: 12,
        lineHeight: 15,
        textAlign: 'center',
    },

    title: {
        marginTop: 8,
        fontFamily: 'SUIT-Bold',
        fontSize: 20,
        lineHeight: 25,
        textAlign: 'center',
    },

    subtitle: {
        marginTop: 8,
        fontFamily: 'SUIT-Medium',
        fontSize: 12,
        lineHeight: 15,
        textAlign: 'center',
    },

    doneDescription: {
        marginTop: 8,
        fontFamily: 'SUIT-Medium',
        fontSize: 14,
        lineHeight: 20,
        textAlign: 'center',
    },

    infoBox: {
        width: '100%',
        marginTop: 20,
        padding: 16,
        borderRadius: 12,
        backgroundColor: COLORS.primaryTint,
    },

    infoSchedule: {
        fontFamily: 'SUIT-SemiBold',
        fontSize: 16,
        lineHeight: 20,
    },

    infoRow: {
        marginTop: 10,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },

    infoLabel: {
        fontFamily: 'SUIT-Medium',
        fontSize: 12,
        lineHeight: 15,
    },

    infoValue: {
        fontFamily: 'SUIT-SemiBold',
        fontSize: 12,
        lineHeight: 15,
    },

    error: {
        marginTop: 10,
        textAlign: 'center',
    },

    primaryButton: {
        width: '100%',
        height: 45,
        marginTop: 20,
        justifyContent: 'center',
        alignItems: 'center',
        borderRadius: 12,
        backgroundColor: COLORS.black,
    },

    buttonBusy: {
        backgroundColor: COLORS.gray300,
    },

    secondaryButton: {
        width: '100%',
        height: 45,
        marginTop: 10,
        justifyContent: 'center',
        alignItems: 'center',
        borderRadius: 12,
        backgroundColor: COLORS.formPillBg,
    },

    dismissButton: {
        marginTop: 14,
        paddingVertical: 2,
    },

    dismissText: {
        fontFamily: 'SUIT-Medium',
        fontSize: 12,
        lineHeight: 15,
        textAlign: 'center',
    },

    row: {
        width: '100%',
        flexDirection: 'row',
        gap: 10,
        marginTop: 22,
    },

    rowButtonGray: {
        flex: 1,
        height: 45,
        justifyContent: 'center',
        alignItems: 'center',
        borderRadius: 12,
        backgroundColor: COLORS.gray100,
    },

    rowButtonBlack: {
        flex: 1,
        height: 45,
        justifyContent: 'center',
        alignItems: 'center',
        borderRadius: 12,
        backgroundColor: COLORS.black,
    },

    buttonText: {
        fontFamily: 'SUIT-SemiBold',
        fontSize: 14,
        lineHeight: 18,
        textAlign: 'center',
    },
});
