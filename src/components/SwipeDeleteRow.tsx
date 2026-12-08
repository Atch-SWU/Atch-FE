import { ReactNode, useEffect, useRef, useState } from 'react';
import {
    View,
    Pressable,
    Animated,
    PanResponder,
    StyleSheet,
} from 'react-native';

import TrashIcon from '../assets/icon/trash.svg';
import EditIcon from '../assets/icon/edit.svg';
import { COLORS } from '../constants/token';

interface SwipeDeleteRowProps {
    children: ReactNode;

    /** 왼쪽으로 밀어 나타난 휴지통을 눌렀을 때 */
    onDelete?: () => void;

    /** 왼쪽으로 밀어 나타난 연필(수정)을 눌렀을 때 */
    onEdit?: () => void;

    radius?: number;

    /** 밀리는 면의 배경 */
    backgroundColor?: string;

    trashWidth?: number;

    /** 면과 휴지통 사이 간격 */
    gap?: number;

    /** 외부에서 열림 상태를 제어할 때 사용 */
    isOpen?: boolean;

    /** 열림 상태가 변경되었을 때 호출 */
    onOpenChange?: (open: boolean) => void;

    /** 스와이프가 시작되었을 때 호출 */
    onSwipeStart?: () => void;
}

/** 왼쪽 스와이프 → 수정(연필)·휴지통이 나타나는 행 */
export default function SwipeDeleteRow({
    children,
    onDelete,
    onEdit,
    radius = 14,
    backgroundColor = COLORS.surface,
    trashWidth = 56,
    gap = 9,
    isOpen,
    onOpenChange,
    onSwipeStart,
}: SwipeDeleteRowProps) {
    const buttons = (onDelete ? 1 : 0) + (onEdit ? 1 : 0);
    const openX = -buttons * (trashWidth + gap);

    const openXRef = useRef(openX);
    openXRef.current = openX;

    const tx = useRef(new Animated.Value(0)).current;
    const txVal = useRef(0);
    const base = useRef(0);

    const [internalOpen, setInternalOpen] = useState(false);

    const onOpenChangeRef = useRef(onOpenChange);
    const onSwipeStartRef = useRef(onSwipeStart);

    onOpenChangeRef.current = onOpenChange;
    onSwipeStartRef.current = onSwipeStart;

    const animateTo = (to: number) => {
        Animated.spring(tx, {
            toValue: to,
            useNativeDriver: true,
            bounciness: 0,
            speed: 20,
        }).start();

        txVal.current = to;
    };

    const updateOpenState = (open: boolean) => {
        setInternalOpen(open);
        onOpenChangeRef.current?.(open);

        animateTo(open ? openXRef.current : 0);
    };

    // 외부에서 열림 상태가 변경되면 애니메이션 적용
    useEffect(() => {
        if (isOpen !== undefined) {
            animateTo(isOpen ? openX : 0);
        }
    }, [isOpen, openX]);

    const pan = useRef(
        PanResponder.create({
            onMoveShouldSetPanResponder: (_e, g) => {
                const isHorizontal =
                    Math.abs(g.dx) > 8 &&
                    Math.abs(g.dx) > Math.abs(g.dy) * 1.5;

                return isHorizontal;
            },

            onPanResponderTerminationRequest: () => false,

            onPanResponderGrant: () => {
                tx.stopAnimation((value) => {
                    base.current = value;
                    txVal.current = value;
                });

                // 다른 항목이 열려 있다면 부모 화면에서 닫도록 알림
                onSwipeStartRef.current?.();
            },

            onPanResponderMove: (_e, g) => {
                const currentOpenX = openXRef.current;

                const next = Math.min(
                    0,
                    Math.max(
                        currentOpenX,
                        base.current + g.dx,
                    ),
                );

                tx.setValue(next);
                txVal.current = next;
            },

            onPanResponderRelease: () => {
                const shouldOpen =
                    txVal.current < openXRef.current / 2;

                updateOpenState(shouldOpen);
            },

            onPanResponderTerminate: () => {
                const shouldOpen =
                    txVal.current < openXRef.current / 2;

                updateOpenState(shouldOpen);
            },
        }),
    ).current;

    if (buttons === 0) {
        return (
            <View style={{ borderRadius: radius, backgroundColor }}>
                {children}
            </View>
        );
    }

    return (
        <View style={[styles.wrap, { borderRadius: radius }]}>
            {onDelete ? (
                <Pressable
                    style={[
                        styles.action,
                        {
                            width: trashWidth,
                            borderRadius: radius,
                            right: 0,
                        },
                    ]}
                    onPress={() => {
                        updateOpenState(false);
                        onDelete();
                    }}
                >
                    <TrashIcon
                        width={20}
                        height={20}
                        color={COLORS.textWeak}
                    />
                </Pressable>
            ) : null}

            {onEdit ? (
                <Pressable
                    style={[
                        styles.action,
                        {
                            width: trashWidth,
                            borderRadius: radius,
                            right: onDelete ? trashWidth + gap : 0,
                        },
                    ]}
                    onPress={() => {
                        updateOpenState(false);
                        onEdit();
                    }}
                >
                    <EditIcon
                        width={20}
                        height={20}
                        color={COLORS.textWeak}
                    />
                </Pressable>
            ) : null}

            <Animated.View
                {...pan.panHandlers}
                style={{
                    borderRadius: radius,
                    backgroundColor,
                    transform: [{ translateX: tx }],
                }}
            >
                {children}
            </Animated.View>
        </View>
    );
}

const styles = StyleSheet.create({
    wrap: {
        overflow: 'hidden',
    },

    action: {
        position: 'absolute',
        top: 0,
        bottom: 0,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: COLORS.fillMuted,
    },
});
