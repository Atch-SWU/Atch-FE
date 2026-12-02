import { useEffect, useState } from 'react';
import { View, Pressable, TextInput, StyleSheet } from 'react-native';
import ModalCard from './ModalCard';
import AppText from './AppText';
import { COLORS, TYPOGRAPHY } from '../constants/token';

interface DurationStepperDialogProps {
  visible: boolean;
  initialMinutes: number;
  onCancel: () => void;
  onSave: (minutes: number) => void;
}

const STEP = 5;
const MIN = 5;
/** 직접 입력으로 허용하는 최소값 */
const MIN_INPUT = 1;
const MAX = 600;

/** 소요시간 스테퍼 팝업 (피그마 6:4399): 360x268 r18, ± 50x50, 값 40 ExtraBold */
export default function DurationStepperDialog({ visible, initialMinutes, onCancel, onSave }: DurationStepperDialogProps) {
  // 숫자를 직접 입력할 수 있도록 문자열로 들고 있다 (± 버튼은 현재 입력값 기준으로 증감)
  const [text, setText] = useState(String(initialMinutes));
  useEffect(() => { if (visible) setText(String(initialMinutes)); }, [visible, initialMinutes]);

  const current = () => parseInt(text, 10) || 0;
  const dec = () => setText(String(Math.max(MIN, current() - STEP)));
  const inc = () => setText(String(Math.min(MAX, current() + STEP)));
  const save = () => {
    const n = current();
    // 비워 두거나 0 이면 열 때의 값을 유지한다
    onSave(n < MIN_INPUT ? initialMinutes : Math.min(MAX, n));
  };

  return (
    <ModalCard visible={visible} onRequestClose={onCancel}>
      <View style={styles.body}>
        <AppText variant="popupTitle" color={COLORS.textMain}>소요시간</AppText>
        <View style={styles.valueRow}>
          <Pressable style={styles.stepBtn} onPress={dec}>
            <View style={styles.bar} />
          </Pressable>
          <View style={styles.valueBox}>
            <TextInput
              value={text}
              onChangeText={(v) => setText(v.replace(/[^0-9]/g, '').slice(0, 3))}
              keyboardType="number-pad"
              selectTextOnFocus
              maxLength={3}
              style={styles.valueInput}
              accessibilityLabel="소요시간(분)"
            />
            <AppText variant="stepperValue" color={COLORS.textMain}>분</AppText>
          </View>
          <Pressable style={styles.stepBtn} onPress={inc}>
            <View style={styles.bar} />
            <View style={[styles.bar, styles.barV]} />
          </Pressable>
        </View>
        <AppText variant="popupSub" color={COLORS.textWeak} style={styles.sub}>시간을 자유롭게 설정할 수 있어요.</AppText>
        <View style={styles.btnRow}>
          <Pressable style={[styles.btn, { backgroundColor: COLORS.fillSoft }]} onPress={onCancel}>
            <AppText variant="popupBtnSemi" color={COLORS.textWeak}>취소</AppText>
          </Pressable>
          <Pressable style={[styles.btn, { backgroundColor: COLORS.fillBlack }]} onPress={save}>
            <AppText variant="popupBtnSemi" color={COLORS.textInverse}>저장</AppText>
          </Pressable>
        </View>
      </View>
    </ModalCard>
  );
}

const styles = StyleSheet.create({
  body: { alignSelf: 'stretch', alignItems: 'center', paddingTop: 30, paddingBottom: 30, paddingHorizontal: 34 },
  valueRow: { alignSelf: 'stretch', marginTop: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepBtn: {
    width: 50, height: 50, borderRadius: 25, backgroundColor: COLORS.fillMuted, borderWidth: 1,
    borderColor: COLORS.borderStrong, alignItems: 'center', justifyContent: 'center',
  },
  valueBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  valueInput: { ...TYPOGRAPHY.stepperValue, color: COLORS.textMain, minWidth: 40, padding: 0, textAlign: 'right' },
  bar: { width: 16, height: 4, borderRadius: 2, backgroundColor: COLORS.textSub },
  barV: { position: 'absolute', width: 4, height: 16 },
  sub: { marginTop: 14 },
  btnRow: { flexDirection: 'row', gap: 12, marginTop: 24, alignSelf: 'stretch' },
  btn: { flex: 1, height: 51, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
