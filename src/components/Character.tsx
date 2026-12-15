import { Image, StyleProp, View, ViewStyle } from 'react-native';
import Metchi from '../assets/items/metch.png';
import { useEquippedLayers } from '../utils/characterStore';

/** 마이페이지와 같은 비율 (기본 캐릭터·아이템 레이어 모두 이 캔버스 기준) */
const RATIO = 245 / 252;

interface CharacterProps {
  /** 가로 크기 (세로는 비율로 자동) */
  size?: number;
  style?: StyleProp<ViewStyle>;
}

/** 멧치 캐릭터 + 사용자가 마이페이지에서 장착한 아이템 (배경 → 기본 모습 → 색상·눈·악세서리) */
export default function Character({ size = 160, style }: CharacterProps) {
  const { background, front } = useEquippedLayers();
  const box = { position: 'absolute' as const, top: 0, left: 0, width: size, height: size * RATIO };
  return (
    <View style={[{ width: size, height: size * RATIO }, style]}>
      {background.map((src, i) => <Image key={`bg${i}`} source={src} style={box} resizeMode="contain" />)}
      <Image source={Metchi} style={box} resizeMode="contain" />
      {front.map((src, i) => <Image key={`fg${i}`} source={src} style={box} resizeMode="contain" />)}
    </View>
  );
}
