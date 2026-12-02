import { Fragment, useEffect, useState } from 'react';
import { View, Pressable, TextInput, StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import AppText from './AppText';
import { COLORS } from '../constants/token';
import { formatMinutes } from '../utils/duration';

// TODO: 디자인 토큰에 gray200 / gray300 / orange001 이 있으면 해당 토큰으로 교체
const GRAY_200 = '#E5E5E5'; // 구분선
const GRAY_300 = '#D1D1D1'; // X 아이콘
const CHIP_FILL = '#FFF0E7'; // 시간 입력 칩 배경
const ORANGE_500 = COLORS.primary; // 편집 중 입력창 테두리 (orange500 토큰이 있으면 교체)
const ORANGE_600 = COLORS.primary; // '+ 세부 태스크 추가' 글자색 (orange600 토큰이 있으면 교체)
const FONT_SUIT_MEDIUM = 'SUIT-Medium'; // 프로젝트에 등록된 SUIT Medium 폰트명으로 교체

export interface Subtask {
  id: string;
  label: string;
  /** null = 아직 시간 미입력 */
  minutes: number | null;
}

interface SubtaskListProps {
  items: Subtask[];
  onPressChip: (id: string) => void;
  /** 이름 수정 완료 시 호출 */
  onEditLabel: (id: string, label: string) => void;
  /** X 버튼으로 삭제 */
  onDelete: (id: string) => void;
  /** 세부 분량 직접 추가 (없으면 버튼을 그리지 않음) */
  onAdd?: () => void;
  adding?: boolean;
  /** 이 id의 행을 바로 편집 모드로 연다 (새로 추가한 행용) */
  autoEditId?: string | null;
}

/** 끝이 둥근 체크 아이콘 (흰색, stroke 2, 버튼 정중앙) */
function CheckIcon() {
  return (
    <Svg width={16} height={16} viewBox="0 0 16 16" fill="none">
      <Path
        d="M3.5 8.5L6.5 11.5L12.5 4.5"
        stroke="#fff"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** 끝이 둥근 X 아이콘 (gray300, 라인 끝 radius 3) */
function CloseIcon() {
  return (
    <View style={styles.xWrap}>
      <View style={[styles.xLine, { transform: [{ rotate: '45deg' }] }]} />
      <View style={[styles.xLine, { transform: [{ rotate: '-45deg' }] }]} />
    </View>
  );
}

/** AI 세부 분량 리스트: 흰 카드, 행 구분선(카드 끝까지), 우측 '시간 입력' 칩 + X 삭제, 라벨 탭 시 인라인 편집 */
export default function SubtaskList({
  items,
  onPressChip,
  onEditLabel,
  onDelete,
  onAdd,
  adding,
  autoEditId,
}: SubtaskListProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  const startEdit = (it: Subtask) => {
    setEditingId(it.id);
    setDraft(it.label);
  };

  // 새로 추가된 행은 바로 편집 모드로
  useEffect(() => {
    if (!autoEditId) return;
    const target = items.find((i) => i.id === autoEditId);
    if (target) startEdit(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoEditId]);

  const commitEdit = () => {
    if (!editingId) return;
    const next = draft.trim();
    const original = items.find((i) => i.id === editingId)?.label;
    // 빈 값이거나 변경 없으면 저장하지 않고 닫기
    if (next && next !== original) onEditLabel(editingId, next);
    setEditingId(null);
  };

  return (
    <View style={styles.card}>
      {items.map((it) => {
        const isEditing = editingId === it.id;
        return (
          <Fragment key={it.id}>
            <View style={[styles.row, isEditing && styles.rowEditing]}>
              {isEditing ? (
                <>
                  <TextInput
                    style={styles.input}
                    value={draft}
                    onChangeText={setDraft}
                    autoFocus
                    returnKeyType="done"
                    onSubmitEditing={commitEdit}
                    selectionColor={ORANGE_500}
                  />
                  <Pressable style={styles.checkBtn} onPress={commitEdit} hitSlop={6}>
                    <CheckIcon />
                  </Pressable>
                </>
              ) : (
                <>
                  <Pressable style={styles.label} onPress={() => startEdit(it)}>
                    <AppText variant="subtaskLabel" color={COLORS.textStrong} numberOfLines={1}>
                      {it.label}
                    </AppText>
                  </Pressable>
                  <Pressable
                    style={styles.chip}
                    onPress={() => {
                      setEditingId(null);
                      onPressChip(it.id);
                    }}
                  >
                    <AppText variant="subtaskChipText" color={COLORS.primary}>
                      {it.minutes == null ? '시간 입력' : formatMinutes(it.minutes)}
                    </AppText>
                  </Pressable>
                  <Pressable
                    style={styles.deleteBtn}
                    hitSlop={8}
                    onPress={() => {
                      setEditingId(null);
                      onDelete(it.id);
                    }}
                  >
                    <CloseIcon />
                  </Pressable>
                </>
              )}
            </View>
            {/* 카드 끝까지 채우는 구분선 */}
            <View style={styles.divider} />
          </Fragment>
        );
      })}

      {onAdd ? (
        <Pressable style={styles.addRow} disabled={adding} onPress={onAdd} hitSlop={6}>
          <AppText variant="subtaskChipText" color={ORANGE_600} style={styles.addText}>
            {adding ? '추가하는 중...' : '+ 세부 태스크 추가'}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const ROW_HEIGHT = 56;
const ROW_PADDING_H = 21; // 카드 가장자리 ~ 안쪽 텍스트 간격

const styles = StyleSheet.create({
  // 가로 패딩은 카드가 아니라 행에 둔다 → 구분선이 카드 끝까지 닿는다
  card: {
    alignSelf: 'stretch', // 부모 너비에 맞춰 늘어남 (고정 너비 없음)
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    overflow: 'hidden',
  },
  row: {
    minHeight: ROW_HEIGHT,
    paddingHorizontal: ROW_PADDING_H,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  // 편집 모드: 입력창은 카드 왼쪽에서 11만 띄우고, 오른쪽 여백은 그대로
  rowEditing: { paddingLeft: 11 },
  divider: { height: 1, alignSelf: 'stretch', backgroundColor: GRAY_200 },
  label: { flex: 1, minWidth: 0, paddingVertical: 14 },

  // 시간 입력 칩: 수정 전 크기 그대로 (minWidth 60 / height 25 / px 10), r10, fill FFF0E7
  chip: {
    flexShrink: 0, // 화면이 좁아져도 칩은 줄어들지 않고, 라벨만 말줄임
    minWidth: 60,
    height: 25,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: CHIP_FILL,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // X 아이콘: gray300, 끝이 둥근 라인
  deleteBtn: { flexShrink: 0, width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  xWrap: { width: 12, height: 12, alignItems: 'center', justifyContent: 'center' },
  xLine: { position: 'absolute', width: 15, height: 2, borderRadius: 3, backgroundColor: GRAY_300 },

  // 편집 모드
  input: {
    flex: 1,
    minWidth: 0,
    height: 40,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: ORANGE_500, // RN의 border는 박스 안쪽으로 그려진다 = inside stroke
    borderRadius: 10,
    fontSize: 16,
    color: COLORS.textStrong,
  },
  checkBtn: {
    flexShrink: 0,
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#111',
    alignItems: 'center',
    justifyContent: 'center',
  },

  addText: { fontFamily: FONT_SUIT_MEDIUM, fontSize: 15, fontWeight: '500' },
  addRow: { minHeight: ROW_HEIGHT, paddingHorizontal: ROW_PADDING_H, justifyContent: 'center', alignItems: 'flex-start' },
});