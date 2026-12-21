import { apiJson, jsonInit, serverErrorOf } from '@core/apiClient';

/**
 * Dispatches course CRUD actions to the backend content-editor endpoint.
 */
export async function postCourseAction(body: Record<string, unknown>): Promise<void> {
  await apiJson('/api/content-editor/course', jsonInit('POST', body), { failure: (_res, data) => serverErrorOf(data) ?? 'Save failed' });
}
