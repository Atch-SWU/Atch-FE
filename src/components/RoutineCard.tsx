
import { useState } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';

import AppText from './AppText';
import { COLORS } from '../constants/token';

interface RoutineCardProps {
    tag: string;
    title: string;
    start: string;
    duration: string;
    deadline: string;
    defaultEnabled?: boolean;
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

    const handleToggle = () => {
        const next = !enabled;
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

                <AppText
                    variant="shopTitle"
                    style={styles.title}
                    numberOfLines={1}
                >
                    {title}
                </AppText>

                <View style={styles.chips}>
                    <InfoChip label="시작" value={start} />
                    <InfoChip label="소요" value={duration} />
                    <InfoChip label="마감" value={deadline} />
                </View>
            </View>

            <Pressable
                onPress={handleToggle}
                style={[
                    styles.toggle,
                    styles.togglePosition,
                    enabled ? styles.toggleOn : styles.toggleOff,
                ]}
            >
                <View
                    style={[
                        styles.toggleCircle,
                        enabled ? styles.circleOn : styles.circleOff,
                    ]}
                />
            </Pressable>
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
        backgroundColor: '#FFEBE5',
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

    /* 설정 페이지와 동일한 토글 */
    toggle: {
        width: 48,
        height: 29,
        borderRadius: 15,
        justifyContent: 'center',
        paddingHorizontal: 3,
    },

    toggleOn: {
        backgroundColor: COLORS.black,
        alignItems: 'flex-end',
    },

    toggleOff: {
        backgroundColor: COLORS.gray300,
        alignItems: 'flex-start',
    },

    toggleCircle: {
        width: 23,
        height: 23,
        borderRadius: 12,
        backgroundColor: COLORS.white,
    },

    circleOn: {
        marginRight: 0,
    },

    circleOff: {
        marginLeft: 0,
    },

    togglePosition: {
        marginTop: -40,
    },
});
