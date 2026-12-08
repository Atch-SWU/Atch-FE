
import { apiClient } from './apiClient';

/** 반복 추천 전체 설정 (GET /api/v1/settings/recurrence) */
export interface RecurrenceSettings {
    /** 새 반복 패턴 감지·추천 사용 여부 */
    repeatRecommendationEnabled?: boolean;
}

// 반복 추천 설정 조회
export const getRecurrenceSettings = () =>
    apiClient.get<RecurrenceSettings | null>('/api/v1/settings/recurrence');

// 반복 추천 설정 변경
export const updateRecurrenceSettings = (enabled: boolean) =>
    apiClient.patch<unknown>('/api/v1/settings/recurrence', {
        repeatRecommendationEnabled: enabled,
    });

/** 등록된 반복 일정 */
export interface RecurrenceRule {
    id: number;
    sourcePatternId: number;
    taskName: string;
    frequency: string;
    dayOfWeek: string | null;
    allDay: boolean;
    scheduledTime: string | null;
    memo: string | null;
    defaultDeadlineOffsetMinutes: number | null;
    defaultUserEstimatedDurationMinutes: number | null;
    enabled: boolean;
    generationNotBefore: string | null;
    createdAt: string;
    updatedAt: string;
}

/** 반복 일정 조회 응답 */
export interface RecurrenceRuleResponse {
    items: RecurrenceRule[];
}

/**
 * 반복 일정 목록 조회
 * GET /api/v1/recurrence-rules
 *
 * enabled를 전달하지 않으므로 활성·비활성 전체 조회
 * 삭제된 규칙은 서버에서 제외
 */
export const getRecurrenceRules = () =>
    apiClient.get<RecurrenceRuleResponse>(
        '/api/v1/recurrence-rules?page=0&size=100',
    );

/** 반복 일정 수정 요청 (PUT /api/v1/recurrence-rules/{ruleId}) */
export interface RecurrenceRuleUpdateRequest {
    /** 규칙명 겸 생성될 투두 이름 (앞뒤 공백 제거 후 1~200자) */
    taskName: string;
    /** 기본 메모 (최대 2000자). null이면 기존 메모 삭제 */
    memo: string | null;
    /** WEEKLY는 MONDAY~SUNDAY 중 하나 필수, DAILY는 null */
    dayOfWeek: string | null;
    /** true면 scheduledTime은 null, 마감 간격은 1440 */
    allDay: boolean;
    /** 서울 기준 예정 시각 (예: 09:00:00). allDay=false면 필수 */
    scheduledTime: string | null;
    /** 시작부터 마감까지의 간격(분). 시각 지정이면 양수 필수 */
    defaultDeadlineOffsetMinutes: number;
    /** 이후 회차의 기본 예상 소요시간(분). null이면 해제 */
    defaultUserEstimatedDurationMinutes: number | null;
    /** 직전 응답의 updatedAt을 그대로 복사 (오래된 화면이면 409) */
    expectedUpdatedAt: string;
}

/** 반복 일정 상세 조회 (수정 폼 초기값 + updatedAt) */
export const getRecurrenceRule = (ruleId: number) =>
    apiClient.get<RecurrenceRule>(`/api/v1/recurrence-rules/${ruleId}`);

/** 반복 일정 전체 수정. 응답 형식이 명세에 없어 성공 여부만 사용 */
export const updateRecurrenceRule = (
    ruleId: number,
    body: RecurrenceRuleUpdateRequest,
) => apiClient.put<unknown>(`/api/v1/recurrence-rules/${ruleId}`, body);

/** 반복 일정 삭제 (논리 삭제, 204) */
export const deleteRecurrenceRule = (ruleId: number) =>
    apiClient.delete<void>(`/api/v1/recurrence-rules/${ruleId}`);

/** 개별 반복 일정 활성·비활성 변경. updatedAt은 직전 응답 값 */
export const setRecurrenceRuleEnabled = (
    ruleId: number,
    enabled: boolean,
    expectedUpdatedAt: string,
) =>
    apiClient.patch<unknown>(`/api/v1/recurrence-rules/${ruleId}/enabled`, {
        enabled,
        expectedUpdatedAt,
    });

/** 반복 등록 추천 (GET /api/v1/recurrence-recommendations) */
export interface RecurrenceRecommendation {
    patternId: number;
    taskName: string;
    frequency: string;
    dayOfWeek: string | null;
    allDay: boolean;
    scheduledTime: string | null;
    /** 등록·무시 요청의 expectedUpdatedAt에 그대로 복사 */
    updatedAt: string;
    /** 등록 폼 기본값 (명세에 필드 상세가 없어 있는 것만 사용) */
    templateSuggestion?: {
        memo?: string | null;
        defaultDeadlineOffsetMinutes?: number | null;
        defaultUserEstimatedDurationMinutes?: number | null;
    } | null;
}

/**
 * 반복 등록 추천 목록
 * - 추천 기능이 꺼져 있으면(enabled=false) 서버가 빈 목록을 주므로 빈 배열
 * - 응답 형식이 명세에 정의돼 있지 않아 배열/객체 형태를 모두 허용
 */
export async function getRecurrenceRecommendations(): Promise<
    RecurrenceRecommendation[]
> {
    const data = await apiClient.get<unknown>(
        '/api/v1/recurrence-recommendations?page=0&size=20',
    );

    if (Array.isArray(data)) return data as RecurrenceRecommendation[];

    if (data && typeof data === 'object') {
        const page = data as { enabled?: unknown; items?: unknown };

        if (page.enabled === false) return [];
        if (Array.isArray(page.items)) {
            return page.items as RecurrenceRecommendation[];
        }
    }

    return [];
}

/** 추천을 반복 일정으로 등록 (201 신규, 200 이미 등록된 같은 요청) */
export const registerRecurrenceRecommendation = (
    patternId: number,
    body: {
        memo: string | null;
        defaultDeadlineOffsetMinutes: number;
        defaultUserEstimatedDurationMinutes: number | null;
        expectedUpdatedAt: string;
    },
) =>
    apiClient.post<unknown>(
        `/api/v1/recurrence-recommendations/${patternId}/register`,
        body,
    );

/** "이번만 할게요": 감지 횟수를 0으로 초기화하고 이후 기록부터 다시 감지 */
export const skipRecurrenceRecommendation = (
    patternId: number,
    expectedUpdatedAt: string,
) =>
    apiClient.post<unknown>(
        `/api/v1/recurrence-recommendations/${patternId}/skip`,
        { expectedUpdatedAt },
    );

/** "다시 제안하지 않기": 같은 패턴을 다시 제안하지 않음 (해제 API 없음) */
export const dismissRecurrenceRecommendation = (
    patternId: number,
    expectedUpdatedAt: string,
) =>
    apiClient.post<unknown>(
        `/api/v1/recurrence-recommendations/${patternId}/dismiss`,
        { expectedUpdatedAt },
    );

/**
 * 등록된 반복 일정 개수
 * 활성·비활성 규칙을 모두 포함
 */
export async function getRecurrenceRuleCount(): Promise<number> {
    const data = await apiClient.get<unknown>(
        '/api/v1/recurrence-rules?page=0&size=100',
    );

    if (Array.isArray(data)) return data.length;

    if (data && typeof data === 'object') {
        const page = data as {
            totalElements?: unknown;
            items?: unknown;
            content?: unknown;
        };

        if (typeof page.totalElements === 'number') {
            return page.totalElements;
        }

        if (Array.isArray(page.items)) return page.items.length;
        if (Array.isArray(page.content)) return page.content.length;
    }

    return 0;
}
