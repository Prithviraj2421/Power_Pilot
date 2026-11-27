# The Dashboard page

The second page of the workspace, after Overview. It is a Power BI-style dashboard that is built from the data it is given: key numbers, what stands out, and a
set of charts, all of it recomputed on the rows that pass the filters a person chooses. Code: `backend/app/intelligence/dashboard/studio.py`,
`POST /api/v1/datasets/{id}/dashboard` (`routes/dashboard_view_route.py`), `frontend/src/features/studio/`.

## The rules it keeps

- **Every number is computed on your own rows** (the analysed table: your data as read, nothing filled in, no row dropped), never drawn from anything else.
- **A measure is aggregated the one way it allows** (`series.grouped_values`): an amount is summed, a price or a rate is averaged, a stock takes its latest value,
  an identifier (or a customer / product / employee column) is counted as "how many different". Picking `unit_price` as the measure therefore gives averages,
  and the charts that only make sense for totals (share of the total, stacked) are withheld with the reason.
- **A chart that cannot be drawn honestly is not drawn**; it is listed under "N charts were not drawn, and why". There are no placeholder series.
- **A callout is a sentence assembled from computed numbers.** The numbers travel as values and the page formats them (currency from the data, never assumed).
- **Nothing here claims a relationship** except a scatter of a pair that survived the Benjamini-Hochberg correction across all tests run for the dataset.

## What the person can do

- **Filter by a date range** (with quick ranges counted back from the last day in the data) and by values of up to five columns. Clicking a bar, a slice or a
  table row filters by it too. Every KPI, chart and callout updates; a chip per filter removes it, and "Clear all filters" removes every one.
- **Pick the measure** (the number to chart) and **what to break it down by**, like the field wells of Power BI.
- **See how any chart was drawn:** the (i) button gives what it shows, how many rows it used, and why it was chosen; the table button swaps the chart for the exact
  numbers (also the accessible way to read it).

## What is on the page

| Part | What it is | Left out when |
|---|---|---|
| Key numbers | The verified KPIs (up to six) recomputed on the filtered rows, each with its change against the period before and its monthly shape (stopping at the last complete month) | A KPI has no value on these rows: it says "not computed" |
| What stands out | Biggest contributor, concentration of the top 20%, a group whose share of the measure differs from its share of the rows, latest complete month against the one before, strongest and weakest month, strongest weekday | A sentence needs a date or at least two groups it does not have |
| Over time | The measure by month, a dashed reference at the monthly average, a dashed stretch and hollow dot for a month the data does not cover fully | No date column, or fewer than two months after the filters |
| By group, a second breakdown, top groups table | The ten biggest groups with their share of the total (for totals) | No descriptive column |
| Share of the total | A donut for a column with 2-6 values | The measure is not a total, or no column has 2-6 values |
| Groups over time | Months stacked by the five biggest groups plus "Other" | Not a total, no date, or fewer than two months |
| Which day of the week | The average **per day** for each weekday, so a weekday that occurs more often is not favoured | Under about 28 days of data, no date, or a level over time |
| How the values are spread | A histogram of the middle 98% of the rows, with the extreme rows counted not drawn | A count of different things, or fewer than three different values |
| Two columns together | A scatter of a pair that survived the statistical checks | No pair did |

## How filters are applied

The date range is inclusive of both days. A category filter keeps rows whose value is one of the chosen ones (a row with a blank in that column is dropped
while the filter is on). Filters combine with "and" across columns and "or" within one. KPI tiles are compared with the window of the same length just before a
chosen date range, or (with no date filter) the latest complete month against the one before.

## Limits worth knowing

- **A KPI under a filter is the same expression that was verified on all rows, evaluated by the same compiler on the filtered rows.** Power BI's own engine
  has not checked it under that filter (the live write-back checks each measure on the whole model).
- The page uses one table at a time (no relationships between tables).
- Charts show at most ten groups and 24 months; a slicer lists the 30 most common values of a column.
- The columns offered as slicers and as the default breakdown are ranked by how evenly their values spread (a handful of evenly spread values first) with a small
  boost for a recognised region, product or customer; identifiers and near-constant columns come last or not at all. This is a heuristic: the pickers let a
  person choose anything the data offers.
- Computation is per request (about 0.1-0.3 s on the demo files). There is no caching of filtered views.
