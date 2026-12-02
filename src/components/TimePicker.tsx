import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  View, ScrollView, Pressable, StyleSheet, Platform,
  type NativeSyntheticEvent, type NativeScrollEvent,
} from 'react-native';
import AppText from './AppText';
import { COLORS } from '../constants/token';

interface TimePickerProps {
  value: Date;
  onChange: (d: Date) => void;
}

// ===== 휠 모양 설정 =====
const ITEM_H = 34; // 한 줄 높이
const VISIBLE = 5; // 보이는 줄 수 (가운데 줄이 선택값)
const LIST_H = ITEM_H * VISIBLE;
const COPIES = 7; // 무한 반복처럼 보이게 목록을 7번 이어 붙인다
const MID = 3; // 그중 가운데(4번째) 묶음에서 시작
// TODO: 디자인 토큰에 맞는 회색이 있으면 교체
const COLOR_NEAR = '#BDBDBD'; // 선택값 바로 위/아래
const COLOR_FAR = '#E6E6E6'; // 그 바깥

interface Option { label: string; value: number }

const AMPM: Option[] = [
  { label: 'AM', value: 0 },
  { label: 'PM', value: 1 },
];
const HOURS: Option[] = Array.from({ length: 12 }, (_, i) => ({ label: String(i + 1), value: i + 1 }));
const MINUTES: Option[] = Array.from({ length: 12 }, (_, i) => ({ label: String(i * 5).padStart(2, '0'), value: i * 5 }));

/** 한 열 휠: 스크롤하면 가운데 줄에 맞춰 멈추고, 줄을 탭해도 선택된다. loop면 위아래로 계속 돈다. */
function Wheel({
  options, selected, onSelect, width, loop,
}: { options: Option[]; selected: number; onSelect: (v: number) => void; width: number; loop: boolean }) {
  const n = options.length;
  const copies = loop ? COPIES : 1;
  const base = loop ? n * MID : 0;
  const selIdx = Math.max(0, options.findIndex((o) => o.value === selected));

  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const [center, setCenter] = useState(base + selIdx);
  const centerRef = useRef(base + selIdx);

  const scrollToIndex = (i: number, animated: boolean) => ref.current?.scrollTo({ y: i * ITEM_H, animated });
  const markCenter = (i: number) => {
    if (centerRef.current !== i) { centerRef.current = i; setCenter(i); }
  };

  // 처음 위치 맞추기 + 값이 바깥에서 바뀌었을 때 따라가기
  useEffect(() => {
    const target = base + selIdx;
    const t = setTimeout(() => { scrollToIndex(target, false); markCenter(target); }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selIdx, base]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  // 스크롤이 멈추면: 줄에 정렬 → 값 확정 → (loop) 가운데 묶음으로 조용히 되돌리기
  const settle = (y: number) => {
    const raw = Math.min(n * copies - 1, Math.max(0, Math.round(y / ITEM_H)));
    const v = options[raw % n].value;
    if (v !== selectedRef.current) onSelect(v);
    if (Math.abs(y - raw * ITEM_H) > 1) {
      scrollToIndex(raw, true); // 줄 사이에 멈췄으면 가까운 줄로
    } else if (loop && (raw < n * 2 || raw >= n * 5)) {
      const t = base + (raw % n); // 같은 값의 가운데 묶음 위치 (화면상 변화 없음)
      scrollToIndex(t, false);
      markCenter(t);
    }
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    markCenter(Math.round(y / ITEM_H));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => settle(y), 120);
  };

  return (
    <ScrollView
      ref={ref}
      style={{ width, height: LIST_H }}
      contentContainerStyle={{ paddingVertical: ITEM_H * Math.floor(VISIBLE / 2) }}
      showsVerticalScrollIndicator={false}
      scrollEventThrottle={16}
      onScroll={onScroll}
      snapToInterval={Platform.OS === 'web' ? undefined : ITEM_H}
      decelerationRate="fast"
      nestedScrollEnabled
    >
      {Array.from({ length: n * copies }, (_, i) => {
        const dist = Math.abs(i - center);
        const color = dist === 0 ? COLORS.textMain : dist === 1 ? COLOR_NEAR : COLOR_FAR;
        return (
          <Pressable key={i} style={styles.item} onPress={() => scrollToIndex(i, true)}>
            <AppText variant="formPillText" color={color} style={styles.itemText}>{options[i % n].label}</AppText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** 시간 피커 (iOS 스타일 휠): 오전/오후 · 시(1~12) · 분(5분 단위). 네이티브/웹 공용 */
export default function TimePicker({ value, onChange }: TimePickerProps) {
  const h24 = value.getHours();
  const ampm = h24 < 12 ? 0 : 1;
  const hour12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const minute = (Math.round(value.getMinutes() / 5) * 5) % 60;

  const emit = (nextAmpm: number, nextHour12: number, nextMinute: number) => {
    const d = new Date(value);
    d.setHours((nextHour12 % 12) + nextAmpm * 12, nextMinute, 0, 0);
    onChange(d);
  };

  return (
    <View style={styles.wrap}>
      <Wheel options={AMPM} selected={ampm} onSelect={(v) => emit(v, hour12, minute)} width={80} loop={false} />
      <Wheel options={HOURS} selected={hour12} onSelect={(v) => emit(ampm, v, minute)} width={64} loop />
      <Wheel options={MINUTES} selected={minute} onSelect={(v) => emit(ampm, hour12, v)} width={64} loop />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', paddingVertical: 8 },
  item: { height: ITEM_H, alignItems: 'center', justifyContent: 'center' },
  itemText: { fontSize: 22, lineHeight: 28 },
});