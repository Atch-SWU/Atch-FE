import { useState } from 'react';
import { View, Switch, StyleSheet } from 'react-native';
import AppText from './AppText';
import { COLORS } from '../constants/token';

interface RoutineCardProps {
    /** 상단 태그 (예: 매일) */
    tag: string;
    /** 제목 */
    title: string;
    /** 시작 시각 (예: PM 02:00) */
    start: string;
    /** 소요 시간 (예: 1H) */
    duration: string;
    /** 마감 (예: +3H) */
    deadline: string;
    /** 토글 초기값. 기본은 켜짐 */
    defaultEnabled?: boolean;
    /** 토글 변경 시 호출. API 호출은 여기서 */
    onToggle?: (enabled: boolean) => void;
}

function InfoChip({ label, value }: { label: string; value: string }) {
    return (
        <View style={styles.chip}>
            <AppText variant="shopTitle" style={styles.chipLabel}>
                {label}
            </AppText>
            <AppText variant="shopTitle" style={styles.chipValue}>
                {value}
            </AppText>
        </View>
    );
}

export default function RoutineCard({
    tag,
    title,
    start,
    duration,
    deadline,
    defaultEnabled = true,
    onToggle,
}: RoutineCardProps) {
    const [enabled, setEnabled] = useState(defaultEnabled);

    const handleToggle = (next: boolean) => {
        setEnabled(next);
        onToggle?.(next);
    };

    return (
        <View style={styles.card}>
            <View style={styles.content}>
                <View style={styles.tag}>
                    <AppText variant="shopTitle" style={styles.tagText}>
                        {tag}
                    </AppText>
                </View>

                <AppText variant="shopTitle" style={styles.title} numberOfLines={1}>
                    {title}
                </AppText>

                <View style={styles.chips}>
                    <InfoChip label="시작" value={start} />
                    <InfoChip label="소요" value={duration} />
                    <InfoChip label="마감" value={deadline} />
                </View>
            </View>

            <Switch
                value={enabled}
                onValueChange={handleToggle}
                trackColor={{ false: '#D9D9D9', true: '#222222' }}
                thumbColor="#FFFFFF"
                ios_backgroundColor="#D9D9D9"
                style={styles.switch}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    card: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: COLORS.white,
        borderRadius: 24,
        paddingVertical: 20,
        paddingHorizontal: 20,
    },

    content: {
        flex: 1,
        marginRight: 12,
    },

    tag: {
        alignSelf: 'flex-start',
        backgroundColor: '#FFE9DD',
        borderRadius: 10,
        paddingHorizontal: 10,
        paddingVertical: 4,
    },

    tagText: {
        color: '#F26B2A',
        fontSize: 13,
        lineHeight: 18,
    },

    title: {
        marginTop: 10,
        fontFamily: 'SUIT-Bold',
        fontSize: 20,
        lineHeight: 28,
        color: COLORS.black,
    },

    chips: {
        flexDirection: 'row',
        marginTop: 12,
        gap: 8,
    },

    chip: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: COLORS.gray100,
        borderRadius: 10,
        paddingHorizontal: 10,
        paddingVertical: 6,
        gap: 6,
    },

    chipLabel: {
        color: COLORS.gray700,
        opacity: 0.7,
        fontSize: 12,
        lineHeight: 16,
    },

    chipValue: {
        color: COLORS.black,
        fontFamily: 'SUIT-SemiBold',
        fontSize: 13,
        lineHeight: 18,
    },

    switch: {
        transform: [{ scaleX: 1.1 }, { scaleY: 1.1 }],
    },
});