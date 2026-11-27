import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Callouts } from './Callouts';
import { studioView } from './studioFixture';

describe('Callouts', () => {
  it('writes the sentence with its numbers formatted by their own kind and the data\'s currency', () => {
    render(<Callouts callouts={studioView().callouts} currency="INR" />);

    expect(screen.getByTestId('callout')).toHaveTextContent('East brings ₹3,000, 60.0% of the total.');
    expect(screen.getByText('Biggest contributor')).toBeInTheDocument();
  });

  it('shows no currency symbol the data never gave', () => {
    render(<Callouts callouts={studioView().callouts} currency={null} />);

    expect(screen.getByTestId('callout')).toHaveTextContent('East brings 3,000, 60.0% of the total.');
  });

  it('shows nothing when there is nothing to say', () => {
    const { container } = render(<Callouts callouts={[]} currency={null} />);

    expect(container).toBeEmptyDOMElement();
  });
});
