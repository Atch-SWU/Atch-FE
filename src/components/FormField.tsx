import { View, TextInput, StyleSheet, KeyboardTypeOptions } from 'react-native';
import { COLORS, TYPOGRAPHY } from '../constants/token';

interface FormFieldProps {
  value: string;
  onChangeText: (t: string) => void;
  placeholder: string;
  multiline?: boolean;
  height?: number;
  keyboardType?: KeyboardTypeOptions;
  /** false면 수정할 수 없다 (글자색을 흐리게) */
  editable?: boolean;
}

/** 태스크 추가 입력 필드 (피그마: 55h r12 흰 배경 + gray200 테두리 / 메모 110h) */
export default function FormField({
  value, onChangeText, placeholder, multiline, height = 55, keyboardType, editable = true,
}: FormFieldProps) {
  return (
    <View style={[styles.box, { height }, multiline && styles.boxMulti]}>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={COLORS.textPlaceholder}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        keyboardType={keyboardType}
        editable={editable}
        style={[multiline ? styles.inputMulti : styles.input, multiline && { height: height - 40 }, !editable && { color: COLORS.textWeak }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 21,
    justifyContent: 'center',
  },
  boxMulti: { paddingVertical: 19, justifyContent: 'flex-start' },
  input: { ...TYPOGRAPHY.formInputText, color: COLORS.textStrong, paddingVertical: 0 },
  inputMulti: { ...TYPOGRAPHY.formInputText, color: COLORS.textStrong, paddingVertical: 0 },
});
