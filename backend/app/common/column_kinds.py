"""Column kinds that must not depend on pandas' dtype spelling (pandas 3: strings are `str`, not `object`)."""
import pandas as pd


def text_columns(df: pd.DataFrame) -> list:
    """Columns holding text or categories, whatever dtype pandas stores them in."""
    return [c for c in df.columns if pd.api.types.is_string_dtype(df[c]) or isinstance(df[c].dtype, pd.CategoricalDtype)]
