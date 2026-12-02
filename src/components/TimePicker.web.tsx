import { useEffect, useRef, type ComponentRef } from 'react';
import { View, ScrollView, Pressable, StyleSheet } from 'react-native';
import AppText from './AppText';
import { COLORS } from '../constants/token';

interface TimePickerProps {
  value: Date;
  onChange: (d: Date) => void;
}

const ITEM_H = 40;
const LIST_H = ITEM_H * 4; // 한 번에 4칸이 보이고 나머지는 스크롤

interface Option { label: string; value: number }

const AMPM: Option[] = [
  { label: 'AM', value: 0 },
  { label: 'PM', value: 1 },
];
const HOURS: Option[] = Array.from({ length: 12 }, (_, i) => ({ label: String(i + 1).padStart(2, '0'), value: i + 1 }));
const MINUTES: Option[] = Array.from({ length: 12 }, (_, i) => ({ label: String(i * 5).padStart(2, '0'), value: i * 5 }));

/** 한 열: 탭해서 선택하고, 선택된 항목이 보이도록 자동 스크롤 */
function Column({
  options, selected, onSelect, width, scrollable = true,
}: { options: Option[]; selected: number; onSelect: (v: number) => void; width: number; scrollable?: boolean }) {
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const idx = Math.max(0, options.findIndex((o) => o.value === selected));

  // 선택된 항목이 위에서 두 번째 칸쯤 오도록 스크롤
  useEffect(() => {
    if (!scrollable) return;
    ref.current?.scrollTo({ y: Math.max(0, (idx - 1) * ITEM_H), animated: true });
  }, [idx, scrollable]);

  return (
    <ScrollView
      ref={ref}
      style={{ width, height: scrollable ? LIST_H : undefined }}
      scrollEnabled={scrollable}
      showsVerticalScrollIndicator={false}
    >
      {options.map((o) => {
        const active = o.value === selected;
        return (
          <Pressable key={o.value} onPress={() => onSelect(o.value)} style={[styles.item, active && styles.itemActive]}>
            <AppText variant="formPillText" color={active ? COLORS.primary : COLORS.textBody}>{o.label}</AppText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** 웹용 시간 피커: 오전/오후 · 시 · 분(5분 단위)을 탭으로 고른다. 선택 즉시 반영, 필을 다시 누르면 닫힘 */
export default function TimePicker({ value, onChange }: TimePickerProps) {
  const h24 = value.getHours();
  const ampm = h24 < 12 ? 0 : 1;
  const hour12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const minute = Math.round(value.getMinutes() / 5) * 5 % 60;

  const emit = (nextAmpm: number, nextHour12: number, nextMinute: number) => {
    const d = new Date(value);
    d.setHours((nextHour12 % 12) + nextAmpm * 12, nextMinute, 0, 0);
    onChange(d);
  };

  return (
    <View style={styles.wrap}>
      <Column options={AMPM} selected={ampm} onSelect={(v) => emit(v, hour12, minute)} width={72} scrollable={false} />
      <Column options={HOURS} selected={hour12} onSelect={(v) => emit(ampm, v, minute)} width={72} />
      <Column options={MINUTES} selected={minute} onSelect={(v) => emit(ampm, hour12, v)} width={72} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-start', gap: 12, paddingVertical: 12 },
  item: { height: ITEM_H, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  itemActive: { backgroundColor: COLORS.fillSoft },
});