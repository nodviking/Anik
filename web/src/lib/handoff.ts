// Files dropped on a case folder wait here until the upload page of that case opens and takes them.
let pending: { caseId: string; files: File[] } | null = null;
export const handOffFiles = (caseId: string, files: File[]) => { pending = { caseId, files }; };
export const takeFiles = (caseId: string): File[] => { if (pending?.caseId !== caseId) return []; const f = pending.files; pending = null; return f; };
