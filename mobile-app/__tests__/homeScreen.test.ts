import { describe, it, expect } from 'bun:test';
import { getQuickActionsConfig } from '../src/components/Home/QuickActions';
import { getPopularExamsConfig } from '../src/components/Home/PopularExams';
import { getExploreMoreCards } from '../src/components/Home/HomeExploreAndBrandFooter';

describe('Home Screen Configuration', () => {
  it('provides all 4 primary quick actions matching UI design', () => {
    const actions = getQuickActionsConfig();
    expect(actions.length).toBe(4);
    expect(actions.map(a => a.title)).toEqual([
      'Test Series',
      'Previous Papers',
      'Daily Quiz',
      'Current Affairs'
    ]);
  });

  it('provides initial popular Rajasthan exams matching UI design', () => {
    const exams = getPopularExamsConfig();
    expect(exams.length).toBeGreaterThanOrEqual(6);
    expect(exams.map(e => e.code)).toContain('RPSC');
    expect(exams.map(e => e.code)).toContain('RSSB');
    expect(exams.map(e => e.code)).toContain('CET');
    expect(exams.map(e => e.code)).toContain('Patwari');
    expect(exams.map(e => e.code)).toContain('VDO');
    expect(exams.map(e => e.code)).toContain('Police');
  });

  it('provides 3 styled Explore More cards with EN and HI labels and target routes', () => {
    const enCards = getExploreMoreCards(false);
    expect(enCards.length).toBe(3);
    expect(enCards.map((c) => c.route)).toEqual(['Blogs', 'Subscription', 'MonthlyPdfs']);
    expect(enCards.map((c) => c.title)).toEqual(['Exam Blogs', 'Pricing Plans', 'Monthly PDFs']);
    expect(enCards[1].badge).toBe('PRO');

    const hiCards = getExploreMoreCards(true);
    expect(hiCards.length).toBe(3);
    expect(hiCards[0].title).toBe('एग्जाम ब्लॉग्स');
    expect(hiCards[1].title).toBe('प्राइसिंग प्लान्स');
    expect(hiCards[2].title).toBe('मासिक PDFs');
  });
});


