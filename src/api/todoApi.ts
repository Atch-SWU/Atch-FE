import { apiClient, ApiError } from './apiClient';
import { formatMinutes } from '../utils/duration';
import { seoulDateFromMs } from '../utils/date';

export type TodoStatus = 'PENDING' | 'IN_PROGRESS' | 'PAUSED' | 'COMPLETED';

/** 서버 TodoResponse (시각은 UTC ISO, 날짜 기준은 Asia/Seoul) */
export interface TodoResponse {
  id: number;
  title: string;
  /** AI 분해 원본 작업명 (일반 Todo는 null) */
  sourceTaskName: string | null;
  memo: string | null;
  startAt: string;
  dueAt: string;
  currentScheduleDate: string;
  allDay: boolean;
  status: TodoStatus;
  completedAt: string | null;
  userEstimatedDurationMinutes: number;
  aiEstimatedDurationMinutes: number | null;
  /** 최종 선택 유형: USER=직접 입력값, AI=AI 제안값, 미설정이면 null */
  selectedEstimateType?: 'USER' | 'AI' | null;
  /** 최종 적용되는 예상 시간(분) */
  /** 예상 시간을 입력하지 않은 작업은 null/0 */
  estimatedDurationMinutes: number | null;
  /** 종료된 세션의 실제 소요 초 합계 */
  actualDurationSeconds: number;
  overdue: boolean;
  rolledOver: boolean;
}

interface TodoPageResponse {
  items: TodoResponse[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  hasNext: boolean;
}

/** 생성/수정 요청 (같은 필드) */
export interface TodoInput {
  title: string;
  memo?: string | null;
  /** "2026-10-29" */
  startDate: string;
  /** "09:00:00" (allDay면 null) */
  startTime: string | null;
  dueDate: string;
  dueTime: string | null;
  allDay: boolean;
  /** 예상 소요 시간(분). 입력하지 않았으면 필드를 보내지 않는다 (0 전송 금지) */
  userEstimatedDurationMinutes?: number;
  /** 저장 중복 방지용 UUID. 같은 저장을 재전송할 때는 같은 값을 유지 */
  creationRequestId?: string;
  /** AI 시간 예측을 연결해 저장할 때 (draftId 는 AI 초안, AI 선택 시 predictionToken 필수) */
  estimateChoice?: { draftId: string; selectedEstimateType: 'USER' | 'AI'; predictionToken?: string };
}

const BASE = '/api/v1/todos';

/** 해당 배정 날짜의 Todo 목록 (statuses 생략 시 전체 상태) */
export async function fetchTodosByDate(date: string, statuses?: TodoStatus[]): Promise<TodoResponse[]> {
  const params = [`date=${date}`, 'size=100'];
  if (statuses && statuses.length > 0) params.push(`status=${statuses.join(',')}`);
  const res = await apiClient.get<TodoPageResponse>(`${BASE}?${params.join('&')}`);
  // TODO(임시 디버그): 마감 초과 작업이 두 번 보이는 원인 확인용. 확인 후 삭제
  if (__DEV__) {
    console.log(
      `[todos ${date}]`,
      res.items.map((t) => ({
        id: t.id, title: t.title, status: t.status, overdue: t.overdue, rolledOver: t.rolledOver,
        currentScheduleDate: t.currentScheduleDate, startAt: t.startAt, dueAt: t.dueAt,
      })),
    );
  }
  return res.items;
}

/**
 * 캘린더 점 표시용: 오늘 이후(오늘 포함)에 할 일이 배정된 날짜들 ("YYYY-MM-DD").
 * 서버 목록은 '현재 배정 날짜' 기준이고 마감이 지난 미완료 작업은 오늘로 이월되므로,
 * 목록에 실제로 보이는 날짜와 점이 항상 일치하도록 과거 날짜는 표시하지 않는다.
 */
export async function fetchTodoDates(from: string, to: string): Promise<Set<string>> {
  const today = seoulDateFromMs(Date.now());
  const start = from > today ? from : today;
  const dates = new Set<string>();
  if (start > to) return dates;
  // GET /todos/calendar: 범위 안에서 투두가 있는 배정 날짜만 한 번에 받는다 (완료 포함, 삭제 제외)
  const res = await apiClient.get<{ dates?: string[] }>(`${BASE}/calendar?from=${start}&to=${to}`);
  (res?.dates ?? []).forEach((d) => {
    if (d >= today) dates.add(d);
  });
  return dates;
}

export function createTodo(input: TodoInput): Promise<TodoResponse> {
  return apiClient.post<TodoResponse>(BASE, input);
}

export function updateTodo(id: number, input: TodoInput): Promise<TodoResponse> {
  return apiClient.put<TodoResponse>(`${BASE}/${id}`, input);
}

export function deleteTodo(id: number): Promise<void> {
  return apiClient.delete<void>(`${BASE}/${id}`);
}

export function completeTodo(id: number): Promise<TodoResponse> {
  return apiClient.post<TodoResponse>(`${BASE}/${id}/complete`);
}

export function reopenTodo(id: number): Promise<TodoResponse> {
  return apiClient.post<TodoResponse>(`${BASE}/${id}/reopen`);
}

/** 화면에 보여줄 에러 문구 */
export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'TODO_PAUSE_REQUIRED') return '진행 중인 작업이에요. 먼저 일시정지해 주세요.';
    if (error.code === 'TODO_REOPEN_REQUIRED') return '완료된 작업이에요. 완료를 취소한 뒤 수정해 주세요.';
    if (error.status === 404) return '이미 삭제되었거나 찾을 수 없는 작업이에요.';
    if (error.status === 429) {
      return error.retryAfterSeconds
        ? `요청이 너무 많아요. ${error.retryAfterSeconds}초 뒤에 다시 시도해 주세요.`
        : '요청이 너무 많아요. 잠시 뒤에 다시 시도해 주세요.';
    }
    if (error.status === 503) return '서버가 잠시 불안정해요. 잠시 뒤에 다시 시도해 주세요.';
    // 입력 검증 실패(400)는 서버가 알려 준 필드별 이유를 함께 보여준다
    if (error.status === 400 && error.errors && error.errors.length > 0) {
      return `${error.message}\n${error.errors.map((e) => `· ${e.reason}`).join('\n')}`;
    }
    return error.message;
  }
  return '알 수 없는 오류가 발생했어요.';
}

// ===== 화면 표시용 변환 =====

/** 예상 시간이 입력된 작업인지 */
export const hasEstimate = (t: TodoResponse) => (t.estimatedDurationMinutes ?? 0) > 0;

/** "예상 45분" / "예상 1시간 20분" — 예상 시간이 없으면 빈 문자열(칩을 그리지 않음) */
export const estimateText = (t: TodoResponse) => (hasEstimate(t) ? `예상 ${formatMinutes(t.estimatedDurationMinutes!)}` : '');

/** 진행중 카드 문구: "예상 소요시간 45분" — 예상 시간이 없으면 빈 문자열 */
export const estimateLine = (t: TodoResponse) =>
  hasEstimate(t) ? `예상 소요시간 ${formatMinutes(t.estimatedDurationMinutes!)}` : '';

/** 이미 시작한 작업인지: 진행중·일시정지, 그리고 완료 취소로 대기 상태가 됐지만 진행 기록이 남은 작업 */
export const isStarted = (t: TodoResponse) =>
  t.status === 'IN_PROGRESS' || t.status === 'PAUSED' || (t.status === 'PENDING' && t.actualDurationSeconds > 0);

/** 목록 칩 문구: 이미 진행한 시간이 있으면(완료 취소 등) 남은 시간, 아니면 예상 시간 */
export const chipText = (t: TodoResponse) => {
  if (!hasEstimate(t) || t.actualDurationSeconds <= 0) return estimateText(t);
  const left = Math.max(0, Math.ceil((t.estimatedDurationMinutes! * 60 - t.actualDurationSeconds) / 60));
  return `남은 ${formatMinutes(left)}`;
};

/** "45분 진행" (1분 미만은 "35초 진행") */
export const progressText = (t: TodoResponse, seconds: number = t.actualDurationSeconds) => {
  const sec = Math.max(0, Math.floor(seconds));
  return sec < 60 ? `${sec}초 진행` : `${Math.floor(sec / 60)}분 진행`;
};

/** 예상 시간 대비 진행률 0~100 */
export const progressPercent = (t: TodoResponse, seconds: number = t.actualDurationSeconds) =>
  hasEstimate(t) ? Math.min(100, Math.round((seconds / 60 / t.estimatedDurationMinutes!) * 100)) : 0;

/** "30분 집중" */
export const focusText = (t: TodoResponse) => `${Math.round(t.actualDurationSeconds / 60)}분 집중`;

/** 마감일이 오늘(서울)인 미완료 작업인지. 마감 시각은 미포함 경계라 1ms 앞당겨 비교 */
export const isDueToday = (t: TodoResponse, todayStr: string) =>
  t.status !== 'COMPLETED' && seoulDateFromMs(Date.parse(t.dueAt) - 1) === todayStr;