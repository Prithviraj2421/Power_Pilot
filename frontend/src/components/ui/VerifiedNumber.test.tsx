import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VerifiedNumber } from './VerifiedNumber';

const RUPEE = '₹';

const provenance = {
  question: 'How much money came in from sales?',
  formula: "SUM('Sales'[amount])",
  columns: ['amount'],
  rowsUsed: 960,
  rowsTotal: 960,
  notes: ['computed on 960 rows of the cleaned dataset'],
};

describe('VerifiedNumber', () => {
  it('shows the value at once, with the status named for assistive tech (colour is never the only signal)', () => {
    render(<VerifiedNumber value={2197699.91} status="verified" />);
    expect(screen.getByText('2,197,700')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Verified' })).toBeInTheDocument();
  });

  it.each([
    ['verified', 'Verified'],
    ['derived', 'Derived'],
    ['ambiguous', 'Check this'],
    ['failed', 'Failed'],
  ] as const)('names the %s status', (status, word) => {
    render(<VerifiedNumber value={5} status={status} />);
    expect(screen.getByRole('img', { name: word })).toBeInTheDocument();
  });

  it('says "not computed" for a missing or non-finite value, whatever status it was given', () => {
    const { rerender } = render(<VerifiedNumber value={null} status="verified" />);
    expect(screen.getByText('not computed')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Not computed' })).toBeInTheDocument();
    rerender(<VerifiedNumber value={Number.NaN} status="verified" />);
    expect(screen.getByText('not computed')).toBeInTheDocument();
  });

  it('writes rupees with lakh grouping when the data says INR, and no symbol when it does not say', () => {
    const { rerender } = render(<VerifiedNumber value={2197699.91} unit="currency" currency="INR" />);
    expect(screen.getByText(`${RUPEE}21,97,700`)).toBeInTheDocument();
    rerender(<VerifiedNumber value={2197699.91} unit="currency" currency={null} />);
    expect(screen.getByText('2,197,700')).toBeInTheDocument();
  });

  it('shows a server-formatted text as given', () => {
    render(<VerifiedNumber value={1} text={`${RUPEE}12,35,000`} status="verified" />);
    expect(screen.getByText(`${RUPEE}12,35,000`)).toBeInTheDocument();
  });

  describe('provenance card', () => {
    it('is not focusable and has no card when there is no provenance', async () => {
      render(<VerifiedNumber value={5} />);
      await userEvent.hover(screen.getByText('5'));
      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
      expect(screen.getByText('5')).not.toHaveAttribute('tabindex');
    });

    it('opens on hover with the recorded question, formula, columns and rows, and closes on leave', async () => {
      render(<VerifiedNumber value={2197699.91} status="verified" label="Total Sales Revenue" provenance={provenance} />);
      await userEvent.hover(screen.getByText('2,197,700'));
      const card = screen.getByRole('tooltip');
      expect(card).toHaveTextContent('Verified');
      expect(card).toHaveTextContent('How much money came in from sales?');
      expect(card).toHaveTextContent("SUM('Sales'[amount])");
      expect(card).toHaveTextContent('amount');
      expect(card).toHaveTextContent('960 of 960');
      expect(card).toHaveTextContent('computed on 960 rows of the cleaned dataset');
      await userEvent.unhover(screen.getByText('2,197,700'));
      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    });

    it('opens on keyboard focus, describes the number, and closes on Escape', async () => {
      render(<VerifiedNumber value={2197699.91} status="verified" label="Total Sales Revenue" provenance={provenance} />);
      await userEvent.tab();
      const number = screen.getByLabelText('Total Sales Revenue: 2,197,700, verified');
      expect(number).toHaveFocus();
      const card = screen.getByRole('tooltip');
      expect(number).toHaveAttribute('aria-describedby', card.id);
      await userEvent.keyboard('{Escape}');
      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    });
  });

  describe('count-up', () => {
    let trigger: (() => void) | undefined;

    beforeEach(() => {
      vi.useFakeTimers();
      trigger = undefined;
      class FakeObserver {
        constructor(private readonly callback: IntersectionObserverCallback) {
          trigger = () => this.callback([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
        }
        observe() {}
        disconnect() {}
        unobserve() {}
      }
      vi.stubGlobal('IntersectionObserver', FakeObserver);
    });

    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    });

    it('waits for the number to be seen, then ends on exactly the value', () => {
      render(<VerifiedNumber value={2197699.91} status="verified" />);
      // before it is seen it reads 0 to the eye, and the real value to a screen reader
      expect(screen.getByText('0', { selector: '[aria-hidden="true"]' })).toBeInTheDocument();
      expect(screen.getByText('2,197,700', { selector: '.sr-only' })).toBeInTheDocument();

      act(() => trigger?.());
      act(() => {
        vi.advanceTimersByTime(300);
      });
      const midway = document.querySelector('span[aria-hidden="true"]')?.textContent;
      expect(midway).not.toBe('2,197,700');
      expect(midway).not.toBe('0');

      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(screen.getByText('2,197,700')).toBeInTheDocument();
      expect(document.querySelector('span[aria-hidden="true"]')).toBeNull();
    });

    it('does not animate when asked not to', () => {
      render(<VerifiedNumber value={42} animate={false} />);
      expect(screen.getByText('42')).toBeInTheDocument();
      expect(trigger).toBeUndefined();
    });

    it('does not animate under reduced motion', () => {
      const original = window.matchMedia;
      window.matchMedia = ((query: string) => ({ matches: query.includes('reduce'), media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
      try {
        render(<VerifiedNumber value={42} />);
        expect(screen.getByText('42')).toBeInTheDocument();
        expect(trigger).toBeUndefined();
      } finally {
        window.matchMedia = original;
      }
    });
  });
});
