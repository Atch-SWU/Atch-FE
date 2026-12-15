import type { TodoResponse } from '../api/todoApi';

export interface TaskParam {
  /** 서버 Todo ID (완료 처리에 사용) */
  id?: number;
  title: string;
  estimateText: string;
  /** 이미 진행한 시간(초). 완료 취소한 작업처럼 남은 시간으로 이어서 시작할 때 사용 */
  elapsedSec?: number;
  /** 서버 상태가 일시정지(PAUSED)인 작업이면 true: 타이머는 시작이 아니라 재개 API 를 써야 한다 */
  paused?: boolean;
  /** 작업 정보 팝업용 메모 (없으면 '-') */
  memo?: string;
}

export type RootStackParamList = {
  Onboarding: undefined;
  Login: undefined;
  SignUp: undefined;
  SignUpComplete: undefined;
  FindPassword: undefined;
  Main: undefined;
  Settings: undefined;
  ProfileManage: undefined;
  MyInfo: undefined;
  ChangePassword: undefined;
  AppSettings: undefined;
  PushSettings: undefined;
  /** todo 를 넘기면 수정 모드, startDate("YYYY-MM-DD")를 넘기면 시작·종료 날짜 기본값 */
  TaskCreate: { todo?: TodoResponse; startDate?: string } | undefined;
  CompletedTasks: undefined;
  RecurrenceManage: undefined,
  Timer: { task: TaskParam; /** 이 작업 다음에 보여줄 작업 */ nextTask?: TaskParam | null };
  SessionComplete: {
    taskTitle: string;
    taskDate: string;
    /** 실제 소요(초) */
    elapsedSec: number;
    /** 예상 소요(초) */
    estimateSec: number;
    pauseCount: number;
    nextTask: TaskParam | null;
  };
  RecurrenceEdit: {
    id: number;
    title: string;
  };
};
