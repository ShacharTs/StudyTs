export interface CourseFile {
  id: string;
  name: string;
  size: number;
  createdAt: string;
}

export interface CourseFileRef {
  courseId: string;
  id: string;
}

export type CourseFileSelection = CourseFileRef & Pick<CourseFile, 'name' | 'size'>;

export function courseFilesUrl(courseId: string, id?: string): string {
  const base = `/api/courses/${encodeURIComponent(courseId)}/files`;
  return id === undefined ? base : `${base}/${encodeURIComponent(id)}`;
}
