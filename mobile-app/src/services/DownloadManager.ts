import { Linking } from 'react-native';
import { apiClient, resolveMediaUrl } from '../api/client';
import { ENDPOINTS } from '../api/endpoints';

export interface PaperItem {
  id: string | number;
  category: string;
  year: number | string;
  title: string;
  questions_count: number;
  file_size_mb: number;
  pdf_size?: string;
  pdf_url?: string;
  solution_pdf_url?: string;
  shift?: string;
  subject?: string;
}

export const formatPaperMeta = (
  questionsCount: number,
  sizeMb?: number,
  pdfSizeLabel?: string
): string => {
  const sizeText = pdfSizeLabel
    ? pdfSizeLabel
    : `${(Number.isFinite(sizeMb) ? (sizeMb as number) : 0).toFixed(1)} MB`;
  return `${questionsCount} Questions • PDF (${sizeText})`;
};

export const getLocalDownloadPath = (filename: string): string => {
  const cleanName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `propira_Downloads/${cleanName}`;
};

export class DownloadManager {
  static async downloadPaper(
    paper: PaperItem,
    onProgress?: (percent: number) => void,
    useSolution = false
  ): Promise<string> {
    const filename = `${paper.category}_${paper.year}_${paper.id}${useSolution ? '_sol' : ''}.pdf`.toLowerCase();
    const localPath = getLocalDownloadPath(filename);

    // Notify FastAPI download counter (non-blocking)
    try {
      await apiClient.post(ENDPOINTS.PREVIOUS_PAPERS.DOWNLOAD.replace(':id', String(paper.id)));
    } catch {
      // Offline / demo paper
    }

    const rawUrl = useSolution ? paper.solution_pdf_url : paper.pdf_url;
    const resolved = resolveMediaUrl(rawUrl);

    if (onProgress) {
      onProgress(35);
    }

    if (resolved) {
      try {
        await Linking.openURL(resolved);
      } catch {
        // Fallback if viewer unavailable
      }
    }

    if (onProgress) {
      onProgress(100);
    }

    return localPath;
  }
}

export default DownloadManager;
