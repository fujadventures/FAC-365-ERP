import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useERP } from '@/context/ERPContext';
import { createMockERPContext } from './mocks/ERPContextMock';
import SurveyBuilder from '@/components/modules/SurveyBuilder';

vi.mock('@/context/ERPContext', () => ({ useERP: vi.fn() }));

beforeEach(() => {
  (useERP as any).mockReturnValue(createMockERPContext({ currentUser: { username: 'admin1', name: 'Super Admin', role: 'Super Admin', dept: 'Administration' } }));
});

async function openQuestionsStep() {
  render(<SurveyBuilder />);
  // "All Surveys" also appears as a dashboard quick action, so pick the tab
  // inside the section bar.
  const sections = screen.getByRole('group', { name: 'Customer experience sections' });
  fireEvent.click(within(sections).getByRole('button', { name: /All Surveys/i }));
  fireEvent.click(screen.getByRole('button', { name: /New Survey/i }));
  fireEvent.click(screen.getByRole('button', { name: /2\. Questions/i }));
}

describe('SurveyBuilder add question', () => {
  it('opens type menu and adds a short_text question', async () => {
    await openQuestionsStep();
    fireEvent.click(screen.getByRole('button', { name: /Add Question/i }));
    expect(screen.getByText(/Short Answer/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Short Answer/i }));
    expect(screen.getByText('1. Untitled')).toBeInTheDocument();
    expect(screen.getByText(/Edit Question/i)).toBeInTheDocument();
  });

  it('adds a single_choice question with default options', async () => {
    await openQuestionsStep();
    fireEvent.click(screen.getByRole('button', { name: /Add Question/i }));
    fireEvent.click(screen.getByRole('button', { name: /Single Choice/i }));
    expect(screen.getByText('1. Untitled')).toBeInTheDocument();
  });

  it('adds an emoji question without crashing', async () => {
    await openQuestionsStep();
    fireEvent.click(screen.getByRole('button', { name: /Add Question/i }));
    fireEvent.click(screen.getByRole('button', { name: /Emoji Rating/i }));
    expect(screen.getByText('1. Untitled')).toBeInTheDocument();
  });

  it('can add multiple questions sequentially', async () => {
    await openQuestionsStep();
    fireEvent.click(screen.getByRole('button', { name: /Add Question/i }));
    fireEvent.click(screen.getByRole('button', { name: /Short Answer/i }));
    fireEvent.click(screen.getByRole('button', { name: /Add Question/i }));
    fireEvent.click(screen.getByRole('button', { name: /Dropdown/i }));
    expect(screen.getByText('1. Untitled')).toBeInTheDocument();
    expect(screen.getAllByText(/Untitled/i).length).toBe(2);
  });

  it('library Use button adds the question to a new survey', async () => {
    render(<SurveyBuilder />);
    fireEvent.click(screen.getByRole('button', { name: 'Question Library' }));
    const row = screen.getAllByText(/Trail|Cleanliness|Satisfaction|Service/i)[0];
    expect(row).toBeTruthy();
    const useButtons = screen.getAllByRole('button', { name: /Use/i });
    expect(useButtons.length).toBeGreaterThan(0);
    fireEvent.click(useButtons[0]);
    expect(screen.getByRole('button', { name: /2\. Questions/i })).toBeInTheDocument();
  });

  it('edits an existing survey and adds a question', async () => {
    render(<SurveyBuilder />);
    const sections = screen.getByRole('group', { name: 'Customer experience sections' });
    fireEvent.click(within(sections).getByRole('button', { name: /All Surveys/i }));
    // Create and save a survey so the table has a row to edit
    fireEvent.click(screen.getByRole('button', { name: /New Survey/i }));
    fireEvent.click(screen.getByRole('button', { name: /Save Survey/i }));
    // Now edit the existing survey
    fireEvent.click(screen.getAllByRole('button', { name: /Edit/i })[0]);
    fireEvent.click(screen.getByRole('button', { name: /2\. Questions/i }));
    fireEvent.click(screen.getByRole('button', { name: /Add Question/i }));
    fireEvent.click(screen.getByRole('button', { name: /Short Answer/i }));
    expect(screen.getByText(/Edit Question/i)).toBeInTheDocument();
  });

  it.each([
    ['short_text', 'Short Answer'],
    ['long_text', 'Long Answer'],
    ['single_choice', 'Single Choice'],
    ['multiple_choice', 'Multiple Choice'],
    ['dropdown', 'Dropdown'],
    ['rating_1_5', 'Rating 1-5'],
    ['rating_1_10', 'Rating 1-10'],
    ['star_rating', 'Star Rating'],
    ['emoji', 'Emoji Rating'],
    ['nps', 'NPS 0-10'],
    ['likert', 'Likert Scale'],
    ['yes_no', 'Yes / No'],
    ['date', 'Date'],
    ['time', 'Time'],
    ['number', 'Number'],
    ['email', 'Email'],
    ['phone', 'Phone Number'],
    ['file_upload', 'File Upload'],
    ['ranking', 'Ranking'],
    ['matrix', 'Matrix'],
    ['ces', 'CES'],
    ['csat', 'CSAT'],
    ['section', 'Section'],
    ['heading', 'Heading'],
    ['information_text', 'Information Text'],
  ])('adds every question type: %s', async (type, label) => {
    await openQuestionsStep();
    fireEvent.click(screen.getByRole('button', { name: /Add Question/i }));
    const wanted = label as string;
    const all = (screen.getAllByRole('button') as HTMLElement[]);
    const btn = all.find(b => {
      const t = (b.textContent || '').trim();
      if (!t.endsWith(wanted)) return false;
      const prefix = t.slice(0, t.length - wanted.length).replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{2190}-\u{21FF}\u{2300}-\u{23FF}\s]/gu, '');
      return prefix === '';
expect(btn, `button for "${wanted}" got text ${all.map(b => JSON.stringify(b.textContent)).join(' | ')}`).toBeTruthy();
    fireEvent.click(btn!);
    expect(screen.getByText('1. Untitled')).toBeInTheDocument();
    expect(screen.getByText(/Edit Question/i)).toBeInTheDocument();
  });
});
});