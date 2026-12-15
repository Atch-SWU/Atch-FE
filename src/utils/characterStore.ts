import { useEffect, useSyncExternalStore } from 'react';
import type { ImageSourcePropType } from 'react-native';
import { getCharacter, CharacterSlot } from '../api/characterItemApi';

/** 서버 아이템 ID → 캐릭터에 겹쳐 입히는 앱 내 PNG (기본 캐릭터와 같은 캔버스 크기) */
export const ITEM_LAYER_IMAGES: Record<number, ImageSourcePropType> = {
  1: require('../assets/items/accessory/cook.png'),
  2: require('../assets/items/accessory/cream.png'),
  3: require('../assets/items/accessory/towel.png'),
  4: require('../assets/items/accessory/bandana.png'),
  5: require('../assets/items/accessory/santa.png'),
  6: require('../assets/items/accessory/crown.png'),
  7: require('../assets/items/accessory/party.png'),
  8: require('../assets/items/accessory/starpin.png'),
  9: require('../assets/items/accessory/mug_orange.png'),
  10: require('../assets/items/accessory/mug_white.png'),
  11: require('../assets/items/accessory/lollipop.png'),
  12: require('../assets/items/accessory/wizard.png'),
  13: require('../assets/items/accessory/pencil.png'),
  14: require('../assets/items/accessory/magnifier.png'),
  15: require('../assets/items/accessory/candycane.png'),
  16: require('../assets/items/accessory/books.png'),
  17: require('../assets/items/accessory/freckles.png'),
};

export interface EquippedLayers {
  background: ImageSourcePropType[];
  front: ImageSourcePropType[];
}

const EMPTY: EquippedLayers = { background: [], front: [] };
let slotsState: CharacterSlot[] = [];
let layers: EquippedLayers = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();

/** 장착 슬롯을 그리는 순서대로 정리: 배경 → (기본 캐릭터) → 색상·눈·악세서리 */
function toLayers(slots: CharacterSlot[]): EquippedLayers {
  const pick = (category: string) => {
    const slot = slots.find((s) => s.category.toUpperCase() === category);
    const img = slot?.item ? ITEM_LAYER_IMAGES[slot.item.id] : undefined;
    return img ? [img] : [];
  };
  return {
    background: pick('BACKGROUND'),
    front: [...pick('COLOR'), ...pick('EYES'), ...pick('ACCESSORY')],
  };
}

/** 서버에서 받은 장착 슬롯을 저장하고 이를 쓰는 모든 캐릭터를 갱신 (마이페이지 장착·해제 직후에도 호출) */
export function setEquippedSlots(slots: CharacterSlot[]) {
  slotsState = slots;
  layers = toLayers(slots);
  loaded = true;
  listeners.forEach((l) => l());
}

/** 장착 성공 응답(해당 슬롯 하나)으로 그 슬롯만 교체한다. 전체를 다시 조회하지 않는다 */
export function applyEquippedSlot(slot: CharacterSlot) {
  const category = slot.category.toUpperCase();
  setEquippedSlots([...slotsState.filter((s) => s.category.toUpperCase() !== category), slot]);
}

/** 해제 성공(204) 후 해당 슬롯을 비워 기본 모습으로 표시한다 */
export function clearEquippedSlot(category: string) {
  const key = category.toUpperCase();
  setEquippedSlots(slotsState.filter((s) => s.category.toUpperCase() !== key));
}

/** 서버의 현재 캐릭터를 다시 불러온다. 실패하면 마지막으로 불러온 모습을 유지한다 */
export async function refreshCharacter() {
  try {
    const res = await getCharacter();
    setEquippedSlots(res.slots);
  } catch {
    // 로그인 전이거나 네트워크 오류: 기존 모습 유지
  }
}

/** 로그아웃 시 이전 사용자의 캐릭터가 남지 않도록 초기화 */
export function resetCharacter() {
  layers = EMPTY;
  loaded = false;
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => { listeners.delete(l); };
};

/** 현재 장착한 아이템 레이어. 화면에 나타날 때마다 최신 상태로 한 번 갱신한다 */
export function useEquippedLayers(): EquippedLayers {
  const value = useSyncExternalStore(subscribe, () => layers, () => layers);
  useEffect(() => { void refreshCharacter(); }, []);
  return value;
}

export const isCharacterLoaded = () => loaded;
