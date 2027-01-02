import { describe, it, expect, beforeEach } from 'bun:test';
import { useExamStore } from '../src/store/useExamStore';
import { Question } from '../src/types/exam';

describe('useExamStore', () => {
  beforeEach(() => {
    useExamStore.getState().resetExam();
  });

  const mockQuestions: Question[] = [
    {
      id: 'q1',
      text: 'निम्नलिखित में से कौन-सा दुर्ग राजस्थान में स्थित है?',
      options: [
        { id: 'opt1', text: 'मेहरानगढ़ दुर्ग' },
        { id: 'opt2', text: 'गोलकुंडा दुर्ग' }
      ]
    },
    {
      id: 'q2',
      text: 'राजस्थान का राज्य वृक्ष कौन-सा है?',
      options: [
        { id: 'opt3', text: 'खेजड़ी' },
        { id: 'opt4', text: 'नीम' }
      ]
    }
  ];

  it('initializes questions with correct status and answers', () => {
    useExamStore.getState().initExam('exam-123', 'Mock Test 1', null, mockQuestions, 3600);
    
    const state = useExamStore.getState();
    expect(state.examId).toBe('exam-123');
    expect(state.examTitle).toBe('Mock Test 1');
    expect(state.questions.length).toBe(2);
    expect(state.status['q1']).toBe('not_answered'); // First question is visited
    expect(state.status['q2']).toBe('not_visited');
    expect(state.currentQuestionIndex).toBe(0);
    expect(state.durationInSeconds).toBe(3600);
  });

  it('updates answer and transitions status to answered', () => {
    useExamStore.getState().initExam('exam-123', 'Test', null, mockQuestions, 3600);
    useExamStore.getState().answerQuestion('q1', 'opt1');

    const state = useExamStore.getState();
    expect(state.answers['q1']).toBe('opt1');
    expect(state.status['q1']).toBe('answered');
  });

  it('marks question for review', () => {
    useExamStore.getState().initExam('exam-123', 'Test', null, mockQuestions, 3600);
    useExamStore.getState().markForReview('q1');

    const state = useExamStore.getState();
    expect(state.status['q1']).toBe('marked');
  });

  it('clears response for a question', () => {
    useExamStore.getState().initExam('exam-123', 'Test', null, mockQuestions, 3600);
    useExamStore.getState().answerQuestion('q1', 'opt1');
    useExamStore.getState().clearResponse('q1');

    const state = useExamStore.getState();
    expect(state.answers['q1']).toBeUndefined();
    expect(state.status['q1']).toBe('not_answered');
  });

  it('navigates between questions using saveAndNext and goToQuestion', () => {
    useExamStore.getState().initExam('exam-123', 'Test', null, mockQuestions, 3600);
    expect(useExamStore.getState().currentQuestionIndex).toBe(0);

    useExamStore.getState().saveAndNext();
    expect(useExamStore.getState().currentQuestionIndex).toBe(1);
    expect(useExamStore.getState().status['q2']).toBe('not_answered');

    useExamStore.getState().goToQuestion(0);
    expect(useExamStore.getState().currentQuestionIndex).toBe(0);
  });

  it('supports SAVE & MARK and MARK & NEXT while preserving selected answer and advancing', () => {
    useExamStore.getState().initExam('exam-123', 'Test', null, mockQuestions, 3600);
    useExamStore.getState().answerQuestion('q1', 'opt1');
    useExamStore.getState().saveAndMark();

    const afterMark = useExamStore.getState();
    expect(afterMark.answers['q1']).toBe('opt1');
    expect(afterMark.status['q1']).toBe('marked');
    expect(afterMark.currentQuestionIndex).toBe(1);
    expect(afterMark.status['q2']).toBe('not_answered');

    // Going back to q1 and pressing saveAndNext converts marked+answered back to answered
    useExamStore.getState().goToQuestion(0);
    useExamStore.getState().saveAndNext();
    expect(useExamStore.getState().status['q1']).toBe('answered');
    expect(useExamStore.getState().currentQuestionIndex).toBe(1);
  });
});

