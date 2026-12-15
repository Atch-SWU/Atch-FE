import { apiClient, ApiError } from './apiClient';
import { getErrorMessage } from './todoApi';
import type { TodoInput, TodoResponse } from './todoApi';

// ===== 타입 (스웨거 api-docs.json 기준) =====

/** 일정 (서울 기준 날짜/시각). 하루종일이면 시각은 null */
export interface Schedule {
  startDate: string;
  startTime: string | null;
  dueDate: string;
  dueTime: string | null;
  allDay: boolean;
}

export interface AiDraft {
  draftId: string;
}

export interface DecompositionStep {
  draftId: string;
  position: number;
  title: string;
}

export interface TaskDecomposition {
  decompositionDraftId: string;
  sourceTaskName: string | null;
  steps: DecompositionStep[];
}

/** 작업 하나의 시간 예측 결과 (사용하는 필드만) */
export interface TimePredictionResult {
  draftId: string;
  userEstimatedDurationMinutes: number;
  /** 최종 제안시간(분) */
  aiEstimatedDurationMinutes: number;
  mode: 'HYBRID' | 'STATISTICAL_BASELINE';
}

export interface TimePrediction {
  prediction: TimePredictionResult;
  /** 투두 저장 시 estimateChoice 에 그대로 복사 (10분 유효) */
  predictionToken: string;
}

export interface TimePredictionBatch {
  predictions: TimePredictionResult[];
  totalUserEstimatedDurationMinutes: number;
  totalAiEstimatedDurationMinutes: number;
  predictionToken: string;
}

export interface DecomposedTaskInput {
  draftId: string;
  title: string;
  /** 시간을 입력하지 않은 세부 작업은 생략 */
  userEstimatedDurationMinutes?: number;
}

export interface EstimateChoice {
  draftId: string;
  selectedEstimateType: 'USER' | 'AI';
  predictionToken?: string;
}

export interface DecomposedCreateInput extends Schedule {
  creationRequestId: string;
  decompositionDraftId: string;
  sourceTaskName: string;
  memo?: string | null;
  tasks: DecomposedTaskInput[];
  estimateChoice?: EstimateChoice;
}

interface DecomposedCreateResponse {
  items: { draftId: string; todo: TodoResponse }[];
}

// ===== 호출 =====

const AI = '/api/v1/ai';

/** 저장 전 새 작업의 AI 초안 발급 */
/** parentDraftId 를 주면 분해 후 사용자가 직접 추가한 세부 작업의 초안을 발급, todoId 를 주면 이미 저장된 본인 투두(수정 화면)의 초안을 발급 */
export const createDraft = (parentDraftId?: string, todoId?: number) =>
  apiClient.post<AiDraft>(
    `${AI}/drafts`,
    parentDraftId ? { parentDraftId } : todoId != null ? { todoId } : {},
  );

export const decomposeTask = (input: Schedule & {
  draftId: string;
  title: string;
  taskDescription?: string | null;
  memo?: string | null;
}) => apiClient.post<TaskDecomposition>(`${AI}/task-decompositions`, input);

export const predictTime = (input: {
  draftId: string;
  title: string;
  memo?: string | null;
  userEstimatedDurationMinutes: number;
}) => apiClient.post<TimePrediction>(`${AI}/time-predictions`, input);

export const predictTimeBatch = (input: {
  decompositionDraftId: string;
  sourceTaskName: string;
  memo?: string | null;
  tasks: DecomposedTaskInput[];
}) => apiClient.post<TimePredictionBatch>(`${AI}/time-predictions/batch`, input);

export const createDecomposedTodos = (input: DecomposedCreateInput) =>
  apiClient.post<DecomposedCreateResponse>('/api/v1/todos/decomposed', input);

/** AI 호출 단계 (오류 문구를 단계별로 나누기 위함) */
export type AiStep = 'draft' | 'decompose' | 'predict' | 'save';

/**
 * 스웨거의 AI·투두 생성 오류 응답을 화면 문구로 바꾼다.
 * 409: AI 호출 진행 중 / 이미 성공한 작업에 다른 입력 / 만료되었거나 입력이 다른 제안
 * 429: 사용자별 호출 제한 (Retry-After) · 502/504: 외부 AI 실패·시간 초과 · 503: 서버 장애
 */
export function getAiErrorMessage(error: unknown, step: AiStep): string {
  if (error instanceof ApiError) {
    if (error.status === 409) {
      if (step === 'decompose') return '이 작업은 AI가 이미 처리 중이거나 다른 내용으로 나눈 기록이 있어요. 잠시 뒤 다시 시도해 주세요.';
      if (step === 'predict') return '이 작업은 AI가 이미 처리 중이거나 다른 입력으로 예측한 기록이 있어요. 잠시 뒤 다시 시도해 주세요.';
      if (step === 'save') return 'AI 제안이 만료됐거나 입력이 바뀌었어요. 시간을 다시 예측하거나 AI 제안 없이 추가해 주세요.';
    }
    if (error.status === 502 && step === 'decompose') return 'AI가 작업을 나누지 못했어요. 다시 시도하거나 나누지 않고 추가해 주세요.';
    if (error.status === 504 && step === 'decompose') return 'AI 응답이 너무 오래 걸려요. 잠시 뒤 다시 시도하거나 나누지 않고 추가해 주세요.';
  }
  return getErrorMessage(error);
}

export type { TodoInput };
