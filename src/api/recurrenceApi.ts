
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
