import { courseFilesUrl, type CourseFileSelection } from '@core/shared/courseFiles';
import { ATTACHMENT_READ_FAILED } from '@core/shared/attachmentReading';

export async function readCourseFileContent(file: CourseFileSelection, signal?: AbortSignal): Promise<string> {
  const response = await fetch(`${courseFilesUrl(file.courseId, file.id)}/text`, { signal });
  const data = await response.json().catch(() => null) as { verified?: boolean; text?: string; error?: string } | null;
  if (!response.ok || data?.verified !== true || !data.text?.trim()) {
    throw new Error(data?.error ?? `${ATTACHMENT_READ_FAILED}: No verified text was returned for "${file.name}" (${response.status})`);
  }
  return data.text;
}
