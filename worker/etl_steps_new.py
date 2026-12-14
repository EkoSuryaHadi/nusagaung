import pandas as pd
from sqlalchemy import text

def step_pivot(df: pd.DataFrame, config: dict) -> pd.DataFrame:
    """Pivot table from long to wide format.
    
    Config:
        index: Column(s) to use as row identifiers
        columns: Column whose values become new columns
        values: Column to aggregate
        aggfunc: Aggregation function (sum, mean, count, min, max)
    """
    index = config.get("index")
    columns = config.get("columns")
    values = config.get("values")
    aggfunc = config.get("aggfunc", "sum")
    
    if not index or not columns or not values:
        print("[PIVOT] Missing required config: index, columns, values")
        return df
    
    try:
        result = df.pivot_table(
            index=index,
            columns=columns,
            values=values,
            aggfunc=aggfunc,
            fill_value=0
        ).reset_index()
        
        # Flatten multi-level column names
        result.columns = [str(col) if not isinstance(col, tuple) else '_'.join(map(str, col)) 
                          for col in result.columns]
        
        print(f"[PIVOT] Pivoted on '{columns}' with values '{values}': {len(result)} rows, {len(result.columns)} columns")
        return result
    except Exception as e:
        print(f"[PIVOT] Error: {e}")
        return df


def step_unpivot(df: pd.DataFrame, config: dict) -> pd.DataFrame:
    """Unpivot table from wide to long format.
    
    Config:
        id_vars: Column(s) to keep as identifiers
        value_vars: Column(s) to unpivot (default: all except id_vars)
        var_name: Name for variable column
        value_name: Name for value column
    """
    id_vars = config.get("id_vars", [])
    value_vars = config.get("value_vars")
    var_name = config.get("var_name", "variable")
    value_name = config.get("value_name", "value")
    
    if not id_vars:
        id_vars = [df.columns[0]]
    
    try:
        if value_vars:
            result = df.melt(
                id_vars=id_vars,
                value_vars=value_vars,
                var_name=var_name,
                value_name=value_name
            )
        else:
            result = df.melt(
                id_vars=id_vars,
                var_name=var_name,
                value_name=value_name
            )
        
        print(f"[UNPIVOT] Unpivoted to long format: {len(result)} rows")
        return result
    except Exception as e:
        print(f"[UNPIVOT] Error: {e}")
        return df


def step_window(df: pd.DataFrame, config: dict) -> pd.DataFrame:
    """Apply window functions to DataFrame.
    
    Config:
        partition_by: Column(s) to partition by
        order_by: Column(s) to order within partition
        operations: List of window operations
            - type: row_number, rank, dense_rank, lag, lead, sum, avg, min, max
            - column: Source column (for lag, lead, sum, etc.)
            - output: Output column name
            - offset: Offset for lag/lead (default 1)
    """
    partition_by = config.get("partition_by", [])
    order_by = config.get("order_by", [])
    operations = config.get("operations", [])
    
    if not operations:
        return df
    
    try:
        # Sort by order_by if specified
        if order_by:
            df = df.sort_values(by=order_by).reset_index(drop=True)

        has_partition = bool(partition_by)

        for op in operations:
            op_type = op.get("type")
            output_col = op.get("output", f"_{op_type}")
            source_col = op.get("column")
            offset = op.get("offset", 1)

            if op_type == "row_number":
                if has_partition:
                    df[output_col] = df.groupby(partition_by).cumcount() + 1
                else:
                    df[output_col] = range(1, len(df) + 1)

            elif op_type == "rank":
                if has_partition:
                    df[output_col] = df.groupby(partition_by)[order_by[0]].rank(method="min")
                else:
                    df[output_col] = df[order_by[0]].rank(method="min")

            elif op_type == "dense_rank":
                if has_partition:
                    df[output_col] = df.groupby(partition_by)[order_by[0]].rank(method="dense")
                else:
                    df[output_col] = df[order_by[0]].rank(method="dense")

            elif op_type == "lag" and source_col:
                if has_partition:
                    df[output_col] = df.groupby(partition_by)[source_col].shift(offset)
                else:
                    df[output_col] = df[source_col].shift(offset)

            elif op_type == "lead" and source_col:
                if has_partition:
                    df[output_col] = df.groupby(partition_by)[source_col].shift(-offset)
                else:
                    df[output_col] = df[source_col].shift(-offset)

            elif op_type == "sum" and source_col:
                if has_partition:
                    df[output_col] = df.groupby(partition_by)[source_col].transform("sum")
                else:
                    df[output_col] = df[source_col].sum()

            elif op_type == "avg" and source_col:
                if has_partition:
                    df[output_col] = df.groupby(partition_by)[source_col].transform("mean")
                else:
                    df[output_col] = df[source_col].mean()

            elif op_type == "min" and source_col:
                if has_partition:
                    df[output_col] = df.groupby(partition_by)[source_col].transform("min")
                else:
                    df[output_col] = df[source_col].min()

            elif op_type == "max" and source_col:
                if has_partition:
                    df[output_col] = df.groupby(partition_by)[source_col].transform("max")
                else:
                    df[output_col] = df[source_col].max()
        
        print(f"[WINDOW] Applied {len(operations)} window function(s)")
        return df
    except Exception as e:
        print(f"[WINDOW] Error: {e}")
        return df


def step_merge(df: pd.DataFrame, config: dict) -> pd.DataFrame:
    """Merge/Upsert data into target table.
    
    Config:
        target_table: Name of target table in lakehouse
        key_columns: Column(s) to match for merge
        update_columns: Columns to update on match (default: all except keys)
        insert_on_no_match: Insert new rows when no match (default: True)
    """
    target_table = config.get("target_table")
    key_columns = config.get("key_columns", [])
    update_columns = config.get("update_columns")
    insert_on_no_match = config.get("insert_on_no_match", True)
    
    if not target_table or not key_columns:
        print("[MERGE] Missing required config: target_table, key_columns")
        return df
    
    try:
        from etl_runner import get_engine
        engine = get_engine()
        schema = "silver"  # Default merge target
        
        # Check if target table exists
        with engine.connect() as conn:
            result = conn.execute(text(f"""
                SELECT EXISTS (
                    SELECT FROM information_schema.tables 
                    WHERE table_schema = '{schema}' AND table_name = '{target_table}'
                )
            """))
            table_exists = result.scalar()
        
        if not table_exists:
            # If table doesn't exist, just create it
            df.to_sql(target_table, engine, schema=schema, if_exists="replace", index=False)
            print(f"[MERGE] Created new table {schema}.{target_table}: {len(df)} rows")
            return df
        
        # Load existing data
        existing = pd.read_sql_table(target_table, engine, schema=schema)
        
        # Perform merge
        df['_merge_source'] = 'new'
        existing['_merge_source'] = 'existing'
        
        combined = pd.concat([existing, df], ignore_index=True)
        
        # Deduplicate based on key columns, keeping 'new' over 'existing'
        combined = combined.sort_values('_merge_source').drop_duplicates(
            subset=key_columns, keep='last'
        ).drop(columns=['_merge_source'])
        
        # Write back
        combined.to_sql(target_table, engine, schema=schema, if_exists="replace", index=False)
        
        rows_merged = len(df[df.apply(lambda x: tuple(x[key_columns].values) in 
                                       set(existing[key_columns].apply(tuple, axis=1).values), axis=1)])
        rows_inserted = len(df) - rows_merged
        
        print(f"[MERGE] {schema}.{target_table}: {rows_merged} updated, {rows_inserted} inserted")
        return combined
    except Exception as e:
        print(f"[MERGE] Error: {e}")
        return df
