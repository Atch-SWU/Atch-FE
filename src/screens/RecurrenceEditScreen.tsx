import { useCallback, useEffect, useState } from 'react';
import {
    View,
    Pressable,
    TextInput,
    ScrollView,
    Modal,
    StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import AppText from '../components/AppText';
import AppButton from '../components/AppButton';
import TimePicker from '../components/TimePicker';

import ChevronLeft from '../assets/icon/chevron-left-bold.svg';
import ChevronRight from '../assets/icon/chevron-right-bold.svg';

import { COLORS } from '../constants/token';
import { RootStackParamList } from '../navigation/types';
import {
    getRecurrenceRule,
    updateRecurrenceRule,
    type RecurrenceRule,
} from '../api/recurrenceApi';
import { ApiError } from '../api/apiClient';
import { getErrorMessage } from '../api/todoApi';

type Props = NativeStackScreenProps<RootStackParamList, 'RecurrenceEdit'>;

type PickerType = 'dayOfWeek' | 'startTime' | 'duration' | 'deadline';

const DAYS_OF_WEEK = [
    { label: '일', value: '일요일', api: 'SUNDAY' },
    { label: '월', value: '월요일', api: 'MONDAY' },
    { label: '화', value: '화요일', api: 'TUESDAY' },
    { label: '수', value: '수요일', api: 'WEDNESDAY' },
    { label: '목', value: '목요일', api: 'THURSDAY' },
    { label: '금', value: '금요일', api: 'FRIDAY' },
    { label: '토', value: '토요일', api: 'SATURDAY' },
];

// 서버 값 <-> 화면 값 변환
const apiDayToValue = (api: string | null) =>
    DAYS_OF_WEEK.find((day) => day.api === api)?.value;

// "09:00:00" -> "오전 09:00"
function apiTimeToText(time: string | null): string {
    if (!time) return '';

    const [hourText, minuteText] = time.split(':');
    const date = new Date();
    date.setHours(Number(hourText), Number(minuteText ?? 0), 0, 0);

    return formatStartTime(date);
}

// "오전 09:00" -> "09:00:00"
function textToApiTime(text: string): string {
    const date = parseStartTime(text);
    const hour = String(date.getHours()).padStart(2, '0');
    const minute = String(date.getMinutes()).padStart(2, '0');

    return `${hour}:${minute}:00`;
}

// 분 -> "1시간 30분" / "45분" ("" = 설정 안 함)
function minutesToText(minutes: number | null): string {
    if (!minutes || minutes <= 0) return '';

    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;

    if (hours > 0 && rest > 0) return `${hours}시간 ${rest}분`;
    if (hours > 0) return `${hours}시간`;

    return `${rest}분`;
}

// "1시간 30분" -> 90 ("" = null)
function textToMinutes(text: string): number | null {
    const match = text.match(/(?:(\d+)시간)?\s*(?:(\d+)분)?/);
    const hours = match?.[1] ? Number(match[1]) : 0;
    const minutes = match?.[2] ? Number(match[2]) : 0;
    const total = hours * 60 + minutes;

    return total > 0 ? total : null;
}

// 시작 시각 문자열을 Date로 변환
function parseStartTime(value: string): Date {
    const match = value.match(/^(오전|오후)\s*(\d{1,2}):(\d{2})$/);

    const date = new Date();
    date.setSeconds(0, 0);

    if (!match) {
        date.setHours(9, 0, 0, 0);
        return date;
    }

    const [, ampm, hourText, minuteText] = match;

    let hour = Number(hourText);
    const minute = Number(minuteText);

    if (ampm === '오전') {
        hour = hour === 12 ? 0 : hour;
    } else {
        hour = hour === 12 ? 12 : hour + 12;
    }

    date.setHours(hour, minute, 0, 0);

    return date;
}

// Date를 시작 시각 표시용 문자열로 변환
function formatStartTime(date: Date): string {
    const hour = date.getHours();
    const ampm = hour < 12 ? '오전' : '오후';
    const hour12 = hour % 12 === 0 ? 12 : hour % 12;
    const minute = String(date.getMinutes()).padStart(2, '0');

    return `${ampm} ${String(hour12).padStart(2, '0')}:${minute}`;
}

// 기본 시작 시각: 오전 9시
function getDefaultStartTime(): Date {
    const date = new Date();
    date.setHours(9, 0, 0, 0);
    return date;
}

// 기본 예상 소요 시간: 1시간
function getDefaultDuration(): Date {
    const date = new Date();
    date.setHours(1, 0, 0, 0);
    return date;
}

// 예상 소요 시간 문자열을 Date로 변환
function parseDuration(value: string): Date {
    const match = value.match(/(?:(\d+)시간)?\s*(?:(\d+)분)?/);

    const date = new Date();

    const hours = match?.[1] ? Number(match[1]) : 1;
    const minutes = match?.[2] ? Number(match[2]) : 0;

    date.setHours(hours || 1, minutes, 0, 0);

    return date;
}

// Date를 예상 소요 시간 표시용 문자열로 변환
function formatDuration(date: Date): string {
    const hours = date.getHours();
    const minutes = date.getMinutes();

    if (hours > 0 && minutes > 0) {
        return `${hours}시간 ${minutes}분`;
    }

    if (hours > 0) {
        return `${hours}시간`;
    }

    return `${minutes}분`;
}

export default function RecurrenceEditScreen({ navigation, route }: Props) {
    const [title, setTitle] = useState(route.params.title);

    const [dayOfWeek, setDayOfWeek] = useState<string[]>([]);
    const [dayOfWeekDraft, setDayOfWeekDraft] = useState<string[]>([]);

    const [startTime, setStartTime] = useState('');
    const [duration, setDuration] = useState('');
    const [deadlineMinutes, setDeadlineMinutes] = useState(10);
    const [memo, setMemo] = useState('');

    // 서버에서 불러온 반복 일정 (주기·종일 여부·updatedAt은 화면에서 바꾸지 않음)
    const [rule, setRule] = useState<RecurrenceRule | null>(null);
    const [initial, setInitial] = useState<{
        title: string;
        dayOfWeek: string[];
        startTime: string;
        duration: string;
        deadlineMinutes: number;
        memo: string;
    } | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState<string | null>(null);

    const [selectedPicker, setSelectedPicker] = useState<PickerType | null>(null);

    // 시작 시각 휠 임시 선택값
    const [startTimeDraft, setStartTimeDraft] = useState<Date>(
        getDefaultStartTime,
    );

    // 예상 소요 시간 휠 임시 선택값
    const [durationDraft, setDurationDraft] = useState<Date>(
        getDefaultDuration,
    );

    // 마감 임시 선택값
    const [deadlineDraftMinutes, setDeadlineDraftMinutes] = useState(10);

    // 매일 반복(DAILY)은 주기를 바꿀 수 없어서 요일을 고르지 않음
    const isEveryDay = rule?.frequency === 'DAILY';

    // 하루종일 일정은 시작 시각·마감을 바꾸지 않음 (서버가 마감을 하루로 고정)
    const isAllDay = rule?.allDay === true;

    // 반복 요일 표시값
    const dayOfWeekLabel = isEveryDay
        ? '매일'
        : dayOfWeek.length > 0
            ? DAYS_OF_WEEK
                .filter((day) => dayOfWeek.includes(day.value))
                .map((day) => day.label)
                .join(', ')
            : '선택';

    // 불러온 값에서 바뀐 게 있는지
    const isChanged =
        initial !== null &&
        (title !== initial.title ||
            dayOfWeek.join(',') !== initial.dayOfWeek.join(',') ||
            startTime !== initial.startTime ||
            duration !== initial.duration ||
            deadlineMinutes !== initial.deadlineMinutes ||
            memo !== initial.memo);

    // 필수값이 채워졌는지
    const isValid =
        title.trim().length > 0 &&
        (isEveryDay || dayOfWeek.length === 1) &&
        (isAllDay || startTime !== '');

    const canSubmit = isChanged && isValid && !isSubmitting;

    // 서버에서 반복 일정을 불러와 폼에 채움
    const loadRule = useCallback(async () => {
        try {
            setIsLoading(true);
            setLoadError(null);

            const data = await getRecurrenceRule(route.params.id);

            const day = apiDayToValue(data.dayOfWeek);
            const values = {
                title: data.taskName,
                dayOfWeek: day ? [day] : [],
                startTime: apiTimeToText(data.scheduledTime),
                duration: minutesToText(
                    data.defaultUserEstimatedDurationMinutes,
                ),
                deadlineMinutes: data.defaultDeadlineOffsetMinutes ?? 10,
                memo: data.memo ?? '',
            };

            setRule(data);
            setInitial(values);
            setTitle(values.title);
            setDayOfWeek(values.dayOfWeek);
            setStartTime(values.startTime);
            setDuration(values.duration);
            setDeadlineMinutes(values.deadlineMinutes);
            setMemo(values.memo);
        } catch (e) {
            setLoadError(getErrorMessage(e));
        } finally {
            setIsLoading(false);
        }
    }, [route.params.id]);

    useEffect(() => {
        loadRule();
    }, [loadRule]);

    // 팝업 열기
    const openPicker = (type: PickerType) => {
        // 매일 반복이거나 하루종일 일정은 해당 항목을 바꿀 수 없음
        if (type === 'dayOfWeek' && isEveryDay) return;
        if ((type === 'startTime' || type === 'deadline') && isAllDay) return;

        if (type === 'dayOfWeek') {
            setDayOfWeekDraft([...dayOfWeek]);
        }

        if (type === 'startTime') {
            setStartTimeDraft(
                startTime
                    ? parseStartTime(startTime)
                    : getDefaultStartTime(),
            );
        }

        if (type === 'duration') {
            setDurationDraft(
                duration
                    ? parseDuration(duration)
                    : getDefaultDuration(),
            );
        }

        if (type === 'deadline') {
            setDeadlineDraftMinutes(deadlineMinutes);
        }

        setSelectedPicker(type);
    };

    // 팝업 닫기
    const closePicker = () => {
        setSelectedPicker(null);
    };

    // 반복 요일 임시 선택 및 해제
    // 매주 반복은 요일을 하나만 고를 수 있음
    const handleSelectDay = (value: string) => {
        setDayOfWeekDraft([value]);
    };

    // 반복 요일 확인 버튼 (요일을 고르지 않았다면 닫기만 함)
    const handleConfirmDayOfWeek = () => {
        if (dayOfWeekDraft.length === 1) setDayOfWeek(dayOfWeekDraft);
        closePicker();
    };

    // 마감 최대값: 기본 60분, 서버에 더 큰 값이 있으면 그 값까지
    const deadlineMax = Math.max(60, deadlineMinutes);

    // 마감 시간 변경
    const changeDeadlineMinutes = (amount: number) => {
        setDeadlineDraftMinutes((prev) =>
            Math.min(deadlineMax, Math.max(1, prev + amount)),
        );
    };

    // 마감 확인 버튼
    const handleConfirmDeadline = () => {
        setDeadlineMinutes(deadlineDraftMinutes);
        closePicker();
    };

    // 시작 시각 확인 버튼
    const handleConfirmStartTime = () => {
        setStartTime(formatStartTime(startTimeDraft));
        closePicker();
    };

    // 예상 소요 시간 확인 버튼
    const handleConfirmDuration = () => {
        setDuration(formatDuration(durationDraft));
        closePicker();
    };

    // 수정하기: 폼 전체와 직전 updatedAt을 서버에 보냄
    const handleSubmit = async () => {
        if (!rule || !canSubmit) return;

        const selectedDay = DAYS_OF_WEEK.find((day) =>
            dayOfWeek.includes(day.value),
        );

        setIsSubmitting(true);
        setSubmitError(null);

        try {
            await updateRecurrenceRule(rule.id, {
                taskName: title.trim(),
                // 비우면 기존 메모를 삭제(null)
                memo: memo.trim() === '' ? null : memo.trim(),
                dayOfWeek: isEveryDay ? null : selectedDay?.api ?? null,
                allDay: rule.allDay,
                scheduledTime: rule.allDay ? null : textToApiTime(startTime),
                // 하루종일은 서버가 1440으로 고정
                defaultDeadlineOffsetMinutes: rule.allDay ? 1440 : deadlineMinutes,
                // 비우면 이후 회차의 기본 예상시간을 해제(null)
                defaultUserEstimatedDurationMinutes: textToMinutes(duration),
                expectedUpdatedAt: rule.updatedAt,
            });

            navigation.goBack();
        } catch (e) {
            if (e instanceof ApiError && e.status === 409) {
                // 다른 곳에서 먼저 바뀐 경우: 최신 값을 다시 불러오고 안내
                await loadRule();
                setSubmitError(
                    `${e.message} 최신 내용으로 다시 불러왔어요. 확인 후 다시 수정해 주세요.`,
                );
            } else {
                setSubmitError(getErrorMessage(e));
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    // 불러오는 중이거나 불러오지 못했을 때는 폼 대신 안내만 표시
    if (!rule) {
        return (
            <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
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
                        반복 일정 수정
                    </AppText>
                </View>

                <View style={styles.stateBox}>
                    <AppText variant="bodySmall" color={COLORS.textWeak}>
                        {loadError ?? '불러오는 중이에요.'}
                    </AppText>

                    {loadError && (
                        <Pressable onPress={loadRule} style={styles.retryButton}>
                            <AppText variant="bodySmall" color={COLORS.gray800}>
                                다시 시도
                            </AppText>
                        </Pressable>
                    )}
                </View>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
            {/* 헤더 */}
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
                    반복 일정 수정
                </AppText>
            </View>

            <ScrollView
                style={styles.scroll}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
            >
                <View style={styles.content}>
                    {/* 반복 일정 이름 */}
                    <View style={styles.section}>
                        <AppText
                            variant="settingsRowLabel"
                            color={COLORS.gray700}
                            style={styles.label}
                        >
                            반복 일정 이름
                        </AppText>

                        <TextInput
                            value={title}
                            onChangeText={setTitle}
                            style={styles.input}
                            placeholder="할 일을 입력해 주세요."
                            placeholderTextColor={COLORS.gray400}
                            selectionColor={COLORS.gray700}
                        />
                    </View>

                    {/* 반복 */}
                    <View style={styles.section}>
                        <AppText
                            variant="settingsRowLabel"
                            color={COLORS.gray700}
                            style={styles.label}
                        >
                            반복
                        </AppText>

                        <View style={styles.fieldList}>
                            {/* 반복 요일 */}
                            <Pressable
                                style={styles.optionCard}
                                onPress={() => openPicker('dayOfWeek')}
                                disabled={isEveryDay}
                            >
                                <AppText
                                    variant="settingsRowLabel"
                                    color={COLORS.gray700}
                                    style={styles.optionLabel}
                                >
                                    반복 요일
                                </AppText>

                                <View style={styles.optionRight}>
                                    <AppText
                                        variant="settingsRowLabel"
                                        color={COLORS.gray500}
                                        style={styles.optionValue}
                                    >
                                        {dayOfWeekLabel}
                                    </AppText>

                                    <ChevronRight
                                        width={7}
                                        height={13}
                                        color={COLORS.gray500}
                                    />
                                </View>
                            </Pressable>

                            {/* 시작 시각 */}
                            <Pressable
                                style={styles.optionCard}
                                onPress={() => openPicker('startTime')}
                                disabled={isAllDay}
                            >
                                <AppText
                                    variant="settingsRowLabel"
                                    color={COLORS.gray700}
                                    style={styles.optionLabel}
                                >
                                    시작 시각
                                </AppText>

                                <View style={styles.optionRight}>
                                    <AppText
                                        variant="settingsRowLabel"
                                        color={COLORS.gray500}
                                        style={styles.optionValue}
                                    >
                                        {isAllDay ? '종일' : startTime || '선택'}
                                    </AppText>

                                    <ChevronRight
                                        width={7}
                                        height={13}
                                        color={COLORS.gray500}
                                    />
                                </View>
                            </Pressable>

                            {/* 예상 소요 시간 */}
                            <Pressable
                                style={styles.optionCard}
                                onPress={() => openPicker('duration')}
                            >
                                <AppText
                                    variant="settingsRowLabel"
                                    color={COLORS.gray700}
                                    style={styles.optionLabel}
                                >
                                    예상 소요 시간
                                </AppText>

                                <View style={styles.optionRight}>
                                    <AppText
                                        variant="settingsRowLabel"
                                        color={COLORS.gray500}
                                        style={styles.optionValue}
                                    >
                                        {duration || '선택'}
                                    </AppText>

                                    <ChevronRight
                                        width={7}
                                        height={13}
                                        color={COLORS.gray500}
                                    />
                                </View>
                            </Pressable>

                            {/* 마감 */}
                            <Pressable
                                style={styles.optionCard}
                                onPress={() => openPicker('deadline')}
                                disabled={isAllDay}
                            >
                                <AppText
                                    variant="settingsRowLabel"
                                    color={COLORS.gray700}
                                    style={styles.optionLabel}
                                >
                                    마감
                                </AppText>

                                <View style={styles.optionRight}>
                                    <AppText
                                        variant="settingsRowLabel"
                                        color={COLORS.gray500}
                                        style={styles.optionValue}
                                    >
                                        {isAllDay ? '하루' : `${deadlineMinutes}분`}
                                    </AppText>

                                    <ChevronRight
                                        width={7}
                                        height={13}
                                        color={COLORS.gray500}
                                    />
                                </View>
                            </Pressable>
                        </View>
                    </View>

                    {/* 메모 */}
                    <View style={styles.section}>
                        <AppText
                            variant="settingsRowLabel"
                            color={COLORS.gray700}
                            style={styles.label}
                        >
                            메모
                        </AppText>

                        <TextInput
                            value={memo}
                            onChangeText={setMemo}
                            style={[styles.input, styles.memoInput]}
                            placeholder="메모를 입력해 주세요."
                            placeholderTextColor={COLORS.gray400}
                            multiline
                            textAlignVertical="top"
                        />
                    </View>
                </View>
            </ScrollView>

            {/* 하단 수정 버튼 */}
            <View style={styles.bottom}>
                {submitError && (
                    <AppText
                        variant="statCaption"
                        color={COLORS.error}
                        style={styles.submitError}
                    >
                        {submitError}
                    </AppText>
                )}

                <AppButton
                    label={isSubmitting ? '수정 중...' : '수정하기'}
                    onPress={handleSubmit}
                    style={[
                        styles.submitButton,
                        canSubmit
                            ? styles.submitButtonActive
                            : styles.submitButtonInactive,
                    ]}
                />
            </View>

            {/* 선택 팝업 */}
            <Modal
                visible={selectedPicker !== null}
                transparent
                animationType="fade"
                statusBarTranslucent
                onRequestClose={closePicker}
            >
                <Pressable
                    style={styles.modalOverlay}
                    onPress={closePicker}
                >
                    <Pressable
                        style={[
                            styles.modalContainer,
                            selectedPicker === 'dayOfWeek' &&
                                styles.dayPickerModalContainer,
                            (selectedPicker === 'startTime' ||
                                selectedPicker === 'duration') &&
                                styles.timeModalContainer,
                            selectedPicker === 'deadline' &&
                                styles.deadlineModalContainer,
                        ]}
                        onPress={() => {}}
                    >
                        {/* 반복 요일 전용 팝업 */}
                        {selectedPicker === 'dayOfWeek' && (
                            <>
                                <AppText
                                    variant="settingsRowLabel"
                                    color={COLORS.black}
                                    style={styles.dayPickerTitle}
                                >
                                    반복 요일
                                </AppText>

                                <View style={styles.dayPickerList}>
                                    {DAYS_OF_WEEK.map((day) => {
                                        const isSelected =
                                            dayOfWeekDraft.includes(day.value);

                                        return (
                                            <Pressable
                                                key={day.value}
                                                style={[
                                                    styles.dayPickerItem,
                                                    isSelected &&
                                                        styles.selectedDayPickerItem,
                                                ]}
                                                onPress={() =>
                                                    handleSelectDay(day.value)
                                                }
                                            >
                                                <AppText
                                                    variant="settingsRowLabel"
                                                    color={
                                                        isSelected
                                                            ? COLORS.white
                                                            : COLORS.gray700
                                                    }
                                                    style={styles.dayPickerText}
                                                >
                                                    {day.label}
                                                </AppText>
                                            </Pressable>
                                        );
                                    })}
                                </View>

                                {/* 취소 / 확인 버튼 */}
                                <View style={styles.dayPickerButtonRow}>
                                    <Pressable
                                        style={[
                                            styles.timeButton,
                                            styles.cancelButton,
                                        ]}
                                        onPress={closePicker}
                                    >
                                        <AppText
                                            variant="settingsRowLabel"
                                            color={COLORS.gray700}
                                            style={styles.timeButtonText}
                                        >
                                            취소
                                        </AppText>
                                    </Pressable>

                                    <Pressable
                                        style={[
                                            styles.timeButton,
                                            styles.confirmButton,
                                        ]}
                                        onPress={handleConfirmDayOfWeek}
                                    >
                                        <AppText
                                            variant="settingsRowLabel"
                                            color={COLORS.white}
                                            style={styles.timeButtonText}
                                        >
                                            확인
                                        </AppText>
                                    </Pressable>
                                </View>
                            </>
                        )}

                        {/* 시작 시각 전용 팝업 */}
                        {selectedPicker === 'startTime' && (
                            <>
                                <AppText
                                    variant="settingsRowLabel"
                                    color={COLORS.black}
                                    style={styles.timeModalTitle}
                                >
                                    시작 시각
                                </AppText>

                                <TimePicker
                                    value={startTimeDraft}
                                    onChange={setStartTimeDraft}
                                />

                                <View style={styles.timeButtonRow}>
                                    <Pressable
                                        style={[
                                            styles.timeButton,
                                            styles.cancelButton,
                                        ]}
                                        onPress={closePicker}
                                    >
                                        <AppText
                                            variant="settingsRowLabel"
                                            color={COLORS.gray700}
                                            style={styles.timeButtonText}
                                        >
                                            취소
                                        </AppText>
                                    </Pressable>

                                    <Pressable
                                        style={[
                                            styles.timeButton,
                                            styles.confirmButton,
                                        ]}
                                        onPress={handleConfirmStartTime}
                                    >
                                        <AppText
                                            variant="settingsRowLabel"
                                            color={COLORS.white}
                                            style={styles.timeButtonText}
                                        >
                                            확인
                                        </AppText>
                                    </Pressable>
                                </View>
                            </>
                        )}

                        {/* 예상 소요 시간 전용 팝업 */}
                        {selectedPicker === 'duration' && (
                            <>
                                <AppText
                                    variant="settingsRowLabel"
                                    color={COLORS.black}
                                    style={styles.timeModalTitle}
                                >
                                    예상 소요 시간
                                </AppText>

                                <TimePicker
                                    value={durationDraft}
                                    onChange={setDurationDraft}
                                    showAmPm={false}
                                />

                                <View style={styles.timeButtonRow}>
                                    <Pressable
                                        style={[
                                            styles.timeButton,
                                            styles.cancelButton,
                                        ]}
                                        onPress={closePicker}
                                    >
                                        <AppText
                                            variant="settingsRowLabel"
                                            color={COLORS.gray700}
                                            style={styles.timeButtonText}
                                        >
                                            취소
                                        </AppText>
                                    </Pressable>

                                    <Pressable
                                        style={[
                                            styles.timeButton,
                                            styles.confirmButton,
                                        ]}
                                        onPress={handleConfirmDuration}
                                    >
                                        <AppText
                                            variant="settingsRowLabel"
                                            color={COLORS.white}
                                            style={styles.timeButtonText}
                                        >
                                            확인
                                        </AppText>
                                    </Pressable>
                                </View>
                            </>
                        )}

                        {/* 마감 전용 팝업 */}
                        {selectedPicker === 'deadline' && (
                            <>
                                <AppText
                                    variant="settingsRowLabel"
                                    color={COLORS.black}
                                    style={styles.deadlineModalTitle}
                                >
                                    마감
                                </AppText>

                                <AppText
                                    variant="settingsRowLabel"
                                    color={COLORS.gray500}
                                    style={styles.waitDescription}
                                >
                                    시작하고
                                </AppText>

                                {/* - [ n분 ] + */}
                                <View style={styles.stepperRow}>
                                    <Pressable
                                        style={styles.stepperButton}
                                        onPress={() => changeDeadlineMinutes(-1)}
                                        disabled={deadlineDraftMinutes <= 1}
                                    >
                                        <View style={styles.iconBarH} />
                                    </Pressable>

                                    <AppText
                                        variant="settingsRowLabel"
                                        color={COLORS.black}
                                        style={styles.minutesText}
                                    >
                                        {deadlineDraftMinutes}분
                                    </AppText>

                                    <Pressable
                                        style={styles.stepperButton}
                                        onPress={() => changeDeadlineMinutes(1)}
                                        disabled={deadlineDraftMinutes >= deadlineMax}
                                    >
                                        <View style={styles.iconBarH} />
                                        <View style={styles.iconBarV} />
                                    </Pressable>
                                </View>

                                <View style={styles.deadlineButtonContainer}>
                                    <Pressable
                                        style={styles.deadlineCancelButton}
                                        onPress={closePicker}
                                    >
                                        <AppText
                                            variant="settingsRowLabel"
                                            color={COLORS.gray500}
                                            style={styles.modalButtonText}
                                        >
                                            취소
                                        </AppText>
                                    </Pressable>

                                    <Pressable
                                        style={styles.deadlineConfirmButton}
                                        onPress={handleConfirmDeadline}
                                    >
                                        <AppText
                                            variant="settingsRowLabel"
                                            color={COLORS.white}
                                            style={styles.modalButtonText}
                                        >
                                            저장
                                        </AppText>
                                    </Pressable>
                                </View>
                            </>
                        )}
                    </Pressable>
                </Pressable>
            </Modal>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    stateBox: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
    },

    retryButton: {
        paddingHorizontal: 16,
        paddingVertical: 8,
        backgroundColor: COLORS.white,
        borderRadius: 10,
    },

    submitError: {
        marginBottom: 10,
        textAlign: 'center',
    },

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
    scroll: {
        flex: 1,
    },
    content: {
        paddingTop: 30,
        paddingBottom: 20,
    },
    section: {
        marginBottom: 20,
    },
    label: {
        fontFamily: 'SUIT-Bold',
        fontSize: 15,
        lineHeight: 30,
        color: COLORS.gray700,
        marginBottom: 4,
    },
    input: {
        width: '100%',
        height: 52,
        paddingHorizontal: 16,
        backgroundColor: COLORS.white,
        borderWidth: 1,
        borderColor: COLORS.gray200,
        borderRadius: 12,
        fontFamily: 'SUIT-Medium',
        fontSize: 15,
        color: COLORS.gray700,
    },
    fieldList: {
        gap: 4,
    },
    optionCard: {
        width: '100%',
        minHeight: 64,
        backgroundColor: COLORS.white,
        borderWidth: 1,
        borderColor: COLORS.gray200,
        borderRadius: 12,
        paddingHorizontal: 20,
        paddingVertical: 18,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    optionLabel: {
        fontFamily: 'SUIT-SemiBold',
        fontSize: 15,
        lineHeight: 20,
        color: COLORS.gray700,
    },
    optionRight: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    optionValue: {
        color: COLORS.gray500,
        fontFamily: 'SUIT-SemiBold',
        fontSize: 15,
    },
    memoInput: {
        height: 90,
        paddingTop: 14,
    },
    bottom: {
        paddingTop: 10,
        paddingBottom: 10,
    },
    submitButton: {
        width: '100%',
        height: 60,
        maxHeight: 60,
        borderRadius: 12,
    },
    submitButtonActive: {
        backgroundColor: COLORS.gray800,
    },
    submitButtonInactive: {
        backgroundColor: COLORS.gray300,
    },

    // 팝업 공통
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.30)',
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 21,
    },
    modalContainer: {
        width: '100%',
        maxWidth: 388,
        paddingHorizontal: 24,
        paddingTop: 26,
        paddingBottom: 24,
        borderRadius: 20,
        backgroundColor: COLORS.white,
    },

    // 반복 요일 팝업
    dayPickerModalContainer: {
        paddingHorizontal: 30,
        paddingTop: 30,
        paddingBottom: 30,
        alignItems: 'center',
    },
    dayPickerTitle: {
        fontFamily: 'SUIT-Bold',
        fontSize: 20,
        lineHeight: 24,
        color: COLORS.black,
        textAlign: 'center',
    },
    dayPickerList: {
        width: '100%',
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 9,
        marginTop: 20,
    },
    dayPickerItem: {
        flex: 1,
        minWidth: 0,
        maxWidth: 36,
        aspectRatio: 1,
        borderWidth: 1,
        borderColor: COLORS.gray200,
        borderRadius: 9,
        backgroundColor: COLORS.white,
        alignItems: 'center',
        justifyContent: 'center',
    },
    selectedDayPickerItem: {
        backgroundColor: COLORS.gray800,
        borderColor: COLORS.gray800,
    },
    dayPickerText: {
        fontFamily: 'SUIT-Medium',
        fontSize: 15,
        lineHeight: 18,
        textAlign: 'center',
    },
    dayPickerButtonRow: {
        width: '100%',
        flexDirection: 'row',
        gap: 12,
        marginTop: 22,
    },

    // 마감 팝업: 설정 화면과 동일한 모달 크기 및 여백
    deadlineModalContainer: {
        paddingHorizontal: 30,
        paddingTop: 30,
        paddingBottom: 30,
        alignItems: 'center',
    },
    deadlineModalTitle: {
        fontFamily: 'SUIT-Bold',
        fontSize: 20,
        lineHeight: 24,
        color: COLORS.black,
        textAlign: 'center',
    },

    // 마감 시간 스테퍼: 설정 화면과 동일한 디자인
    stepperRow: {
        marginTop: 22,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 38,
    },
    stepperButton: {
        width: 50,
        height: 50,
        borderRadius: 25,
        backgroundColor: COLORS.gray200,
        borderWidth: 1,
        borderColor: COLORS.gray300,
        alignItems: 'center',
        justifyContent: 'center',
    },
    iconBarH: {
        position: 'absolute',
        width: 16,
        height: 4,
        borderRadius: 1,
        backgroundColor: COLORS.gray600,
    },
    iconBarV: {
        position: 'absolute',
        width: 4,
        height: 16,
        borderRadius: 1,
        backgroundColor: COLORS.gray600,
    },
    minutesText: {
        fontFamily: 'SUIT-ExtraBold',
        fontSize: 40,
        lineHeight: 48,
        color: COLORS.black,
        textAlign: 'center',
    },
    waitDescription: {
        marginTop: 22,
        fontFamily: 'SUIT-Medium',
        fontSize: 15,
        lineHeight: 20,
        color: COLORS.gray500,
        textAlign: 'center',
    },
    deadlineButtonContainer: {
        width: '100%',
        flexDirection: 'row',
        gap: 12,
        marginTop: 22,
    },
    deadlineCancelButton: {
        flex: 1,
        height: 51,
        justifyContent: 'center',
        alignItems: 'center',
        borderRadius: 12,
        backgroundColor: COLORS.gray100,
    },
    deadlineConfirmButton: {
        flex: 1,
        height: 51,
        justifyContent: 'center',
        alignItems: 'center',
        borderRadius: 12,
        backgroundColor: COLORS.black,
    },
    modalButtonText: {
        fontFamily: 'SUIT-SemiBold',
        fontSize: 16,
        lineHeight: 20,
        textAlign: 'center',
    },

    // 시작 시각 및 예상 소요 시간 팝업 공통 스타일
    timeModalContainer: {
        paddingHorizontal: 0,
        paddingTop: 30,
        paddingBottom: 24,
    },
    timeModalTitle: {
        fontFamily: 'SUIT-Bold',
        fontSize: 20,
        lineHeight: 26,
        color: COLORS.black,
        textAlign: 'center',
        marginBottom: 12,
        marginHorizontal: 30,
    },
    timeButtonRow: {
        flexDirection: 'row',
        gap: 12,
        marginHorizontal: 30,
        marginTop: 12,
    },
    timeButton: {
        flex: 1,
        height: 52,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    timeButtonText: {
        fontFamily: 'SUIT-SemiBold',
        fontSize: 16,
        lineHeight: 20,
    },
    cancelButton: {
        flex: 1,
        height: 52,
        borderRadius: 12,
        backgroundColor: COLORS.gray100,
        alignItems: 'center',
        justifyContent: 'center',
    },
    confirmButton: {
        flex: 1,
        height: 52,
        borderRadius: 12,
        backgroundColor: COLORS.gray800,
        alignItems: 'center',
        justifyContent: 'center',
    },
});
