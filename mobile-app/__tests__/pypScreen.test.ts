import { describe, it, expect } from 'bun:test';
import { formatPaperMeta, getLocalDownloadPath } from '../src/services/DownloadManager';

describe('Previous Year Papers and Download Manager', () => {
  it('formats question count and megabyte file size into string', () => {
    expect(formatPaperMeta(200, 12.5)).toBe('200 Questions • PDF (12.5 MB)');
    expect(formatPaperMeta(150, 8.2)).toBe('150 Questions • PDF (8.2 MB)');
  });

  it('generates consistent local file path for pdf download', () => {
    const path = getLocalDownloadPath('rpsc_2024_gs1.pdf');
    expect(path).toContain('rpsc_2024_gs1.pdf');
    expect(path.endsWith('.pdf')).toBe(true);
  });
});

