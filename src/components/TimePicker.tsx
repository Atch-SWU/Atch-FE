import { View, StyleSheet } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { COLORS } from '../constants/token';

interface TimePickerProps {
  value: Date;
  onChange: (d: Date) => void;
}

/** 네이티브(iOS/Android) 시간 피커 (실시간 반영, 확인 버튼 없음 — 필을 다시 누르면 닫힘)
 *  웹에서는 같은 폴더의 TimePicker.web.tsx 가 대신 사용된다. */
export default function TimePicker({ value, onChange }: TimePickerProps) {
  return (
    <View style={styles.timeWrap}>
      <DateTimePicker
        value={value}
        mode="time"
        display="spinner"
        minuteInterval={5}
        textColor={COLORS.textMain}
        onChange={(_e: unknown, d?: Date) => { if (d) onChange(d); }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  timeWrap: { paddingVertical: 4 },
});