import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
    View,
    ScrollView,
    Pressable,
    StyleSheet,
    Platform,
    type NativeSyntheticEvent,
    type NativeScrollEvent,
} from 'react-native';

import AppText from './AppText';
import { COLORS } from '../constants/token';

interface TimePickerProps {
    value: Date;
    onChange: (d: Date) => void;
    showAmPm?: boolean;
}

// ===== 휠 디자인 설정 =====
const ITEM_H = 34;
const ROW_GAP = 8;
const ROW_H = ITEM_H + ROW_GAP;

const VISIBLE = 5;
const LIST_H = ROW_H * VISIBLE;

const COPIES = 7;
const MID = 3;

// 가로 간격
const AMPM_GAP = -20;
const HOUR_MINUTE_GAP = -20;
const DURATION_HOUR_MINUTE_GAP = 0;

// 예상 소요 시간 숫자 정렬 간격
const DURATION_TEXT_PADDING = 30;

// 휠 옵션
interface Option {
    label: string;
    value: number;
}

const AMPM: Option[] = [
    { label: 'AM', value: 0 },
    { label: 'PM', value: 1 },
];

const HOURS: Option[] = Array.from(
    { length: 12 },
    (_, i) => ({ label: String(i + 1), value: i + 1 }),
);

const MINUTES: Option[] = Array.from(
    { length: 12 },
    (_, i) => ({
        label: String(i * 5).padStart(2, '0'),
        value: i * 5,
    }),
);

/** 한 열 휠 */
function Wheel({
    options,
    selected,
    onSelect,
    width,
    loop,
    marginRight,
    align = 'center',
    textPadding = 0,
}: {
    options: Option[];
    selected: number;
    onSelect: (v: number) => void;
    width: number;
    loop: boolean;
    marginRight: number;
    align?: 'center' | 'left' | 'right';
    textPadding?: number;
}) {
    const n = options.length;
    const copies = loop ? COPIES : 1;
    const base = loop ? n * MID : 0;

    const selIdx = Math.max(
        0,
        options.findIndex((o) => o.value === selected),
    );

    const ref = useRef<ComponentRef<typeof ScrollView>>(null);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const selectedRef = useRef(selected);
    selectedRef.current = selected;

    const [center, setCenter] = useState(base + selIdx);
    const centerRef = useRef(base + selIdx);

    const scrollToIndex = (i: number, animated: boolean) => {
        ref.current?.scrollTo({
            y: i * ROW_H,
            animated,
        });
    };

    const markCenter = (i: number) => {
        if (centerRef.current !== i) {
            centerRef.current = i;
            setCenter(i);
        }
    };

    // 최초 위치 및 외부 값 변경 동기화
    useEffect(() => {
        const target = base + selIdx;

        const t = setTimeout(() => {
            scrollToIndex(target, false);
            markCenter(target);
        }, 0);

        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selIdx, base]);

    useEffect(() => {
        return () => {
            if (timer.current) {
                clearTimeout(timer.current);
            }
        };
    }, []);

    // 스크롤 정렬 및 선택값 반영
    const settle = (y: number) => {
        const raw = Math.min(
            n * copies - 1,
            Math.max(0, Math.round(y / ROW_H)),
        );

        const v = options[raw % n].value;

        if (v !== selectedRef.current) {
            onSelect(v);
        }

        if (Math.abs(y - raw * ROW_H) > 1) {
            scrollToIndex(raw, true);
        } else if (loop && (raw < n * 2 || raw >= n * 5)) {
            const target = base + (raw % n);

            scrollToIndex(target, false);
            markCenter(target);
        }
    };

    const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
        const y = e.nativeEvent.contentOffset.y;

        markCenter(Math.round(y / ROW_H));

        if (timer.current) {
            clearTimeout(timer.current);
        }

        timer.current = setTimeout(() => {
            settle(y);
        }, 120);
    };

    return (
        <ScrollView
            ref={ref}
            style={{
                width,
                height: LIST_H,
                marginRight,
            }}
            contentContainerStyle={styles.colContent}
            showsVerticalScrollIndicator={false}
            scrollEventThrottle={16}
            onScroll={onScroll}
            snapToInterval={Platform.OS === 'web' ? undefined : ROW_H}
            decelerationRate="fast"
            nestedScrollEnabled
        >
            {Array.from({ length: n * copies }, (_, i) => {
                const dist = Math.abs(i - center);

                const color =
                    dist === 0
                        ? COLORS.gray800
                        : dist === 1
                            ? COLORS.gray400
                            : COLORS.gray200;

                return (
                    <Pressable
                        key={i}
                        style={styles.item}
                        onPress={() => scrollToIndex(i, true)}
                    >
                        <View
                            style={[
                                styles.itemInner,
                                align === 'left' && styles.alignLeft,
                                align === 'right' && styles.alignRight,
                                { paddingHorizontal: textPadding },
                            ]}
                        >
                            <AppText
                                variant={
                                    dist === 0
                                        ? 'wheelSelected'
                                        : 'wheelIdle'
                                }
                                color={color}
                                style={styles.itemText}
                            >
                                {options[i % n].label}
                            </AppText>
                        </View>
                    </Pressable>
                );
            })}
        </ScrollView>
    );
}

/** 시간 피커: AM/PM · 시 · 분 또는 시 · 분 */
export default function TimePicker({
    value,
    onChange,
    showAmPm = true,
}: TimePickerProps) {
    const h24 = value.getHours();

    const ampm = h24 < 12 ? 0 : 1;

    // AM/PM 표시 여부에 따라 시간값 계산
    const hour12 = showAmPm
        ? h24 % 12 === 0 ? 12 : h24 % 12
        : h24 === 0 ? 1 : h24;

    const minute = (Math.round(value.getMinutes() / 5) * 5) % 60;

    const emit = (
        nextAmpm: number,
        nextHour12: number,
        nextMinute: number,
    ) => {
        const d = new Date(value);

        if (showAmPm) {
            d.setHours(
                (nextHour12 % 12) + nextAmpm * 12,
                nextMinute,
                0,
                0,
            );
        } else {
            // 예상 소요 시간은 AM/PM 없이 1~12시간으로 저장
            d.setHours(nextHour12, nextMinute, 0, 0);
        }

        onChange(d);
    };

    return (
        <View style={styles.wrap}>
            {showAmPm && (
                <Wheel
                    options={AMPM}
                    selected={ampm}
                    onSelect={(v) => emit(v, hour12, minute)}
                    width={64}
                    loop={false}
                    marginRight={AMPM_GAP}
                />
            )}

            <Wheel
                options={HOURS}
                selected={hour12}
                onSelect={(v) => emit(ampm, v, minute)}
                width={showAmPm ? 30 : 50}
                loop
                marginRight={
                    showAmPm
                        ? HOUR_MINUTE_GAP
                        : DURATION_HOUR_MINUTE_GAP
                }
                align={showAmPm ? 'center' : 'right'}
                textPadding={showAmPm ? 0 : DURATION_TEXT_PADDING}
            />

            <Wheel
                options={MINUTES}
                selected={minute}
                onSelect={(v) => emit(ampm, hour12, v)}
                width={40}
                loop
                marginRight={0}
                align={showAmPm ? 'center' : 'left'}
                textPadding={showAmPm ? 0 : DURATION_TEXT_PADDING}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    wrap: {
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        paddingVertical: 8,
        paddingHorizontal: 30,
    },
    colContent: {
        paddingVertical: ROW_H * 2,
    },
    item: {
        height: ROW_H,
        alignItems: 'center',
        justifyContent: 'center',
    },
    itemInner: {
        width: '100%',
        height: '100%',
        alignItems: 'center',
        justifyContent: 'center',
    },
    alignLeft: {
        alignItems: 'flex-start',
    },
    alignRight: {
        alignItems: 'flex-end',
    },
    itemText: {
        fontSize: 20,
        lineHeight: ITEM_H,
    },
});
