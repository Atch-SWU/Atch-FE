
import { apiClient } from './apiClient';

// 다음 보상 목표
export interface NextReward {
    grade: string;
    targetCompletionPercent: number;
    remainingPercentagePoints: number;
    remainingTodoCount: number;
}

// 오늘의 보상 진행도 응답
export interface RewardProgressResponse {
    date: string;
    asOf: string;
    assignedTodoCount: number;
    completedTodoCount: number;
    completionPercent: number;
    nextReward: NextReward | null;
}

// 오늘의 보상 진행도 조회
export const getRewardProgress = () => {
    return apiClient.get<RewardProgressResponse>(
        '/api/v1/rewards/progress',
    );
};
