import { beforeEach, describe, expect, it } from 'vitest';
import { toRequest, useStudioStore } from './useStudioStore';

const store = () => useStudioStore.getState();

describe('useStudioStore', () => {
  beforeEach(() => {
    useStudioStore.setState({ datasetId: null, from: null, to: null, categories: {}, measure: null, dimension: null });
  });

  it('a click on a bar adds the value to that column\'s filter, and a second click takes it out again', () => {
    store().toggleValue('Region', 'East');
    store().toggleValue('Region', 'West');
    expect(store().categories).toEqual({ Region: ['East', 'West'] });

    store().toggleValue('Region', 'East');
    expect(store().categories).toEqual({ Region: ['West'] });

    store().toggleValue('Region', 'West');
    expect(store().categories).toEqual({}); // no empty filter is left behind
  });

  it('filters on different columns combine', () => {
    store().toggleValue('Region', 'East');
    store().toggleValue('Segment', 'Retail');

    expect(store().categories).toEqual({ Region: ['East'], Segment: ['Retail'] });
  });

  it('clearing one column leaves the others; clearing all leaves the measure and breakdown the person picked', () => {
    store().setMeasure('Profit');
    store().setDimension('Segment');
    store().setDateRange('2024-01-01', '2024-03-31');
    store().setValues('Region', ['East']);
    store().setValues('Segment', ['Retail']);

    store().clearColumn('Region');
    expect(store().categories).toEqual({ Segment: ['Retail'] });

    store().clearFilters();
    expect(store()).toMatchObject({ from: null, to: null, categories: {}, measure: 'Profit', dimension: 'Segment' });
  });

  it('a different dataset starts from a clean page, the same one keeps its filters', () => {
    store().selectDataset('a');
    store().toggleValue('Region', 'East');

    store().selectDataset('a');
    expect(store().categories).toEqual({ Region: ['East'] });

    store().selectDataset('b');
    expect(store().categories).toEqual({});
  });

  it('builds the request with dates only when one is set', () => {
    expect(toRequest({ from: null, to: null, categories: {}, measure: null, dimension: null })).toEqual({ filters: { categories: {} }, measure: null, dimension: null });
    expect(toRequest({ from: '2024-01-01', to: null, categories: { Region: ['East'] }, measure: 'Sales', dimension: 'Region' })).toEqual({
      filters: { date: { from: '2024-01-01', to: null }, categories: { Region: ['East'] } },
      measure: 'Sales',
      dimension: 'Region',
    });
  });
});
